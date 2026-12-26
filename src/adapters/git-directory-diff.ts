import { detailsTargetOf, FailureKind } from '../contracts/index';
import type { DetailsTarget, DirectoryDiffOpened, Result } from '../contracts/index';
import { diffPairOf, diffPlaceOf, diffToolOf } from '../core/parse/index';
import type { DiffPlace } from '../core/parse/index';
import type { DirectoryDiffQuery } from '../ports/index';

import {
  diffPlaceArgs,
  diffToolArgs,
  directoryDiffArgs,
  directoryDiffCheckArgs,
} from './git-commands';
import { runGit, startGit } from './git-process';
import { placePrinted } from './git-stable-path';

/**
 * A commit's changes opened in the diff tool configured for git (E04-M02-S11): up to
 * four git processes that are read, and one that is started and left.
 *
 * `git rev-parse` for the top level and the commit's parents (`diffPlaceArgs`, the
 * pair being `diffPairOf`'s, as a commit's file is read); `git config` for the tool
 * (`diffToolArgs`, which `diffToolOf` reads); `git diff --quiet` for whether the pair
 * differs at all (`directoryDiffCheckArgs`); and `git difftool --dir-diff`
 * (`directoryDiffArgs`), which is **started and not waited for** (`startGit` of
 * `./git-process.ts`) because it stays as long as the person keeps the tool open.
 * Nothing is started when the target is not a commit, when no tool is configured or
 * when the pair holds no change.
 *
 * **Nothing of the page reaches a command line.** The target is checked again with
 * `detailsTargetOf`, and the arguments are the top level git printed, two object names
 * of git's own output, and the name of the tool read from git's configuration as the
 * one argument `--tool=<name>`. Git runs the tool's command through its own shell,
 * which is the user's configuration and the reason for this feature; this module runs
 * no shell.
 *
 * **Answered at the start.** The reply is `{ tool }` once git has started, so a tool
 * git cannot run (`difftool.<name>.cmd` not set, which git reported at once and with
 * status 1) has been answered already, and so has a tool that fails later: neither is
 * reported (the slice document has what a person sees).
 */

/** What a request is told when its target is not a commit by its full object name. */
const NOT_A_COMMIT = 'The external diff tool opens the changes of a commit only.';

/** What a request is told when git names no tool. */
const NO_TOOL =
  "No diff tool is configured for git: set `diff.guitool` or `diff.tool` to open a commit's changes in one.";

/** What a request is told when the commit changes nothing against its first parent. */
const NO_CHANGE =
  'This commit changes no file against its first parent, so there is nothing to open in the diff tool.';

/** A refusal of this application's own. */
function refused(message: string): Result<never> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** Run git to completion and answer what it printed on standard output, as `encoding` reads it. */
async function printedBy(
  executable: string,
  args: string[],
  encoding: 'utf8' | 'latin1' = 'utf8',
): Promise<Result<string>> {
  const chunks: Uint8Array[] = [];
  const outcome = await runGit({
    executable,
    args,
    onOutput: (chunk) => {
      chunks.push(chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  return { ok: true, value: Buffer.concat(chunks).toString(encoding) };
}

/** The top level and the commit's parents, from one `git rev-parse`. */
async function readPlace(
  executable: string,
  repositoryPath: string,
  hash: string,
): Promise<Result<DiffPlace>> {
  const printed = await printedBy(executable, diffPlaceArgs(repositoryPath, hash), 'latin1');
  if (!printed.ok) {
    return printed;
  }
  const place = placePrinted(repositoryPath, Buffer.from(printed.value, 'latin1'));
  if (!place.ok) {
    return place;
  }
  const { top, names } = place.value;
  return { ok: true, value: { ...diffPlaceOf(['.', ...names].join('\n')), top } };
}

/** The tool git would run for `--gui`, or `null`; `git config` ends with status 1 when no key is set. */
async function readTool(executable: string, top: string): Promise<Result<string | null>> {
  const printed = await printedBy(executable, diffToolArgs(top));
  if (printed.ok) {
    return { ok: true, value: diffToolOf(printed.value) };
  }
  return printed.kind === FailureKind.GitFailed && printed.exitCode === 1
    ? { ok: true, value: null }
    : printed;
}

/** Whether `base` and `revision` differ: `git diff --quiet` ends with status 1 when they do. */
async function readsChange(
  executable: string,
  top: string,
  base: string,
  revision: string,
): Promise<Result<boolean>> {
  const quiet = await runGit({ executable, args: directoryDiffCheckArgs(top, base, revision) });
  if (quiet.ok) {
    return { ok: true, value: false };
  }
  return quiet.kind === FailureKind.GitFailed && quiet.exitCode === 1
    ? { ok: true, value: true }
    : quiet;
}

/** Everything that is asked once git has named the top level and the commit's parents. */
async function openIn(
  executable: string,
  place: DiffPlace,
  target: Extract<DetailsTarget, { readonly kind: 'commit' }>,
): Promise<Result<DirectoryDiffOpened>> {
  const tool = await readTool(executable, place.top);
  if (!tool.ok || tool.value === null) {
    return tool.ok ? refused(NO_TOOL) : tool;
  }
  const base = diffPairOf(target, false, place.revisions)?.base;
  if (base === undefined) {
    return refused(NOT_A_COMMIT);
  }
  const changed = await readsChange(executable, place.top, base, target.hash);
  if (!changed.ok || !changed.value) {
    return changed.ok ? refused(NO_CHANGE) : changed;
  }
  const args = directoryDiffArgs(place.top, tool.value, base, target.hash);
  const started = await startGit(executable, args);
  return started.ok ? { ok: true, value: { tool: tool.value } } : started;
}

/** Open the commit `query` names in the diff tool, with the git at `executable`. */
export async function readGitDirectoryDiff(
  executable: string,
  query: DirectoryDiffQuery,
): Promise<Result<DirectoryDiffOpened>> {
  const target = detailsTargetOf(query.target);
  if (target?.kind !== 'commit') {
    return refused(NOT_A_COMMIT);
  }
  const place = await readPlace(executable, query.repositoryPath, target.hash);
  return place.ok ? openIn(executable, place.value, target) : place;
}
