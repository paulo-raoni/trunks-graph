import { beforeAll, describe, expect, it } from 'vitest';

import { HASH_BYTE_LENGTH } from '../contracts/index';
import type { BranchSelection } from '../contracts/index';

import { gitLines, hexAt } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';
import { referenceFixtureAt } from './reference-fixtures.spec-support';

const reader = createGitRepositoryReader();

/**
 * The two names E03-M01's review round 04 sent, on the `colour-config` fixture,
 * which has the branch `side` one commit below `main`, HEAD on `main` and a
 * stash on top of it.
 *
 * Here rather than in `git-selection.spec.ts` because E04-M01-S02, which refuses
 * them, had this file and not that one inside its boundary; the fixture is this
 * file's own, and it was the one with a `side`, a HEAD past it and a stash.
 */
describe('a selection naming a revision expression behind a branch’s name', () => {
  const range = 'refs/heads/side..HEAD';
  const symmetric = 'refs/heads/side...refs/stash';
  let where = '';

  beforeAll(() => {
    where = referenceFixtureAt('colour-config');
  });

  /** The hashes of the page `branches` gives, remote branches shown. */
  async function rowsUnder(branches: readonly string[]): Promise<string[]> {
    const selection: BranchSelection = { branches, showRemoteBranches: true };
    const outcome = await reader.readPage({ repositoryPath: where, pageSize: 100_000, selection });
    if (!outcome.ok) {
      throw new Error(`${outcome.kind}: ${outcome.message}`);
    }
    const page = outcome.value;
    return Array.from({ length: page.commits.count }, (_, row) =>
      hexAt(page.commits.hashes, row, HASH_BYTE_LENGTH),
    );
  }

  /** What git's own log of `revisions` is. */
  function gitLog(revisions: readonly string[]): string[] {
    return gitLines(where, ['log', '--format=%H', ...revisions, '--']);
  }

  it('is a name git, given it, reads HEAD’s and the stash’s commits for', () => {
    const [head = ''] = gitLines(where, ['rev-parse', 'HEAD']);
    const stashed = gitLines(where, ['rev-parse', 'refs/stash', 'refs/stash^2']);
    expect(gitLog([range])).toContain(head);
    for (const commit of stashed) {
      expect(gitLog([symmetric])).toContain(commit);
    }
  });

  it('reads no commit when it is all that is selected, as a branch that is gone reads none', async () => {
    expect(await rowsUnder(['refs/heads/gone'])).toEqual([]);
    expect(await rowsUnder([range])).toEqual([]);
    expect(await rowsUnder([symmetric])).toEqual([]);
  });

  it('is dropped beside a branch, which is read alone, as a branch that is gone is dropped', async () => {
    const head = gitLines(where, ['rev-parse', 'HEAD']);
    const stashed = gitLines(where, ['rev-parse', 'refs/stash', 'refs/stash^2']);
    const side = gitLog(['refs/heads/side']);
    expect(await rowsUnder(['refs/heads/gone', 'refs/heads/side'])).toEqual(side);
    for (const name of [range, symmetric]) {
      const rows = await rowsUnder([name, 'refs/heads/side']);
      expect(rows, name).toEqual(side);
      for (const commit of [...head, ...stashed]) {
        expect(rows, name).not.toContain(commit);
      }
    }
  });
});
