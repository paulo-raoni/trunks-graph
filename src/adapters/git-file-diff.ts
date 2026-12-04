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
import type { DiffPair, DiffPlace, FileDiffParser } from '../core/parse/index';
import type { FileDiffQuery } from '../ports/index';

import {
  diffPlaceArgs,
  fileAtRevisionArgs,
  fileDiffArgs,
  fileMoveDiffArgs,
  fileUnstagedArgs,
  objectTypeArgs,
} from './git-commands';
import { runGit } from './git-process';

/**
 * One file's diff (E04-M02-S04): two git processes for a file of a commit, a
 * stash or the uncommitted changes, one for an untracked file of the working
 * tree, none for a refused target; and where `GIT_LITERAL_PATHSPECS` is set, one
 * `git cat-file` more for each path and side of the diff (`holdsFolder`), because
 * then no pathspec can leave a folder's files out of a file's diff. A file moved into
 * a folder of its own name, or out of it, is read by no pathspec at all: `readMove`
 * names its two sides (`fileMoveDiffArgs`), and costs one `git cat-file` more, whatever
 * the setting, to find the old path no folder.
 *
 * **A file at a revision, and against the working file** (E04-M02-S06), are read for a
 * commit alone. The first costs the `git rev-parse` and one `git cat-file blob` of the
 * commit's own bytes, read as an untracked file is. The second costs the
 * `git rev-parse`, one `git cat-file -t` of `:0:<path>` and the `git diff` of the file
 * at the commit against the working tree, and where `GIT_LITERAL_PATHSPECS` is set the
 * `git cat-file` of each side, as above. For the uncommitted changes neither is read,
 * and no git runs after the `git rev-parse`.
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

/** What a request for a file at a revision, or against the working file, is told of any other target. */
const NOT_A_COMMIT =
  'A file at a revision, or its diff with the working file, is read only for a commit.';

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
 * being `null`, when git names no object for it at stage 0 of the index (`:0:<path>`,
 * so that no path is read as a stage) and the disk holds a folder there. A path git cannot find is no folder.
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
    args: objectTypeArgs(top, `${side ?? ':0'}:${path}`),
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

/** The diff the parser has read, or a refusal when git printed no section. */
function answerOf(parser: FileDiffParser, query: FileDiffQuery): Result<FileDiff> {
  const diff = finishFileDiff(parser, query);
  return diff === null
    ? refused(`Git printed no change of \`${query.path}\` there.`)
    : { ok: true, value: diff };
}

/**
 * The diff of a file moved into a folder of its own name, or out of it
 * (E04-M02-FIX-08): the old path at `base` against the new path at `revision`, or in
 * the index, each named as a file, so that no other file below the folder can be
 * paired with either (`fileMoveDiffArgs`). Git prints nothing for two equal files,
 * which is a move that changed no line, so the parser is given a section of its own
 * first. A folder on the old side is refused: against it git would print a folder's
 * diff. The uncommitted changes are read from the index, so a new file whose
 * working-tree copy differs from it is refused too (`fileUnstagedArgs`). A pair git
 * cannot read, because a side is missing or is not a file, ends with git's exit
 * status, which is answered as a refusal.
 */
