import { LOCAL_PREFIX, REMOTE_PREFIX } from './branch-menu';
import { hexHashOf, subjectOf } from './commit-columns';
import type { GraphPage } from './graph-page';
import { refCommitOf, refCount, refFlagsOf, refKindOf, refNameOf } from './ref-list';
import { RefFlag, RefKind } from './refs';

/**
 * The context menus of the graph (E05-M01-S01): which thing a right-click names,
 * which entries that thing's menu lists, and what each copy entry puts on the
 * clipboard.
 *
 * **Why this ring.** Whether a stash row is a stash or a commit, and whether a
 * combined label's remote section is the remote branch or the local one, are
 * decisions that can be wrong with every other gate green, and
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps every such
 * decision out of `src/ui/`. The window reads what is under the pointer, which is
 * a fact about the page it draws, and asks this module what it means; this module
 * imports only its siblings, holds no DOM and keeps nothing between calls.
 *
 * **A menu lists only actions that exist.** A write action is absent until the
 * milestone that builds it, and is never listed disabled. A target with no entry
 * has no menu: {@link menuGroupsOf} answers nothing, and the window opens none.
 *
 * **Adding an entry, or hiding one.** A later slice adds a {@link MenuAction}, its
 * text to `TEXTS` and its place to the target's groups in {@link menuGroupsOf}; an
 * entry that opens a dialog says so there, and {@link entryText} then spells the
 * ellipsis. The stable identifier of an entry is its `MenuAction`, which is what a
 * choice of hidden entries keeps.
 *
 * Which part of this is observed and which is this project's choice is recorded in
 * `docs/plan/E05-git-actions/M01-menus-and-dialogs/S01-context-menus.md`.
 */

/** What a right-click names: the thing whose menu opens. */
export type MenuTarget =
  /** A commit by its full object name and its subject, as the row shows it. */
  | { readonly kind: 'commit'; readonly hash: string; readonly subject: string }
  /** A local branch, by the name its label shows. */
  | { readonly kind: 'branch'; readonly name: string }
  /** A remote branch, by the name its label shows, remote included: `origin/feature`. */
  | { readonly kind: 'remote-branch'; readonly name: string }
  /** A tag, by the name its label shows, and whether it is an annotated tag, which has details. */
  | { readonly kind: 'tag'; readonly name: string; readonly annotated: boolean }
  /** A stash, by the name its label shows and the object name of its commit. */
  | { readonly kind: 'stash'; readonly name: string; readonly hash: string }
  /** The uncommitted changes' row, which has no entry yet. */
  | { readonly kind: 'uncommitted' };

/** The two targets that are a branch of the Branches dropdown. */
type BranchTarget = Extract<MenuTarget, { readonly kind: 'branch' | 'remote-branch' }>;

/** One entry of a menu, by a name that stays the same across releases. */
export type MenuAction =
  | 'copy-commit-hash'
  | 'copy-commit-subject'
  | 'select-branch'
  | 'copy-branch-name'
  | 'create-archive'
  | 'view-tag-details'
  | 'copy-tag-name'
  | 'copy-stash-name'
  | 'copy-stash-hash';

/** One line of a menu. */
export interface MenuItem {
  readonly action: MenuAction;
  /** What the line says, with the ellipsis of an entry that opens a dialog. */
  readonly label: string;
  /** Whether choosing the entry opens a dialog, which its label then says. */
  readonly opensDialog: boolean;
}

/** The entries of a menu in groups, which the window separates by a divider. */
export type MenuGroups = readonly (readonly MenuItem[])[];

/**
 * A reference label under the pointer: its kind and the name it reads, and the
 * remote whose section was under it when the label combines remotes (E01-M02-S03),
 * or `null` anywhere else on the label.
 */
export interface PointedLabel {
  readonly kind: RefKind;
  readonly name: string;
  readonly remote: string | null;
}

/** The three columns of a page that a menu target is read from. */
export type MenuPage = Pick<GraphPage, 'commits' | 'refs' | 'workingTree'>;

