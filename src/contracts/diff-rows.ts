import type { DetailsTarget } from './commit-details';
import type { DetailsPlace } from './details-layout';
import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from './file-diff';
import type { DiffLineKind, FileDiff, FileDiffRequest } from './file-diff';
import type { FileRow } from './file-tree';

/**
 * The rules of the diff view (E04-M02-S05): which request a file's row makes, which
 * rows and which sentences a reply is drawn as, what the view's head says, and
 * where the details area sits while a diff is shown.
 *
 * Here and not in `src/ui/`, because the renderer holds no rule
 * (`docs/ADR-0002-architecture-and-performance.md` decision 1) and this ring is the
 * one inside both the renderer's reach and the mutation gate's scope. The wording of
 * the sentences and the spelling of a hunk's row are this project's own choice.
 */

/** The request for the diff of `file`, a row of the files listed in `target`. */
export function fileDiffRequestFor(
  target: DetailsTarget,
  file: Pick<FileRow, 'path' | 'oldPath' | 'status'>,
): FileDiffRequest {
  return {
    target,
    path: file.path,
    oldPath: file.oldPath,
    untracked: file.status === 'untracked',
  };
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

/** The rows of a reply, in the order they are drawn. */
export function diffRowsOf(diff: FileDiff): readonly DiffRow[] {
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

/** What the view says about a reply besides its rows, in order; empty for an ordinary diff. */
export function diffNotesOf(diff: FileDiff): readonly string[] {
  if (diff.binary) {
    return [BINARY_NOTE];
  }
  const notes: string[] = [];
  if (diff.hunks.length === 0 && !diff.truncated) {
    notes.push(NO_CHANGE_NOTE);
  }
  if (diff.oldLacksFinalNewline) {
    notes.push('The old file does not end with a line feed.');
  }
  if (diff.newLacksFinalNewline) {
    notes.push('The new file does not end with a line feed.');
  }
  if (diff.truncated) {
    notes.push(
      `Only the first part of the diff is shown: it stops at ${String(FILE_DIFF_LINE_LIMIT)} lines or ${String(FILE_DIFF_BYTE_LIMIT)} bytes.`,
    );
  }
  return notes;
}

/** The view's head: the file's path, or `<oldPath> → <path>` for a row that has an old path. */
export function diffTitleOf(file: Pick<FileDiffRequest, 'path' | 'oldPath'>): string {
  return file.oldPath === null ? file.path : `${file.oldPath} → ${file.path}`;
}

/**
 * The place the details area is drawn in: docked while a diff is shown, because the
 * diff covers the list and the area must stay where a person can reach it, and the
 * place a person chose otherwise. The chosen place is never changed by this.
 */
export function placeInForce(chosen: DetailsPlace, diffShown: boolean): DetailsPlace {
  return diffShown ? 'docked' : chosen;
}
