import { dialog, ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';

import {
  archiveFileNameOf,
  archiveFormatOf,
  archiveRequestOf,
  archiveWriteRequestOf,
  CHANNELS,
  FailureKind,
} from '../contracts/index';
import type { ArchiveFileResponse } from '../contracts/index';
import type { ArchiveWritten } from '../ports/index';

import type { RepositoryClient } from './repository-client';

/**
 * Saving an archive (E05-M01-S04), moved into a module of its own as
 * `./file-action-handler.ts` was, so that `./handlers.ts` stays under its line limit.
 *
 * **Two channels, and one pair kept between them.** The window asks where first
 * (`CHANNELS.chooseArchiveFile`): the system's save dialog, modal to the window, and
 * what the person chose is kept together with the reference it was chosen for. Then it
 * asks for the write (`CHANNELS.writeArchive`), and only that pair is written, once. The
 * page is not trusted: it cannot name a path the person did not choose in the system's
 * dialog, and it cannot write a path twice. Both requests are checked first, and a
 * request that is not one asks no one anything.
 *
 * The utility process is asked the question of `./repository-protocol.ts`; it refuses
 * when no repository is open, and the reader refuses what it cannot write.
 */

/** What the save dialog says at the top, and the two file types it offers, in order. */
const SAVE_TITLE = 'Create Archive';
const FILE_TYPES = [
  { name: 'TAR Archive', extensions: ['tar'] },
  { name: 'ZIP Archive', extensions: ['zip'] },
];

const NOT_AN_ARCHIVE = 'The request names no branch or tag whose archive can be saved.';
const NOT_CHOSEN = 'The archive asked for is not the one the person chose a file for.';
const NO_FILE = 'No file was chosen.';
const NOT_A_FORMAT = 'An archive is saved as a .tar or a .zip file.';

/** What the handlers need of the rest of the composition root. */
export interface ArchiveContext {
  /** The seam to the process that reads repositories. */
  readonly client: Pick<RepositoryClient, 'ask'>;
  /** The window a modal dialog belongs to, looked up when one is shown. */
  readonly windowOf: () => BrowserWindow | null;
}

/** The one archive the window may write next: the reference and the file chosen for it. */
interface Chosen {
  readonly reference: string;
  readonly output: string;
}

function refused(message: string): ArchiveFileResponse {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** Show the save dialog for `reference`, and answer the path chosen, or `null` when none was. */
async function savePathOf(context: ArchiveContext, reference: string): Promise<string | null> {
  const parent = context.windowOf();
  const options = {
    title: SAVE_TITLE,
    defaultPath: archiveFileNameOf(reference),
    filters: FILE_TYPES,
    properties: ['showOverwriteConfirmation' as const],
  };
  const saved =
    parent === null
      ? await dialog.showSaveDialog(options)
      : await dialog.showSaveDialog(parent, options);
  return saved.canceled || saved.filePath === '' ? null : saved.filePath;
}

/** Register the two channels of an archive. Called once, from `registerHandlers`. */
export function registerArchiveHandlers(context: ArchiveContext): void {
  let chosen: Chosen | null = null;

  ipcMain.handle(
    CHANNELS.chooseArchiveFile,
    async (_event: unknown, value: unknown): Promise<ArchiveFileResponse> => {
      const request = archiveRequestOf(value);
      if (request === null) {
        return refused(NOT_AN_ARCHIVE);
      }
      const output = await savePathOf(context, request.reference);
      if (output === null) {
        return { ok: false, kind: FailureKind.Cancelled, message: NO_FILE };
      }
      if (archiveFormatOf(output) === null) {
        return refused(NOT_A_FORMAT);
      }
      chosen = { reference: request.reference, output };
      return { ok: true, value: { output } };
    },
  );

  ipcMain.handle(
    CHANNELS.writeArchive,
    async (_event: unknown, value: unknown): Promise<ArchiveFileResponse> => {
      const request = archiveWriteRequestOf(value);
      if (request === null) {
        return refused(NOT_AN_ARCHIVE);
      }
      const format = archiveFormatOf(request.output);
      if (
        format === null ||
        chosen?.reference !== request.reference ||
        chosen.output !== request.output
      ) {
        return refused(NOT_CHOSEN);
      }
      chosen = null;
      return context.client.ask<ArchiveWritten>({ kind: 'archive', ...request, format });
    },
  );
}
