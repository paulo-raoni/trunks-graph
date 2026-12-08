import type { BranchSelection } from './ipc';

/**
 * Which kinds of reference a page reads and shows (E01-M02-S04): the four
 * switches a {@link BranchSelection} carries, each resolved to a boolean.
 *
 * **Why this ring.** What a switch turns off is a decision that can be wrong, and
 * `src/adapters/` and `src/ui/` are outside the mutation gate's scope, so both
 * ask here instead of reading the optional fields themselves. This ring imports
 * only its siblings and keeps nothing between calls.
 */
export interface ShownReferences {
  /** Whether remote-tracking branches are read and labelled. */
  readonly showRemoteBranches: boolean;
  /** Whether tags are read and labelled. */
  readonly showTags: boolean;
  /** Whether a commit only a tag reaches is read. */
  readonly showCommitsOnlyReferencedByTags: boolean;
  /** Whether stashes are read, shown as rows and walked. */
  readonly showStashes: boolean;
}

/** Whether `flag` is on: an absent one reads as `true`, and only `false` itself is off. */
function isOn(flag: boolean | undefined): boolean {
  return flag !== false;
}

/**
 * The four switches of `selection`, each resolved: a field that is absent shows,
 * so every selection kept before these fields existed keeps its meaning, and a
 * value that is not `false` shows (the main process refuses a record holding one
 * that is not a boolean before it keeps it).
 */
export function shownReferences(selection: BranchSelection): ShownReferences {
  return {
    showRemoteBranches: selection.showRemoteBranches,
    showTags: isOn(selection.showTags),
    showCommitsOnlyReferencedByTags: isOn(selection.showCommitsOnlyReferencedByTags),
    showStashes: isOn(selection.showStashes),
  };
}

/**
 * Whether the walk of every branch names `--tags`: only when both tags and the
 * commits only a tag reaches are shown. A tag that is hidden has no label to
 * show, and a commit only it reaches is not read; a tag shown beside hidden
 * tag-only commits is read as a reference instead, never walked.
 */
export function walksTags(selection: BranchSelection): boolean {
  const shown = shownReferences(selection);
  return shown.showTags && shown.showCommitsOnlyReferencedByTags;
}
