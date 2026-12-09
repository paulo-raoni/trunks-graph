import { combineLabels } from './branch-labels';
import type { BranchLabel, CombinedLabel } from './branch-labels';
import { entryAt } from './column-read';
import { hexHashOf } from './commit-columns';
import type { CommitColumns } from './commits';
import type { CommitWalk } from './commit-walk';
import type { GraphOptions } from './graph-options';
import type { GraphPage } from './graph-page';
import { UNKNOWN_INDEX } from './indices';
import { refCommitOf, refCount, refFlagsOf, refKindOf, refNameOf } from './ref-list';
import { RefFlag, RefKind } from './refs';
import type { Refs } from './refs';

/**
 * What hovering a commit's vertex says (E01-M02-S08): whether HEAD contains the
 * commit and which branches, tags and stashes do, and where the box saying so sits.
 *
 * **Why this ring.** Which references contain a commit, and what the box may say
 * about HEAD when the page cannot prove it, are decisions that can be wrong, and
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps every decision
 * out of `src/ui/`; so is the arithmetic of the box's place. This module imports
 * only its siblings, holds no DOM and keeps nothing between calls.
 *
 * **Contains means can reach**, through parents, the reference's own commit
 * included. It is answered from the page already held, with no git call.
 */

/**
 * Which loaded commits reach `commit`, as a byte per commit: entry `i` of the
 * answer, which has `commit + 1` entries, is 1 exactly when loaded commit `i`
 * reaches `commit` through the parent entries of loaded commits, `commit` itself
 * included, and 0 otherwise.
 *
 * **The ordering it rests on.** Every order the log is read in lists no commit
 * before any of its children (`commitLogArgs` of `src/adapters/git-commands.ts`:
 * `--date-order`, `--author-date-order` and `--topo-order` alike), and a stash row
 * has its first parent as its only parent and goes in before the commit it was
 * made on (`src/core/parse/stash-list.ts`). A page is the commits loaded so far
 * from the top, so every loaded commit that can reach `commit` has an index
 * below it, and one pass from `commit - 1` down to 0 meets each commit after all
 * its parents that matter: a commit is marked when one of its parents is.
 * Under `--first-parent` git orders a walk only along the edges it follows, so a
 * listed later parent may sit above its merge; that is an inference from the
 * documented meaning of the option, not a measurement.
 *
 * **What is skipped, by construction.** A parent entry that is `UNKNOWN_INDEX` or
 * greater than `commit` lies outside the answer and reads as 0, and an entry at or
 * below its child's own index (a parent listed above its child) is not computed yet
 * when the pass reads it, so it reads as 0 too: it is never followed. Each is a
 * read of the answer and no branch of its own, because a test written beside it
 * would be one no input could fail.
 *
 * @throws RangeError when `commit` is not a commit of the page
 */
export function reachingMarks(commits: CommitColumns, commit: number): Uint8Array {
  if (!Number.isInteger(commit) || commit < 0 || commit >= commits.count) {
    throw new RangeError(
      `commit ${String(commit)} is not one of a page of ${String(commits.count)}`,
    );
  }
  const marks = new Uint8Array(commit + 1);
  marks[commit] = 1;
  for (let child = commit - 1; child >= 0; child -= 1) {
    const end = entryAt(commits.parentOffsets, child + 1);
    for (let at = entryAt(commits.parentOffsets, child); at < end; at += 1) {
      if (marks[entryAt(commits.parentIndices, at)] === 1) {
        marks[child] = 1;
      }
    }
  }
  return marks;
}

/** What the box says about one commit. */
export interface VertexTooltip {
  /** The first eight characters of the commit's object name. */
  readonly abbreviatedHash: string;
  /**
   * Whether HEAD contains the commit: `true` and `false` as the page proves them,
   * and `null` when it cannot, so the box has no HEAD line.
   */
  readonly inHead: boolean | null;
  /** The branches that contain it, remotes combined as the options say. */
  readonly branches: readonly CombinedLabel[];
  /** The tags that contain it. */
  readonly tags: readonly string[];
  /** The stashes that contain it. */
  readonly stashes: readonly string[];
}

/** Characters of the object name the title shows. */
const ABBREVIATED_HASH_LENGTH = 8;

/** What a remote's symbolic HEAD is named after its remote: `origin/HEAD`. */
const SYMBOLIC_HEAD_SUFFIX = '/HEAD';

/**
 * The kinds of the Branches section, in order, the remote HEADs left out when they are
 * hidden. Built per call and not held at the top of the module: a module-level read of
 * `RefKind` keeps this module and `./refs` in every bundle that imports the barrel.
 */
function branchKinds(showRemoteHeads: boolean): readonly RefKind[] {
  return showRemoteHeads
    ? [RefKind.LocalHead, RefKind.RemoteSymbolicHead, RefKind.RemoteBranch]
    : [RefKind.LocalHead, RefKind.RemoteBranch];
}

/** The references that reach a commit, and every remote of the page, shown or not. */
interface Reaching {
  readonly labels: readonly BranchLabel[];
  readonly knownRemotes: readonly string[];
}

/**
 * Every reference of `refs` whose commit is marked, in the order of the block, and the
 * names of the remotes the block's symbolic HEADs belong to: two filters over the block,
 * which is as many walks as the block has references, twice, and no more.
 * A reference on `UNKNOWN_INDEX`, or on a commit after the hovered one, reads as 0
 * in `marks` and is not named.
 */
