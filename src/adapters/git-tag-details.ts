import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import type { TagDetails } from '../contracts/tag-details';
import { isRefName } from '../core/page/index';
import { createTagDetailsParser, finishTagDetails, pushTagDetails } from '../core/parse/index';
import type { TagDetailsQuery } from '../ports/index';

import { tagDetailsArgs } from './git-commands';
import { runGit } from './git-process';

/**
 * One annotated tag's details (E05-M01-S02): one git process, and nothing else.
 *
 * Like `./git-details.ts`, this holds no rule about what the output means
 * (`docs/ADR-0002-architecture-and-performance.md` decision 1): it checks the name
 * before anything of it reaches a command line, runs `git for-each-ref`
 * (`tagDetailsArgs`), and streams every chunk to the parser of
 * `src/core/parse/tag-details.ts`, which decides which record counts and what a
 * tag that is not an annotated tag of a commit is told.
 */

/** The prefix of a tag's full reference name. */
const TAG_PREFIX = 'refs/tags/';

/** What a request is told when its name is not a tag's full reference name. */
const NOT_A_TAG_NAME =
  'The details asked for name no tag by its full name, refs/tags/ and the tag.';

/** The details of the tag `query` names, read with the git at `executable`. */
export async function readGitTagDetails(
  executable: string,
  query: TagDetailsQuery,
): Promise<Result<TagDetails>> {
  if (!query.name.startsWith(TAG_PREFIX) || !isRefName(query.name)) {
    return { ok: false, kind: FailureKind.BadRequest, message: NOT_A_TAG_NAME };
  }
  const parser = createTagDetailsParser(query.name);
  const outcome = await runGit({
    executable,
    args: tagDetailsArgs(query.repositoryPath, query.name),
    onOutput: (chunk) => {
      pushTagDetails(parser, chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  return finishTagDetails(parser);
}
