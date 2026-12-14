import { randomUUID } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import { isRefName } from '../core/page/index';
import type { ArchiveQuery, ArchiveWritten } from '../ports/index';

import { archiveArgs } from './git-commands';
import { runGit } from './git-process';

/**
 * An archive of a reference's tree, written to a file (E05-M01-S02): one git
 * process, and the file's rename.
 *
 * Every field of the query is checked before anything of it reaches a command
 * line. The format is asked for as written whatever the output's name says, and the
 * reference is the one thing git is given to archive, so a reference that is not
 * resolved is git's own failure, with git's own message.
 *
 * **Git does not write to the output.** Measured by this slice's critic on git
 * 2.56.0.windows.4, `git archive --output` creates or truncates the file before it
 * resolves the reference, so a run that failed left a file of no bytes, and over a
 * file that was there it took the file's content away. So git writes to a new
 * file beside the output, in the same folder, and the file is renamed over the
 * output only once git has succeeded. On any failure, a cancel included, the new
 * file is removed, and the output path is left exactly as it was.
 */

/** The prefixes of a full reference name an archive is written of. */
const REFERENCE_PREFIXES = ['refs/heads/', 'refs/remotes/', 'refs/tags/'];

/** The formats an archive is written in. */
const FORMATS: readonly string[] = ['tar', 'zip'];

/** A refusal of this application's own. */
function refused(message: string): Result<never> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** The refusal of `query`, or `null` when every field is one an archive is written from. */
function refusalOf(query: ArchiveQuery): Result<never> | null {
  if (!FORMATS.includes(query.format)) {
    return refused('An archive is written as a tar or a zip.');
  }
  if (
    !REFERENCE_PREFIXES.some((prefix) => query.reference.startsWith(prefix)) ||
    !isRefName(query.reference)
  ) {
    return refused(
      'An archive is written of a branch or a tag by its full name, under refs/heads/, refs/remotes/ or refs/tags/.',
    );
  }
  if (!isAbsolute(query.output)) {
    return refused('An archive is written to an absolute path.');
  }
  return null;
}

/** The archive of `query.reference`, written to `query.output` with the git at `executable`. */
export async function writeGitArchive(
  executable: string,
  query: ArchiveQuery,
): Promise<Result<ArchiveWritten>> {
  const refusal = refusalOf(query);
  if (refusal !== null) {
    return refusal;
  }
  const beside = join(dirname(query.output), `.${basename(query.output)}.${randomUUID()}.part`);
  try {
    const outcome = await runGit({
      executable,
      args: archiveArgs(query.repositoryPath, query.format, beside, query.reference),
    });
    if (!outcome.ok) {
      return outcome;
    }
    await rename(beside, query.output);
    return { ok: true, value: { output: query.output } };
  } catch (cause) {
    const said = cause instanceof Error ? cause.message : String(cause);
    return refused(`The archive could not be put at its path: ${said}`);
  } finally {
    await rm(beside, { force: true });
  }
}
