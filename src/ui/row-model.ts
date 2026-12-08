import { entryAt } from '../contracts/column-read';
import {
  authorOf,
  combineLabels,
  dateText,
  hexHashOf,
  HASH_BYTE_LENGTH,
  refCommitOf,
  refCount,
  refKindOf,
  refFlagsOf,
  refNameOf,
  RefFlag,
  RefKind,
  RowFlag,
  subjectOf,
} from '../contracts/index';
import type { DetailsTarget, GraphOptions, GraphPage } from '../contracts/index';

/**
 * What one row shows, computed for one row index on demand.
 *
 * **Nothing here is per loaded row.** There is no array of row views, no map
 * keyed by hash and no cache: `rowViewAt` is a pure function of the page and an
 * index, the view calls it for the forty-odd rows a pool element is about to
 * hold, and the result is written into that element and dropped. A page of two
 * hundred thousand commits and a page of twenty cost this module the same.
 *
 * That is not a micro-optimisation. Materialising a row object per loaded commit
 * is exactly the 300-to-500-byte-per-commit shape that
 * `docs/ADR-0002-architecture-and-performance.md` decision 3 built the columnar
 * store to avoid; rebuilding it in the renderer would hand the whole of it back.
 *
 * Like `./geometry` this module holds no DOM reference, so it can be read by a
 * plain Node test.
 */

/** Characters of the object name the commit column shows. */
const ABBREVIATED_HASH_LENGTH = 8;

/**
 * Kinds that get a label, in the order the description column shows them: a
 * stash's first, where the reference extension was seen to start the column with
 * it (E04-M01-S14). A remote's symbolic HEAD sits between the local branches and
 * the remote branches, so `origin/HEAD` is to the left of `origin/main`
 * (E01-M02-S04).
 */
const LABELLED_KINDS: readonly RefKind[] = [
  RefKind.Stash,
  RefKind.LocalHead,
  RefKind.RemoteSymbolicHead,
  RefKind.RemoteBranch,
  RefKind.Tag,
];

/** {@link LABELLED_KINDS} while remote HEADs are hidden: the same, without theirs. */
const KINDS_WITHOUT_REMOTE_HEADS: readonly RefKind[] = LABELLED_KINDS.filter(
  (kind) => kind !== RefKind.RemoteSymbolicHead,
);

/** What a remote's symbolic HEAD is named after its remote: `origin/HEAD`. */
const SYMBOLIC_HEAD_SUFFIX = '/HEAD';

/** One reference label sitting on a row, with the remotes combined into it. */
export interface RowLabel {
  /** What the reference is, which decides the label's shape. */
  readonly kind: RefKind;
  /** The short name git reported, which is what the label reads. */
  readonly name: string;
  /** Whether this is the local branch HEAD is on: git marks it, and it is drawn in bold. */
  readonly checkedOut: boolean;
  /**
   * The remotes whose branch of this name sits on the same commit and is shown
   * inside this label, in the order of the reference block; empty unless this is a
   * local branch and the options combine labels (E01-M02-S03).
   */
  readonly remotes: readonly string[];
}

/** Everything the five columns of one row need. */
export interface RowView {
  /** Whether this is the uncommitted-changes row rather than a commit. */
  readonly isUncommitted: boolean;
  /** The commit's subject, or what the uncommitted row says instead. */
  readonly description: string;
  /** The date the graph options choose, spelt as they choose, or '' on the uncommitted row. */
  readonly date: string;
  /** The author's name, or the empty string on the uncommitted row. */
  readonly author: string;
  /** The abbreviated object name, or the empty string on the uncommitted row. */
  readonly hash: string;
  /** The references sitting on this commit, in kind order. */
  readonly labels: readonly RowLabel[];
  /** The palette index this row's vertex carries, which its labels share. */
  readonly colourIndex: number;
  /** Whether this row is the commit HEAD resolves to; false on the uncommitted row. */
  readonly isHead: boolean;
}

/**
 * Which commit a layout row is about.
 *
 * `LayoutRows` row 0 is the uncommitted row when the working tree is dirty, and
 * every later row is one commit further into `CommitColumns` than its own index
 * (`src/contracts/graph-page.ts`). The offset is read from
 * `workingTree.hasChanges` rather than from `RowFlag.Uncommitted`, because
 * `hasChanges` is what the contract makes the two row counts differ by, while
 * the flag is set by the caller that prepends the row (S06, per
 * `docs/plan/E01-commit-graph/M01-first-graph/S04-lane-layout.md`) and a page
 * whose producer forgot it would otherwise be drawn one commit out of step.
 */
function commitRowOf(page: GraphPage, row: number): number {
  return page.workingTree.hasChanges ? row - 1 : row;
}

/**
 * The date the options choose, spelt as they choose, in the offset recorded with
 * it: the author's for the author date and the committer's for the commit date.
 *
 * The recorded offset rather than this machine's, because it is the one the page
 * carries: it is identical on every machine that opens the repository, which
 * makes the column reproducible in a test and in a screenshot. The spelling is
 * `dateText`'s, which is locale-free for the same reason; `now` is read only by
 * the relative one.
 */
function dateOf(page: GraphPage, commitRow: number, options: GraphOptions, now: number): string {
  const { commits } = page;
  const commit = options.dateType === 'commit';
  const seconds = entryAt(commit ? commits.commitTime : commits.authorTime, commitRow);
  const offset = entryAt(commit ? commits.commitTzMinutes : commits.authorTzMinutes, commitRow);
  return dateText(seconds, offset, options.dateFormat, now);
}

