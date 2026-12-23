import type { DetailsTarget } from './commit-details';
import type { DetailsPlace } from './details-layout';
import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from './file-diff';
import type { DiffLineKind, FileCompare, FileDiff, FileDiffRequest } from './file-diff';
import type { FileEncoding } from './file-encoding';
import type { FileRow } from './file-tree';

/**
 * The rules of the diff view (E04-M02-S05, S06): which request a file's row makes and
 * which views of a file its menu offers, which rows and which sentences a reply is
 * drawn as for each of them, what the view's head says, and where the details area
 * sits while a diff is shown.
 *
 * Here and not in `src/ui/`, because the renderer holds no rule
 * (`docs/ADR-0002-architecture-and-performance.md` decision 1) and this ring is the
 * one inside both the renderer's reach and the mutation gate's scope. The wording of
 * the sentences and the spelling of a hunk's row are this project's own choice.
 */

/**
 * The request for what `compare` says of `file`, a row of the files listed in
 * `target`. The file's text at a revision, and its diff with the working file, are
 * read at the file's own path, so a renamed file's old path is left out of them. The
 * text is decoded with `encoding`, the repository's (E04-M02-S07).
 */
export function fileDiffRequestFor(
  target: DetailsTarget,
  file: Pick<FileRow, 'path' | 'oldPath' | 'status'>,
  compare: FileCompare,
  encoding: FileEncoding,
): FileDiffRequest {
  return {
    target,
    path: file.path,
    oldPath: compare === 'changes' ? file.oldPath : null,
    untracked: file.status === 'untracked',
    compare,
    encoding,
  };
}

/**
 * What a file's menu offers to show, in its order: its changes for every file, and
 * after them its text at the commit and its diff with the working file for a file of
 * a commit that the commit holds. A deleted file is not in the commit, and a file of
 * the uncommitted changes is at its revision in the working folder, which opening
 * the file shows.
 */
export function fileViewsOf(
  target: DetailsTarget,
  file: Pick<FileRow, 'status'>,
): readonly FileCompare[] {
  return target.kind === 'commit' && file.status !== 'deleted'
    ? ['changes', 'at-revision', 'with-working-file']
    : ['changes'];
}

export type DiffRowKind = 'hunk' | DiffLineKind;

export interface DiffRow {
  readonly kind: DiffRowKind;
  /** The line's number in the old file, from 1; `null` for an added line and for a hunk's row. */
  readonly oldNumber: number | null;
  /** The line's number in the new file, from 1; `null` for a removed line and for a hunk's row. */
  readonly newNumber: number | null;
  /** The line as the reply holds it; for a hunk's row, `@@ -a,b +c,d @@`. */
  readonly text: string;
}

/**
 * The rows of a reply, in the order they are drawn. The file at a revision is its
 * lines alone, numbered from 1 in the new column and none a change.
 */
export function diffRowsOf(diff: FileDiff, compare: FileCompare): readonly DiffRow[] {
  if (compare === 'at-revision') {
    return diff.hunks
      .flatMap((hunk) => hunk.lines)
      .map((line, index): DiffRow => ({
        kind: 'context',
        oldNumber: null,
        newNumber: index + 1,
        text: line.text,
      }));
  }
  const rows: DiffRow[] = [];
  for (const hunk of diff.hunks) {
    rows.push({
      kind: 'hunk',
      oldNumber: null,
      newNumber: null,
      text: `@@ -${String(hunk.oldStart)},${String(hunk.oldLines)} +${String(hunk.newStart)},${String(hunk.newLines)} @@`,
    });
    let [oldNumber, newNumber] = [hunk.oldStart, hunk.newStart];
    for (const line of hunk.lines) {
      const old = line.kind === 'added' ? null : oldNumber++;
      const added = line.kind === 'removed' ? null : newNumber++;
      rows.push({ kind: line.kind, oldNumber: old, newNumber: added, text: line.text });
    }
  }
  return rows;
}

/** What the view says of a binary reply, and of it alone. */
const BINARY_NOTE = 'Binary file: its content is not shown.';

/** What the view says of a reply with no line to show. */
const NO_CHANGE_NOTE = 'No line of this file changed.';

/** The sentences of a diff whose sides are named by `old` and `added`, and that has none to show. */
function changeNotesOf(
  diff: FileDiff,
  none: string,
  old: string,
  added: string,
): readonly string[] {
  const notes: string[] = [];
  if (diff.hunks.length === 0 && !diff.truncated) {
    notes.push(none);
  }
  if (diff.oldLacksFinalNewline) {
    notes.push(old);
  }
  if (diff.newLacksFinalNewline) {
    notes.push(added);
  }
  if (diff.truncated) {
    notes.push(
      `Only the first part of the diff is shown: it stops at ${String(FILE_DIFF_LINE_LIMIT)} lines or ${String(FILE_DIFF_BYTE_LIMIT)} bytes.`,
    );
  }
  return notes;
}

/** The sentences of a file shown whole: it has no old side, so only the new file's line feed is said. */
function textNotesOf(diff: FileDiff): readonly string[] {
  const notes: string[] = [];
  if (diff.hunks.length === 0 && !diff.truncated) {
    notes.push('The file is empty.');
  }
  if (diff.newLacksFinalNewline) {
    notes.push('The file does not end with a line feed.');
  }
  if (diff.truncated) {
    notes.push(
      `Only the first part of the file is shown: it stops at ${String(FILE_DIFF_LINE_LIMIT)} lines or ${String(FILE_DIFF_BYTE_LIMIT)} bytes.`,
    );
  }
  return notes;
}

/** What the view says about a reply besides its rows, in order; empty for an ordinary diff. */
export function diffNotesOf(diff: FileDiff, compare: FileCompare): readonly string[] {
  if (diff.binary) {
    return [BINARY_NOTE];
  }
  if (compare === 'at-revision') {
    return textNotesOf(diff);
  }
  return compare === 'with-working-file'
    ? changeNotesOf(
        diff,
        'The working file is the same as at this revision.',
        'The file at this revision does not end with a line feed.',
        'The working file does not end with a line feed.',
      )
    : changeNotesOf(
        diff,
        NO_CHANGE_NOTE,
        'The old file does not end with a line feed.',
        'The new file does not end with a line feed.',
      );
}

/**
 * The view's head: the file's path, or `<oldPath> → <path>` for a row that has an old
 * path; for a file at a revision, `<path> at <hash7>`, and for its diff with the
 * working file, `<path>: <hash7> against the working file`, `<hash7>` being the first
 * seven characters of the target's hash.
 */
export function diffTitleOf(
  request: Pick<FileDiffRequest, 'target' | 'path' | 'oldPath' | 'compare'>,
): string {
  const { target, path, oldPath, compare } = request;
  if (compare === 'changes' || target.kind !== 'commit') {
    return oldPath === null ? path : `${oldPath} → ${path}`;
  }
  const short = target.hash.slice(0, 7);
  return compare === 'at-revision'
    ? `${path} at ${short}`
    : `${path}: ${short} against the working file`;
}

/**
 * The place the details area is drawn in: docked while a diff is shown, because the
 * diff takes the list's width to the right of the Graph column and the area must stay
 * where a person can reach it, and the place a person chose otherwise. The chosen
 * place is never changed by this.
 */
export function placeInForce(chosen: DetailsPlace, diffShown: boolean): DetailsPlace {
  return diffShown ? 'docked' : chosen;
}
