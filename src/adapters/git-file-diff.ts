import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';

import { detailsTargetOf, FailureKind, FILE_DIFF_BYTE_LIMIT } from '../contracts/index';
import type { FileDiff, Result } from '../contracts/index';
import {
  createAddedFileParser,
  createFileDiffParser,
  diffPairOf,
  diffPlaceOf,
  fileDiffPathspecs,
  finishAddedFile,
  finishFileDiff,
  literalPathspecsOn,
  outerPaths,
  pushFileDiff,
} from '../core/parse/index';
import type { DiffPlace, FileDiffParser } from '../core/parse/index';
import type { FileDiffQuery } from '../ports/index';

import { diffPlaceArgs, fileDiffArgs, objectTypeArgs } from './git-commands';
import { runGit } from './git-process';

/**
 * One file's diff (E04-M02-S04): two git processes for a file of a commit, a
 * stash or the uncommitted changes, one for an untracked file of the working
 * tree, none for a refused target; and where `GIT_LITERAL_PATHSPECS` is set, one
 * `git cat-file` more for each path and side of the diff (`holdsFolder`), because
 * then no pathspec can leave a folder's files out of a file's diff. A file moved into
 * a folder of its own name, or out of it, costs none: its pathspecs match every file
 * changed there, and `renameSectionFeed` keeps only the rename's section.
 *
 * Like `./git-details.ts` it holds no rule about what the output means: which
 * pair is read, how a path becomes a pathspec and what the patch says are
 * `src/core/parse/file-diff.ts`'s. It checks the target with `detailsTargetOf`
 * before anything of it reaches a command line, asks `git rev-parse` for the top
 * level and the parents or HEAD's commit (`diffPlaceArgs`), then runs `git diff`
 * in the top level (`fileDiffArgs`) and streams its patch to the parser. The path
 * was checked by the main process (`fileDiffRequestOf`), and reaches git only
 * after `--`, as a literal pathspec.
 *
 * **Once the bound is reached, git is left to finish** and what it prints after
 * is dropped, unread (`pushFileDiff`), and the reply is the truncated diff. For a
 * file of 200 000 changed lines git 2.56.0 printed 13 377 895 bytes, of which the
 * read takes 196 608, and a diff ended at the bound took 538 to 656 ms where one
 * left to finish took 512 to 653 ms, five runs each on a loaded machine: git
 * computes the whole diff before it prints, and ending it costs a `taskkill` of
 * its own on Windows (`endedBy` of `./git-process.ts`). The slice document has
 * the readings.
 *
 * **An untracked file of the working tree is read from the disk**, not through
 * git: `git diff --no-index` exits 1 for every difference, which `runGit` answers
 * as git's failure. It is read only when it is a file, not a link, lying inside
 * the top level once every link and junction is resolved, and never past
 * `FILE_DIFF_BYTE_LIMIT`.
 */

/** What a request is told when it names neither a commit by its full object name nor the uncommitted changes. */
const NOT_A_TARGET =
  'The file asked for is in neither a commit by its full object name nor the uncommitted changes.';

/** Bytes read from an untracked file at a time. */
const READ_SIZE = 65_536;