function referencesReaching(refs: Refs, marks: Uint8Array): Reaching {
  const every = Array.from({ length: refCount(refs) }, (_, ref) => ref);
  const knownRemotes = every
    .filter((ref) => refKindOf(refs, ref) === RefKind.RemoteSymbolicHead)
    .map((ref) => refNameOf(refs, ref).slice(0, -SYMBOLIC_HEAD_SUFFIX.length));
  const labels = every
    .filter((ref) => marks[refCommitOf(refs, ref)] === 1)
    .map((ref) => ({
      kind: refKindOf(refs, ref),
      name: refNameOf(refs, ref),
      checkedOut: (refFlagsOf(refs, ref) & RefFlag.CheckedOut) !== 0,
    }));
  return { labels, knownRemotes };
}

/**
 * Whether HEAD contains the commit the marks are of, or `null` when the page cannot
 * say. `null` when HEAD's commit is not on the page. Otherwise `true` when it is marked.
 * Otherwise `false`, except under *Only Follow First Parent*, where a path through a
 * parent the view does not list is invisible to the walk, so the box never says
 * *not included*.
 */
function inHeadOf(head: number, marks: Uint8Array, onlyFollowFirstParent: boolean): boolean | null {
  if (head === UNKNOWN_INDEX) {
    return null;
  }
  if (marks[head] === 1) {
    return true;
  }
  return onlyFollowFirstParent ? null : false;
}

/** The branches of `labels`, kinds in the order of `kinds`, combined or kept apart. */
function branchesOf(
  labels: readonly BranchLabel[],
  kinds: readonly RefKind[],
  combine: boolean,
  knownRemotes: readonly string[],
): readonly CombinedLabel[] {
  const found = kinds.flatMap((kind) => labels.filter((label) => label.kind === kind));
  return combine
    ? combineLabels(found, knownRemotes)
    : found.map((label) => ({ ...label, remotes: [] }));
}

/** The names of the references of `labels` that are of `kind`. */
function namesOfKind(labels: readonly BranchLabel[], kind: RefKind): readonly string[] {
  return labels.filter((label) => label.kind === kind).map((label) => label.name);
}

/**
 * What the box says about `commit` of `page`, under the options of the table.
 *
 * Branches are the local branches, then the remote HEADs when shown, then the
 * remote branches, each in the order of the block; a local branch and a remote
 * branch of its name are one chip when the labels are *Combined*, by name and
 * not by commit, as the row's labels are. The box never says anything false and
 * may say less: it names only what the page proves reaches the commit.
 *
 * @throws RangeError when `commit` is not a commit of the page
 */
export function vertexTooltipOf(
  page: GraphPage,
  commit: number,
  options: Pick<GraphOptions, 'branchLabels' | 'showRemoteHeads'> &
    Pick<CommitWalk, 'onlyFollowFirstParent'>,
): VertexTooltip {
  const marks = reachingMarks(page.commits, commit);
  const { labels, knownRemotes } = referencesReaching(page.refs, marks);
  return {
    abbreviatedHash: hexHashOf(page.commits, commit).slice(0, ABBREVIATED_HASH_LENGTH),
    inHead: inHeadOf(page.workingTree.headCommitIndex, marks, options.onlyFollowFirstParent),
    branches: branchesOf(
      labels,
      branchKinds(options.showRemoteHeads),
      options.branchLabels === 'combined',
      knownRemotes,
    ),
    tags: namesOfKind(labels, RefKind.Tag),
    stashes: namesOfKind(labels, RefKind.Stash),
  };
}

/** Pixels from the radius of the hovered vertex to the box, which the joining line crosses. */
export const TOOLTIP_LINE = 8;

/** Pixels the box keeps inside the view's edges. */
export const TOOLTIP_MARGIN = 8;

/** The widest the box is, in pixels. */
export const TOOLTIP_MAX_WIDTH = 400;

/** A width and a height, in pixels. */
export interface TooltipSize {
  readonly width: number;
  readonly height: number;
}

/** Where the box goes and how tall it may be, in the view's frame. */
export interface TooltipPlace {
  /** The box's left edge. */
  readonly left: number;
  /** The box's top edge. */
  readonly top: number;
  /** The height of the vertex's centre measured from the box's top edge, which is where the joining line is. */
  readonly lineTop: number;
  /** The tallest the box may be: the view's height less two margins. */
  readonly maxHeight: number;
}

/** The left edge of the box beside a vertex whose centre is at `x`, drawn at `radius`. */
function leftOf(x: number, radius: number): number {
  return x + radius + TOOLTIP_LINE;
}

/**
 * The widest the box may be beside a vertex whose centre is at `x`, drawn at
 * `radius`, in a view `viewWidth` wide: {@link TOOLTIP_MAX_WIDTH}, or the room to
 * the view's right edge less {@link TOOLTIP_MARGIN} when that is less, and never
 * below 0.
 */
export function tooltipMaxWidth(x: number, radius: number, viewWidth: number): number {
  const room = viewWidth - leftOf(x, radius) - TOOLTIP_MARGIN;
  return Math.max(0, Math.min(TOOLTIP_MAX_WIDTH, room));
}

/**
 * Where a box measured `box` goes beside the vertex centred at (`x`, `y`), drawn at
 * `radius`, in a view of size `view`. It is centred on the vertex's height, moved
 * only as far as needed to stay {@link TOOLTIP_MARGIN} inside the view, and cut at
 * `maxHeight` when it is taller than that.
 */
export function tooltipPlace(
  x: number,
  y: number,
  radius: number,
  box: TooltipSize,
  view: TooltipSize,
): TooltipPlace {
  const maxHeight = Math.max(0, view.height - 2 * TOOLTIP_MARGIN);
  const height = Math.min(box.height, maxHeight);
  const lowest = view.height - TOOLTIP_MARGIN - height;
  const top = Math.max(TOOLTIP_MARGIN, Math.min(y - height / 2, lowest));
  return { left: leftOf(x, radius), top, lineTop: y - top, maxHeight };
}