const TEXTS: Readonly<Record<MenuAction, string>> = /* @__PURE__ */ Object.freeze({
  'copy-commit-hash': 'Copy Commit Hash to Clipboard',
  'copy-commit-subject': 'Copy Commit Subject to Clipboard',
  'select-branch': 'Select in Branches Dropdown',
  'copy-branch-name': 'Copy Branch Name to Clipboard',
  'create-archive': 'Create Archive',
  'view-tag-details': 'View Details',
  'copy-tag-name': 'Copy Tag Name to Clipboard',
  'copy-stash-name': 'Copy Stash Name to Clipboard',
  'copy-stash-hash': 'Copy Stash Hash to Clipboard',
});

/** The text of `action` as its entry reads, without the ellipsis of an entry that opens a dialog. */
export function menuActionText(action: MenuAction): string {
  return TEXTS[action];
}

/** What the entry of a branch the Branches dropdown has checked says. */
const UNSELECT_TEXT = 'Unselect in Branches Dropdown';

/** What an entry that opens a dialog ends in. */
const ELLIPSIS = '...';

/** The text of an entry: `text`, ending in an ellipsis when choosing the entry opens a dialog. */
export function entryText(text: string, opensDialog: boolean): string {
  return opensDialog ? `${text}${ELLIPSIS}` : text;
}

function entryOf(action: MenuAction, text = TEXTS[action], opensDialog = false): MenuItem {
  return { action, label: entryText(text, opensDialog), opensDialog };
}

/** The full reference name the Branches dropdown names a branch by: the name `branchEntries` lists it under. */
function branchReference(target: BranchTarget): string {
  return `${target.kind === 'branch' ? LOCAL_PREFIX : REMOTE_PREFIX}${target.name}`;
}

/** The full reference name of a branch target, or `null` when `target` is not a branch. */
export function referenceOf(target: MenuTarget): string | null {
  return target.kind === 'branch' || target.kind === 'remote-branch'
    ? branchReference(target)
    : null;
}

/** What the full reference name of a tag begins with. */
const TAG_PREFIX = 'refs/tags/';

/**
 * The full reference name a branch, a remote branch or a tag is archived by
 * (E05-M01-S04), or `null` for any other target.
 */
export function archiveReferenceOf(target: MenuTarget): string | null {
  return target.kind === 'tag' ? `${TAG_PREFIX}${target.name}` : referenceOf(target);
}

/** The entry that saves an archive: its text is `TEXTS`' own, and it opens the save dialog. */
function archiveEntry(): MenuItem {
  return entryOf('create-archive', undefined, true);
}

/**
 * The entries of `target`'s menu, in groups, or none when it has no menu.
 * `isChecked` says whether the Branches dropdown has a branch checked, by its
 * full reference name, which decides whether its entry selects or unselects.
 */
export function menuGroupsOf(
  target: MenuTarget,
  isChecked: (reference: string) => boolean,
): MenuGroups {
  switch (target.kind) {
    case 'commit':
      return [[entryOf('copy-commit-hash'), entryOf('copy-commit-subject')]];
    case 'branch':
    case 'remote-branch': {
      const select = isChecked(branchReference(target))
        ? entryOf('select-branch', UNSELECT_TEXT)
        : entryOf('select-branch');
      return [[select], [archiveEntry()], [entryOf('copy-branch-name')]];
    }
    case 'tag':
      return target.annotated
        ? [
            [entryOf('view-tag-details', undefined, true), archiveEntry()],
            [entryOf('copy-tag-name')],
          ]
        : [[archiveEntry()], [entryOf('copy-tag-name')]];
    case 'stash':
      return [[entryOf('copy-stash-name'), entryOf('copy-stash-hash')]];
    case 'uncommitted':
      return [];
  }
}