/** A refusal of this application's own: before git ran, or after it answered without failing. */
function refused(message: string): Result<never> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** The top level and the revisions after it, from `git rev-parse`. */
async function readPlace(
  executable: string,
  repositoryPath: string,
  hash: string | null,
): Promise<Result<DiffPlace>> {
  const chunks: Uint8Array[] = [];
  const outcome = await runGit({
    executable,
    args: diffPlaceArgs(repositoryPath, hash),
    onOutput: (chunk) => {
      chunks.push(chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  return { ok: true, value: diffPlaceOf(Buffer.concat(chunks).toString('utf8')) };
}

/** Whether `file` is below `top` once every link and junction of both is resolved. */
async function liesBelow(top: string, file: string): Promise<boolean> {
  const from = relative(await realpath(top), await realpath(file));
  return from !== '' && !from.startsWith(`..${sep}`) && from !== '..' && !isAbsolute(from);
}

/** An untracked file of the working tree, read from the disk as wholly added. */
async function readUntracked(top: string, query: FileDiffQuery): Promise<Result<FileDiff>> {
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
      pushFileDiff(parser, buffer.subarray(0, bytesRead));
      taken += bytesRead;
    }
    return { ok: true, value: finishAddedFile(parser, query, size > wanted) };
  } finally {
    await handle.close();
  }
}

/**
 * Whether `path` is a folder on one side of the diff: in the commit or tree
 * `side` names, when `git cat-file -t` says `tree`; or in the working tree, `side`
 * being `null`, when git names no object for it in the index and the disk holds a
 * folder there. A path git cannot find is no folder.
 */
async function holdsFolder(
  executable: string,
  top: string,
  side: string | null,
  path: string,
): Promise<boolean> {
  const chunks: Uint8Array[] = [];
  const outcome = await runGit({
    executable,
    args: objectTypeArgs(top, `${side ?? ''}:${path}`),
    onOutput: (chunk) => {
      chunks.push(chunk);
    },
  });
  if (side !== null) {
    return outcome.ok && Buffer.concat(chunks).toString('utf8').trim() === 'tree';
  }
  const found = outcome.ok ? null : await lstat(join(top, ...path.split('/'))).catch(() => null);
  return found?.isDirectory() === true;
}

/**
 * The first of `paths` that is a folder on either side of the diff and that no
 * other of them lies below, or `null`. Asked only where every pathspec is
 * literal, with one `git cat-file` for each path and side.
 */
async function folderAmongSides(
  executable: string,
  top: string,
  sides: readonly (string | null)[],
  paths: readonly string[],
): Promise<string | null> {
  const asked = paths.flatMap((path) =>
    sides.map(async (side) => ((await holdsFolder(executable, top, side, path)) ? path : null)),
  );
  const found = new Set((await Promise.all(asked)).filter((path) => path !== null));
  return outerPaths(paths).find((path) => found.has(path)) ?? null;
}

/** The bytes of `rename from `, which start the header line of a rename that says where it came from. */
const LEAD = 12;

const LINE_FEED = 0x0a;

/**
 * What feeds `parser` from git's patch of a file moved into a folder of its own
 * name, or out of it. Both paths are read literally and a literal pathspec matches
 * every path below it, so the patch holds a section for each other file the commit
 * changed there, and none of them may be read as the rename's. Only the section whose
 * header says `rename from` is kept; the bytes of the others never reach the parser,
 * so they count toward neither its bound nor its memory: of each line only the first
 * `LEAD` bytes are held, until `diff ` or `rename from ` is told from the rest. The
 * kept section starts with a `diff ` line of the feed's own. No path is read: the
 * request has one rename, which no other section is.
 */
export function renameSectionFeed(parser: FileDiffParser): (chunk: Uint8Array) => void {
  let lead: Buffer | null = Buffer.alloc(0);
  let kept = false;
  return (chunk) => {
    for (let at = 0; at < chunk.length;) {
      const end = chunk.indexOf(LINE_FEED, at) + 1 || chunk.length;
      let piece = chunk.subarray(at, end);
      const ends = piece.at(-1) === LINE_FEED;
      at = end;
      if (lead !== null) {
        const take = piece.subarray(0, LEAD - lead.length);
        lead = Buffer.concat([lead, take]);
        piece = piece.subarray(take.length);
        if (lead.length === LEAD || ends) {
          const start = lead.toString('latin1');
          const renamed = start.startsWith('rename from ');
          kept = renamed || (kept && !start.startsWith('diff '));
          if (renamed) {
            pushFileDiff(parser, Buffer.from('diff \n'));
          }
          pushKept(parser, kept, lead);
          lead = null;
        }
      }
      pushKept(parser, kept, piece);
      lead = ends ? Buffer.alloc(0) : lead;
    }
  };
}

/** Feed `bytes` to `parser` when `kept`. */
function pushKept(parser: FileDiffParser, kept: boolean, bytes: Uint8Array): void {
  if (kept && bytes.length > 0) {
    pushFileDiff(parser, bytes);
  }
}

/** The diff `git diff` prints of the request's paths between the two sides of `place`. */
async function readPatch(
  executable: string,
  place: DiffPlace,
  base: string,
  revision: string | null,
  query: FileDiffQuery,
): Promise<Result<FileDiff>> {
  const literal = literalPathspecsOn(process.env['GIT_LITERAL_PATHSPECS']);
  const paths = query.oldPath === null ? [query.path] : [query.oldPath, query.path];
  if (literal) {
    const folder = await folderAmongSides(executable, place.top, [base, revision], paths);
    if (folder !== null) {
      return refused(
        `\`${folder}\` is a folder on one side of the diff, and GIT_LITERAL_PATHSPECS leaves no way to read the file apart from it.`,
      );
    }
  }
  const parser = createFileDiffParser();
  // A pair one of whose paths lies below the other is a rename into or out of a folder.
  const feed =
    outerPaths(paths).length < paths.length
      ? renameSectionFeed(parser)
      : (chunk: Uint8Array): void => {
          pushFileDiff(parser, chunk);
        };
  const outcome = await runGit({
    executable,
    args: fileDiffArgs(place.top, base, revision, fileDiffPathspecs(paths, literal)),
    onOutput: feed,
  });
  if (!outcome.ok) {
    return outcome;
  }
  const diff = finishFileDiff(parser, query);
  if (diff === null) {
    return refused(`Git printed no change of \`${query.path}\` there.`);
  }
  return { ok: true, value: diff };
}

/** The diff `query` asks for, read with the git at `executable`. */
export async function readGitFileDiff(
  executable: string,
  query: FileDiffQuery,
): Promise<Result<FileDiff>> {
  const target = detailsTargetOf(query.target);
  if (target === null) {
    return refused(NOT_A_TARGET);
  }
  const hash = target.kind === 'commit' ? target.hash : null;
  const place = await readPlace(executable, query.repositoryPath, hash);
  if (!place.ok) {
    return place;
  }
  if (hash === null && query.untracked) {
    return readUntracked(place.value.top, query);
  }
  const pair = diffPairOf(target, query.untracked, place.value.revisions);
  if (pair === null) {
    return refused(`${String(hash)} has no third parent, so it holds no untracked file.`);
  }
  return readPatch(executable, place.value, pair.base, pair.revision, query);
}
