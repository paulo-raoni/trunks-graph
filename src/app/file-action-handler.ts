import { realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';

import { clipboard, shell } from 'electron';

import { absolutePathIn, FailureKind, fileActionRequestOf } from '../contracts/index';
import type { FileActionRequest, FileActionResponse } from '../contracts/index';
import type { FilePlace } from '../ports/repository-reader';

import type { RepositoryClient } from './repository-client';

/**
 * What a person can do with one changed file, answered by the main process
 * (E04-M01-S10): moved out of `./handlers.ts` by E04-M02-S11, to make room there
 * under the 300-line limit; its text is unchanged but for the client it is now
 * given in place of the handlers' context.
 */

/** What a request for a file action is told when it is not one. */
const NOT_A_FILE_ACTION =
  'The request names neither one of the three file actions on a file of a commit or of the uncommitted changes.';

/** The separator the platform's paths are written with. */
const SEPARATOR = process.platform === 'win32' ? '\\' : '/';

/**
 * A failure the window shows in the files pane: a refusal of this application's
 * own, whether or not git was asked anything first, and never git's failure.
 */
function refused(message: string): FileActionResponse {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** Whether a file or a folder exists at `path`. */
async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * `path` with every link and junction resolved as far as it exists: the deepest
 * existing ancestor resolved, and the names below it as written. A file a commit
 * deleted has no place on the disk to resolve, but its folders have.
 */
async function resolvedPath(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(await resolvedPath(parent), basename(path));
  }
}

/** Whether `absolute` is below `top` once every link and junction of both is resolved. */
async function leadsInside(top: string, absolute: string): Promise<boolean> {
  const from = relative(await resolvedPath(top), await resolvedPath(absolute));
  return from !== '' && from !== '..' && !from.startsWith(`..${sep}`) && !isAbsolute(from);
}

/** Put the absolute path of `path` on the clipboard, or say it has none. */
async function copyAbsolute(path: string, absolute: string | null): Promise<FileActionResponse> {
  if (absolute === null) {
    return refused(`\`${path}\` has no absolute path below the repository.`);
  }
  await clipboard.writeText(absolute);
  return { ok: true, value: { path: absolute } };
}

/**
 * Do one thing with one changed file (E04-M01-S10).
 *
 * The request came from the page and is checked once, here, before anything of it
 * reaches git, the file system or the clipboard (`fileActionRequestOf`). A
 * relative copy starts no git process. An absolute copy and an `Open File` ask the
 * utility process for the repository's top level, and `Open File` of a commit's
 * file for where the working tree has the file now. Opening **shows the file in
 * the system's file manager and runs nothing**: the system's default program
 * for a script or an executable in a repository would run it. A file that leads
 * out of the working tree through a link or a junction is refused by both
 * absolute actions.
 */
export async function fileAction(
  client: RepositoryClient,
  value: unknown,
): Promise<FileActionResponse> {
  const request: FileActionRequest | null = fileActionRequestOf(value);
  if (request === null) {
    return refused(NOT_A_FILE_ACTION);
  }
  if (request.action === 'copy-relative-path') {
    await clipboard.writeText(request.path);
    return { ok: true, value: { path: request.path } };
  }
  const opening = request.action === 'open-file';
  const place = await client.ask<FilePlace>({
    kind: 'file-place',
    target: request.target,
    path: request.path,
    follow: opening,
  });
  if (!place.ok) {
    return place;
  }
  const relative = place.value.path;
  const absolute = relative === null ? null : absolutePathIn(place.value.top, relative, SEPARATOR);
  if (absolute !== null && !(await leadsInside(place.value.top, absolute))) {
    return refused(`\`${request.path}\` leads out of the repository's working tree.`);
  }
  if (!opening) {
    return copyAbsolute(request.path, absolute);
  }
  if (absolute === null || !(await exists(absolute))) {
    return refused(`\`${request.path}\` is not in the working tree.`);
  }
  shell.showItemInFolder(absolute);
  return { ok: true, value: { path: absolute } };
}