async function readMove(
  executable: string,
  place: DiffPlace,
  base: string,
  revision: string | null,
  query: FileDiffQuery & { readonly oldPath: string },
  literal: boolean,
): Promise<Result<FileDiff>> {
  if (await holdsFolder(executable, place.top, base, query.oldPath)) {
    return refused(`\`${query.oldPath}\` is a folder on the old side of the diff.`);
  }
  if (revision === null) {
    const unstaged = await runGit({
      executable,
      args: fileUnstagedArgs(place.top, query.path, literal),
    });
    if (!unstaged.ok) {
      return unstaged.kind === FailureKind.GitFailed && unstaged.exitCode === 1
        ? refused(
            `\`${query.path}\` has changes that are not staged, which a move is not read with.`,
          )
        : unstaged;
    }
  }
  const parser = createFileDiffParser();
  pushFileDiff(parser, Buffer.from('diff \n'));
  const outcome = await runGit({
    executable,
    args: fileMoveDiffArgs(place.top, base, revision, query.oldPath, query.path),
    onOutput: (chunk) => {
      pushFileDiff(parser, chunk);
    },
  });
  if (!outcome.ok) {
    const said = outcome.kind === FailureKind.GitFailed && outcome.exitCode !== undefined;
    return said
      ? refused(`Git could not read \`${query.oldPath}\` against \`${query.path}\`.`)
      : outcome;
  }
  return answerOf(parser, query);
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
  // A pair one of whose paths lies below the other: a file moved into a folder of its name, or out of it.
  if (query.oldPath !== null && outerPaths(paths).length < paths.length) {
    return readMove(
      executable,
      place,
      base,
      revision,
      { ...query, oldPath: query.oldPath },
      literal,
    );
  }
  if (literal) {
    const folder = await folderAmongSides(executable, place.top, [base, revision], paths);
    if (folder !== null) {
      return refused(
        `\`${folder}\` is a folder on one side of the diff, and GIT_LITERAL_PATHSPECS leaves no way to read the file apart from it.`,
      );
    }
  }
  const parser = createFileDiffParser();
  if (query.compare === 'with-working-file') {
    // Git prints nothing for a working file that is the commit's: a section of its own makes that a diff with no hunk.
    pushFileDiff(parser, Buffer.from('diff \n'));
  }
  const outcome = await runGit({
    executable,
    args: fileDiffArgs(place.top, base, revision, fileDiffPathspecs(paths, literal)),
    onOutput: (chunk) => {
      pushFileDiff(parser, chunk);
    },
  });
  return outcome.ok ? answerOf(parser, query) : outcome;
}

/** The file `query` names as the commit `revision` holds it, every line an added one, as for an untracked file. */
async function readAtRevision(
  executable: string,
  top: string,
  revision: string,
  query: FileDiffQuery,
): Promise<Result<FileDiff>> {
  const parser = createAddedFileParser();
  const outcome = await runGit({
    executable,
    args: fileAtRevisionArgs(top, revision, query.path),
    onOutput: (chunk) => {
      pushFileDiff(parser, chunk);
    },
  });
  if (!outcome.ok) {
    const said = outcome.kind === FailureKind.GitFailed && outcome.exitCode !== undefined;
    return said ? refused(`\`${query.path}\` is not a file at that commit.`) : outcome;
  }
  return { ok: true, value: finishAddedFile(parser, { ...query, oldPath: null }, false) };
}

/**
 * The diff from the file at `revision` to the file in the working tree at the same
 * path. Git compares a commit with the files the index tracks, so a file the index
 * holds no entry for at stage 0 reads as deleted wherever it lies on the disk: it is
 * refused when the disk holds it, and left to git, which shows it deleted, when the
 * disk does not.
 */
async function readAgainstWorkingFile(
  executable: string,
  place: DiffPlace,
  revision: string,
  query: FileDiffQuery,
): Promise<Result<FileDiff>> {
  const indexed = await runGit({
    executable,
    args: objectTypeArgs(place.top, `:0:${query.path}`),
  });
  if (!indexed.ok) {
    if (indexed.kind !== FailureKind.GitFailed || indexed.exitCode === undefined) {
      return indexed;
    }
    const found = await lstat(join(place.top, ...query.path.split('/'))).catch(() => null);
    if (found !== null && (found.isFile() || found.isSymbolicLink())) {
      return refused(
        `The index holds no single entry for \`${query.path}\`: it is untracked, or in a merge conflict, so git cannot compare it with the working file.`,
      );
    }
  }
  return readPatch(executable, place, revision, null, { ...query, oldPath: null });
}

/** What `query.compare` asks of the `pair` read: the changes between its sides, or its revision's file. */
function readPair(
  executable: string,
  place: DiffPlace,
  pair: DiffPair,
  query: FileDiffQuery,
): Promise<Result<FileDiff>> {
  if (query.compare === 'changes') {
    return readPatch(executable, place, pair.base, pair.revision, query);
  }
  if (pair.revision === null) {
    return Promise.resolve(refused(NOT_A_COMMIT));
  }
  return query.compare === 'at-revision'
    ? readAtRevision(executable, place.top, pair.revision, query)
    : readAgainstWorkingFile(executable, place, pair.revision, query);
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
  if (hash === null && query.untracked && query.compare === 'changes') {
    return readUntracked(place.value.top, query);
  }
  const pair = diffPairOf(target, query.untracked, place.value.revisions);
  if (pair === null) {
    return refused(`${String(hash)} has no third parent, so it holds no untracked file.`);
  }
  return readPair(executable, place.value, pair, query);
}
