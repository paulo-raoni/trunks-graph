import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';

import { FailureKind, FILE_DIFF_BYTE_LIMIT } from '../contracts/index';
import type { FileDiff, Result } from '../contracts/index';
import { createAddedFileParser, finishAddedFile, pushFileDiff } from '../core/parse/index';
import type { FileDiffQuery } from '../ports/index';

import { createTextConverter } from './text-encoding';

/**
 * An untracked file of the working tree, read from the disk as wholly added
 * (E04-M02-S04), moved out of `./git-file-diff.ts` by E04-M02-S07 to make room for
 * the conversion of the file's encoding.
 *
 * It is read not through git, because `git diff --no-index` exits 1 for every
 * difference, which `runGit` answers as git's failure. It is read only when it is a
 * file, not a link, lying inside the top level once every link and junction is
 * resolved, and never past `FILE_DIFF_BYTE_LIMIT` bytes of the disk's file. Its bytes
 * are converted to UTF-8 from the request's encoding before the parser reads them, so
 * the bound counts the file's bytes and the parser's own bound counts the converted ones.
 */

/** Bytes read from an untracked file at a time. */
const READ_SIZE = 65_536;

/** A refusal of this application's own: before git ran, or after it answered without failing. */
function refused(message: string): Result<never> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** Whether `file` is below `top` once every link and junction of both is resolved. */
async function liesBelow(top: string, file: string): Promise<boolean> {
  const from = relative(await realpath(top), await realpath(file));
  return from !== '' && !from.startsWith(`..${sep}`) && from !== '..' && !isAbsolute(from);
}

/** An untracked file of the working tree, read from the disk as wholly added. */
export async function readUntracked(top: string, query: FileDiffQuery): Promise<Result<FileDiff>> {
  const file = join(top, ...query.path.split('/'));
  const found = await lstat(file).catch(() => null);
  if (found === null) {
    return refused(`\`${query.path}\` is not in the working tree.`);
  }
  if (!found.isFile()) {
    return refused(`\`${query.path}\` is not a file of the working tree.`);
  }
  if (!(await liesBelow(top, file))) {
    return refused(`\`${query.path}\` leads out of the repository's working tree.`);
  }
  const parser = createAddedFileParser();
  const converter = createTextConverter(query.encoding);
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const wanted = Math.min(size, FILE_DIFF_BYTE_LIMIT);
    const buffer = new Uint8Array(Math.min(READ_SIZE, wanted));
    for (let taken = 0; taken < wanted;) {
      const length = Math.min(buffer.length, wanted - taken);
      const { bytesRead } = await handle.read(buffer, 0, length, taken);
      if (bytesRead === 0) {
        break;
      }
      pushFileDiff(parser, converter.push(buffer.subarray(0, bytesRead)));
      taken += bytesRead;
    }
    pushFileDiff(parser, converter.end());
    return { ok: true, value: finishAddedFile(parser, query, size > wanted) };
  } finally {
    await handle.close();
  }
}
