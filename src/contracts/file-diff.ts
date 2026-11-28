import { detailsTargetOf } from './commit-details';
import type { DetailsTarget } from './commit-details';
import { isRelativeFilePath } from './file-action';
import type { Result } from './result';

/**
 * The changes of one file listed in the Commit Details View, as lines grouped in
 * hunks (E04-M02-S04), and the one place a request for them is checked before
 * anything of it reaches git or the file system.
 *
 * The diff is git's own patch, read in the utility process and parsed there
 * (`docs/ADR-0002-architecture-and-performance.md` decision 2). A commit's file,
 * a stash's among them, is read against the commit's first parent, or against the
 * empty tree for a root commit: the pair its changed files are listed against. The
 * uncommitted changes' file is read against HEAD's commit, staged and unstaged
 * together, as the list holds it. An untracked file is read as wholly added. The
 * slice document, `S04-reading-a-files-diff.md`, has how git is asked and what
 * each request costs.
 */

/** Read the changes of one file listed in the details of `target`. */
export interface FileDiffRequest {
  readonly target: DetailsTarget;
  /** `ChangedFile.path`. */
  readonly path: string;
  /** `ChangedFile.oldPath`: the path a renamed or copied file came from, else `null`. */
  readonly oldPath: string | null;
  /** Whether the list gave the file the status `untracked`. */
  readonly untracked: boolean;
}

export type DiffLineKind = 'context' | 'added' | 'removed';

export interface DiffLine {
  readonly kind: DiffLineKind;
  /**
   * The line without its line feed. A carriage return before it is kept as it was
   * read: an untracked file is read from the disk as it is, returns and all, and a
   * tracked file's lines are git's, so a working file git reads through its clean
   * filter, as `core.autocrlf` asks, can have lost its returns.
   */
  readonly text: string;
}

export interface DiffHunk {
  /** The first line's number in the old file, from 1; 0 when the old side of the hunk is empty. */
  readonly oldStart: number;
  readonly oldLines: number;
  readonly newStart: number;
  readonly newLines: number;
  readonly lines: readonly DiffLine[];
}

export interface FileDiff {
  /** The request's own paths, never read from git's output. */
  readonly path: string;
  readonly oldPath: string | null;
  /** Git called the file, or one of its sections, binary: no hunk. */
  readonly binary: boolean;
  readonly hunks: readonly DiffHunk[];
  /** The old file's last line has no line feed, and the diff reaches it. */
  readonly oldLacksFinalNewline: boolean;
  /** The same, of the new file. */
  readonly newLacksFinalNewline: boolean;
  /**
   * The bound was reached ({@link FILE_DIFF_LINE_LIMIT}, {@link FILE_DIFF_BYTE_LIMIT}):
   * what followed the last line held was not read, so lines of the diff are missing
   * after it.
   */
  readonly truncated: boolean;
}

export type FileDiffResponse = Result<FileDiff>;

/** The most lines a reply holds. The task's author's choice, not a measurement. */
export const FILE_DIFF_LINE_LIMIT = 5000;

/**
 * The most bytes of git's patch, or of an untracked file, a reply is made from.
 * The task's author's choice, not a measurement.
 */
export const FILE_DIFF_BYTE_LIMIT = 1_048_576;

/**
 * The request `value` is, or `null`: a target {@link detailsTargetOf} accepts, a
 * `path` {@link isRelativeFilePath} accepts, an `oldPath` that is `null` or one it
 * accepts, and an `untracked` that is a boolean, with `oldPath` `null` when
 * `untracked` is true. The answer is a new object holding those four fields alone.
 */
export function fileDiffRequestOf(value: unknown): FileDiffRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { target, path, oldPath, untracked } = value as {
    readonly target?: unknown;
    readonly path?: unknown;
    readonly oldPath?: unknown;
    readonly untracked?: unknown;
  };
  const checked = detailsTargetOf(target);
  if (checked === null || !isRelativeFilePath(path) || typeof untracked !== 'boolean') {
    return null;
  }
  if (oldPath === null) {
    return { target: checked, path, oldPath, untracked };
  }
  if (untracked || !isRelativeFilePath(oldPath)) {
    return null;
  }
  return { target: checked, path, oldPath, untracked };
}