/**
 * The references sitting on `commitRow`, in the order the column shows them.
 *
 * It walks the whole block **once per labelled kind** — five times, four while
 * remote HEADs are hidden — for each row that is about to be written, which is
 * what puts the labels in kind order without a sort. That is five times the
 * repository's reference count and nothing to do with its commit count, so a
 * scroll of one row costs five walks however many commits are loaded. An index over the block, built once per page,
 * would turn that into a lookup and would be the obvious next step if a
 * repository with thousands of tags ever measured badly; it is not built now
 * because the measurement that would justify it does not exist yet
 * (`AGENTS.md` §7), and the constant is not what would decide it — five walks
 * and one walk are both linear in the reference count.
 *
 * Only the kinds the reference behaviour names are shown. A remote's symbolic
 * HEAD is one of them, as its own label beside `origin/main`, since E01-M02-S04,
 * unless the options hide it. A stash's reference was left out as well until
 * E04-M01-S14, because it pointed at the commit the stash was made on and would
 * have put a `stash` label on an ordinary commit; it now points at the stash's
 * own row, which is where the reference extension shows it.
 *
 * **Combining adds no walk.** The pass for remote branches visits every
 * reference, so it also collects the page's known remotes there, the names of the
 * remotes' symbolic HEADs less their `/HEAD`, whether or not their labels are
 * shown; `combineLabels` then runs over the handful of labels found for this row
 * (E01-M02-S03).
 */
function labelsOn(
  page: GraphPage,
  commitRow: number,
  combine: boolean,
  kinds: readonly RefKind[],
): readonly RowLabel[] {
  const found: RowLabel[] = [];
  const knownRemotes: string[] = [];
  for (const kind of kinds) {
    for (let ref = 0; ref < refCount(page.refs); ref += 1) {
      const refKind = refKindOf(page.refs, ref);
      if (kind === RefKind.RemoteBranch && refKind === RefKind.RemoteSymbolicHead) {
        knownRemotes.push(refNameOf(page.refs, ref).slice(0, -SYMBOLIC_HEAD_SUFFIX.length));
      }
      if (refCommitOf(page.refs, ref) === commitRow && refKind === kind) {
        const checkedOut = (refFlagsOf(page.refs, ref) & RefFlag.CheckedOut) !== 0;
        found.push({ kind, name: refNameOf(page.refs, ref), checkedOut, remotes: [] });
      }
    }
  }
  return combine ? combineLabels(found, knownRemotes) : found;
}

/**
 * What row `row` of this page shows, its date as `options` choose. `now` is the
 * current time in seconds since the epoch, which the caller reads once for the
 * rows it writes together.
 *
 * @throws RangeError when `row` is not a row of the page's layout
 */
export function rowViewAt(
  page: GraphPage,
  row: number,
  options: GraphOptions,
  now: number,
): RowView {
  const colourIndex = entryAt(page.layout.colourIndex, row);
  const commitRow = commitRowOf(page, row);
  if (commitRow < 0) {
    const { changedFileCount, untrackedFileCount } = page.workingTree;
    return {
      isUncommitted: true,
      description: `Uncommitted changes (${String(changedFileCount + untrackedFileCount)})`,
      date: '',
      author: '',
      hash: '',
      labels: [],
      colourIndex,
      isHead: false,
    };
  }
  return {
    isUncommitted: false,
    description: subjectOf(page.commits, commitRow),
    date: dateOf(page, commitRow, options, now),
    author: authorOf(page.commits, commitRow).name,
    hash: hexHashOf(page.commits, commitRow).slice(0, ABBREVIATED_HASH_LENGTH),
    labels: labelsOn(
      page,
      commitRow,
      options.branchLabels === 'combined',
      options.showRemoteHeads ? LABELLED_KINDS : KINDS_WITHOUT_REMOTE_HEADS,
    ),
    colourIndex,
    isHead: (entryAt(page.layout.flags, row) & RowFlag.Head) !== 0,
  };
}

/** What to ask for to see the details of row `row`: the uncommitted changes or its commit. */
export function detailsTargetAt(page: GraphPage, row: number): DetailsTarget {
  const commitRow = commitRowOf(page, row);
  return commitRow < 0
    ? { kind: 'uncommitted' }
    : { kind: 'commit', hash: hexHashOf(page.commits, commitRow) };
}

/**
 * The row of `page` that shows `target`, or `-1` when the page has none.
 *
 * One pass over the loaded commits that spells an object name only for a commit
 * whose first byte is the wanted one, about one in 256, so it builds almost no
 * string. It is called once per reply and once per page that arrives with an area
 * open, never per frame (E04-M01-S09).
 */
export function rowOfTarget(page: GraphPage, target: DetailsTarget): number {
  const shift = page.workingTree.hasChanges ? 1 : 0;
  if (target.kind === 'uncommitted') {
    return shift - 1;
  }
  const first = Number.parseInt(target.hash.slice(0, 2), 16);
  for (let commit = 0; commit < page.commits.count; commit += 1) {
    const found = entryAt(page.commits.hashes, commit * HASH_BYTE_LENGTH) === first;
    if (found && hexHashOf(page.commits, commit) === target.hash) {
      return commit + shift;
    }
  }
  return -1;
}
