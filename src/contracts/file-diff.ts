import { detailsTargetOf } from './commit-details';
import type { DetailsTarget } from './commit-details';
import { isRelativeFilePath } from './file-action';
import { fileEncodingOf } from './file-encoding';
import type { FileEncoding } from './file-encoding';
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
 *
 * A request also says what to show of the file (E04-M02-S06, {@link FileCompare}):
 * its changes, its whole text as it was at a commit, or the diff from the file at a
 * commit to the file in the working folder. The last two are read for a commit alone,
 * and `S06-file-at-revision.md` has how git is asked for them.
 *
 * It also says which encoding the file's text is decoded with (E04-M02-S07,
 * {@link FileEncoding}): git hands a file's bytes over unchanged, so the text of
 * every line, a hunk's context, additions and removals, is read in that encoding.
 */

/**
 * What a file's view shows: its changes (what a click on its row shows), its text
 * at the commit, or its diff with the working file.
 */
export type FileCompare = 'changes' | 'at-revision' | 'with-working-file';

/** The three values of {@link FileCompare}. */
const COMPARES: readonly unknown[] = ['changes', 'at-revision', 'with-working-file'];

/** Read what `compare` says of one file listed in the details of `target`. */
export interface FileDiffRequest {
  readonly target: DetailsTarget;
  /** `ChangedFile.path`. */
  readonly path: string;
  /** `ChangedFile.oldPath`: the path a renamed or copied file came from, else `null`. */
  readonly oldPath: string | null;
  /** Whether the list gave the file the status `untracked`. */
  readonly untracked: boolean;
  /** What to show of the file. */
  readonly compare: FileCompare;
  /** The encoding the file's bytes are decoded with. */
  readonly encoding: FileEncoding;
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
 * The `compare` a request of `target` and `oldPath` can make, or `null`: one of the
 * three, and the two views of a revision only for a commit and an `oldPath` of `null`.
 */
function compareOf(compare: unknown, target: DetailsTarget, oldPath: unknown): FileCompare | null {
  if (!COMPARES.includes(compare)) {
    return null;
  }
  const asked = compare as FileCompare;
  return asked === 'changes' || (target.kind === 'commit' && oldPath === null) ? asked : null;
}

/**
 * What a request of `target` and `oldPath` asks to read and how: its `compare` and its
 * `encoding` as {@link compareOf} and {@link fileEncodingOf} accept them, or `null`
 * when either is refused. The two fields are in the order of the request.
 */
function optionsOf(
  value: { readonly compare?: unknown; readonly encoding?: unknown },
  target: DetailsTarget,
  oldPath: unknown,
): Pick<FileDiffRequest, 'compare' | 'encoding'> | null {
  const compare = compareOf(value.compare, target, oldPath);
  const encoding = fileEncodingOf(value.encoding);
  return compare === null || encoding === null ? null : { compare, encoding };
}

/**
 * The request `value` is, or `null`: a target {@link detailsTargetOf} accepts, a
 * `path` {@link isRelativeFilePath} accepts, an `oldPath` that is `null` or one it
 * accepts, an `untracked` that is a boolean, and a `compare` that is one of the
 * three of {@link FileCompare}, and an `encoding` that is one of the eight of
 * {@link FileEncoding}: none is a refusal, not a default. `oldPath` is `null` when
 * `untracked` is true, and `'at-revision'` and `'with-working-file'` are accepted
 * only for a target of kind `commit` and an `oldPath` of `null`. The answer is a new
 * object holding those six fields alone.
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
  const asked = optionsOf(value, checked, oldPath);
  if (asked === null) {
    return null;
  }
  if (oldPath === null) {
    return { target: checked, path, oldPath, untracked, ...asked };
  }
  if (untracked || !isRelativeFilePath(oldPath)) {
    return null;
  }
  return { target: checked, path, oldPath, untracked, ...asked };
}