/** What each copy puts on the clipboard of the target that has it, and nothing of any other. */
const COPIES: Readonly<Record<MenuAction, (target: MenuTarget) => string | null>> =
  /* @__PURE__ */ Object.freeze({
    'copy-commit-hash': (target) => (target.kind === 'commit' ? target.hash : null),
    'copy-commit-subject': (target) => (target.kind === 'commit' ? target.subject : null),
    'select-branch': () => null,
    'copy-branch-name': (target) =>
      target.kind === 'branch' || target.kind === 'remote-branch' ? target.name : null,
    'create-archive': () => null,
    'view-tag-details': () => null,
    'copy-tag-name': (target) => (target.kind === 'tag' ? target.name : null),
    'copy-stash-name': (target) => (target.kind === 'stash' ? target.name : null),
    'copy-stash-hash': (target) => (target.kind === 'stash' ? target.hash : null),
  });

/**
 * What `action` puts on the clipboard for `target`, or `null` when `action` is
 * not a copy of something `target` has.
 */
export function copiedTextOf(target: MenuTarget, action: MenuAction): string | null {
  return COPIES[action](target);
}

/** The stash whose commit is row `commitRow` of the page, or `null` when there is none. */
function stashAt(page: MenuPage, commitRow: number): MenuTarget | null {
  for (let ref = 0; ref < refCount(page.refs); ref += 1) {
    if (refKindOf(page.refs, ref) === RefKind.Stash && refCommitOf(page.refs, ref) === commitRow) {
      return {
        kind: 'stash',
        name: refNameOf(page.refs, ref),
        hash: hexHashOf(page.commits, commitRow),
      };
    }
  }
  return null;
}

/** Whether the commit on `commitRow` has a tag of this name that is an annotated tag. */
function isAnnotatedTag(page: MenuPage, commitRow: number, name: string): boolean {
  for (let ref = 0; ref < refCount(page.refs); ref += 1) {
    if (
      refKindOf(page.refs, ref) === RefKind.Tag &&
      refCommitOf(page.refs, ref) === commitRow &&
      refNameOf(page.refs, ref) === name &&
      (refFlagsOf(page.refs, ref) & RefFlag.AnnotatedTag) !== 0
    ) {
      return true;
    }
  }
  return false;
}

/** The target a label names: a stash is the one on this row, a branch is local unless a remote's section was pointed at. */
function labelTarget(page: MenuPage, commitRow: number, label: PointedLabel): MenuTarget {
  if (label.remote !== null) {
    return { kind: 'remote-branch', name: `${label.remote}/${label.name}` };
  }
  switch (label.kind) {
    case RefKind.LocalHead:
      return { kind: 'branch', name: label.name };
    case RefKind.RemoteBranch:
    case RefKind.RemoteSymbolicHead:
      return { kind: 'remote-branch', name: label.name };
    case RefKind.Tag:
      return {
        kind: 'tag',
        name: label.name,
        annotated: isAnnotatedTag(page, commitRow, label.name),
      };
    case RefKind.Stash:
      return { kind: 'stash', name: label.name, hash: hexHashOf(page.commits, commitRow) };
  }
}

/**
 * What a right-click on layout row `row` of `page` names: the `label` under the
 * pointer, or, with none, the row itself, which is a stash when a stash's commit
 * is the row's and a commit otherwise. The uncommitted changes' row is its own
 * target, which has no menu. `null` when `row` is not a row of the page.
 *
 * Row 0 is the uncommitted row when the working tree has changes, and every later
 * row is the commit one before its own index (`src/contracts/graph-page.ts`).
 */
export function menuTargetAt(
  page: MenuPage,
  row: number,
  label: PointedLabel | null,
): MenuTarget | null {
  const commitRow = page.workingTree.hasChanges ? row - 1 : row;
  if (row < 0 || commitRow >= page.commits.count) {
    return null;
  }
  if (commitRow < 0) {
    return { kind: 'uncommitted' };
  }
  if (label !== null) {
    return labelTarget(page, commitRow, label);
  }
  return (
    stashAt(page, commitRow) ?? {
      kind: 'commit',
      hash: hexHashOf(page.commits, commitRow),
      subject: subjectOf(page.commits, commitRow),
    }
  );
}
