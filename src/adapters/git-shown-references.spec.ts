import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HASH_BYTE_LENGTH, refCount, refKindOf, refNameOf, RefKind } from '../contracts/index';
import type { BranchSelection } from '../contracts/index';
import type { RepositoryPage } from '../ports/index';

import { fixtureAt, gitLines, hexAt } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * Which references a page reads, under the switches of a selection
 * (E01-M02-S04): stashes, tags, and the commits only a tag reaches, read from
 * real repositories through the reader.
 *
 * The `stashes` fixture holds a stash made on a commit no branch reaches. The
 * repository the suite makes for itself holds two commits on `main`, a tag on the
 * first, and one further commit that only a tag reaches, because no committed
 * fixture has one. The `remotes` fixture holds `origin/HEAD`. Hiding that label is
 * the window's, so every read of it here finds it.
 */

const reader = createGitRepositoryReader();

/** Every `git commit` and `git commit-tree` of this suite is made as a fixture's author, unsigned. */
const IDENTITY = [
  '-c',
  'commit.gpgsign=false',
  '-c',
  'user.name=Fixture',
  '-c',
  'user.email=fixture@fixture.invalid',
];

let scratch = '';
let tagOnly = '';

function git(where: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', where, ...IDENTITY, ...args], { encoding: 'utf8' }).trim();
}

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-s04-'));
  git(scratch, ['init', '--quiet', '--initial-branch=main']);
  for (const subject of ['first', 'second']) {
    writeFileSync(join(scratch, 'file.txt'), `${subject}\n`);
    git(scratch, ['add', '--', 'file.txt']);
    git(scratch, ['commit', '--quiet', '-m', subject]);
  }
  git(scratch, ['tag', 'on-main', 'main~1']);
  tagOnly = git(scratch, ['commit-tree', 'main^{tree}', '-p', 'main', '-m', 'only tagged']);
  git(scratch, ['tag', 'orphan-tag', tagOnly]);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

/** One page of `where` read under `selection`, or a thrown failure. */
async function readingOf(where: string, selection?: BranchSelection): Promise<RepositoryPage> {
  const outcome = await reader.readPage({
    repositoryPath: where,
    pageSize: 100,
    ...(selection === undefined ? {} : { selection }),
  });
  if (!outcome.ok) {
    throw new Error(`${outcome.kind}: ${outcome.message}`);
  }
  return outcome.value;
}

/** The object name of every commit of a reading. */
function hashesOf(read: RepositoryPage): string[] {
  return Array.from({ length: read.commits.count }, (_unused, row) =>
    hexAt(read.commits.hashes, row, HASH_BYTE_LENGTH),
  );
}

/** The names of the references of `kind` in a reading. */
function namesOf(read: RepositoryPage, kind: RefKind): string[] {
  const found: string[] = [];
  for (let ref = 0; ref < refCount(read.refs); ref += 1) {
    if (refKindOf(read.refs, ref) === kind) {
      found.push(refNameOf(read.refs, ref));
    }
  }
  return found;
}

const EVERY: BranchSelection = { branches: null, showRemoteBranches: true };

describe('the stashes of a page', () => {
  it('are read, with the commit only a stash reaches, when the selection says nothing of them', async () => {
    const where = fixtureAt('stashes');
    const [stash, gone] = gitLines(where, ['rev-parse', 'stash@{0}', 'stash@{1}^1']);
    for (const selection of [undefined, EVERY, { ...EVERY, showStashes: true }]) {
      const read = await readingOf(where, selection);
      expect(hashesOf(read)).toContain(stash);
      expect(hashesOf(read)).toContain(gone);
      expect(namesOf(read, RefKind.Stash)).toHaveLength(2);
    }
  });

  it('are not read, nor the commit only a stash reaches, when showStashes is false', async () => {
    const where = fixtureAt('stashes');
    const [stash, gone, main] = gitLines(where, ['rev-parse', 'stash@{0}', 'stash@{1}^1', 'main']);
    const read = await readingOf(where, { ...EVERY, showStashes: false });
    expect(hashesOf(read)).not.toContain(stash);
    expect(hashesOf(read)).not.toContain(gone);
    expect(hashesOf(read)).toContain(main);
    expect(namesOf(read, RefKind.Stash)).toEqual([]);
  });

  it('are not read under a selection of branches either when showStashes is false', async () => {
    const where = fixtureAt('stashes');
    const read = await readingOf(where, {
      branches: ['refs/heads/main'],
      showRemoteBranches: true,
      showStashes: false,
    });
    expect(namesOf(read, RefKind.Stash)).toEqual([]);
  });
});

describe('the tags of a page, and the commit only a tag reaches', () => {
  it('are all read when the selection says nothing of them', async () => {
    for (const selection of [undefined, EVERY, { ...EVERY, showTags: true }]) {
      const read = await readingOf(scratch, selection);
      expect(hashesOf(read)).toContain(tagOnly);
      expect(namesOf(read, RefKind.Tag).sort()).toEqual(['on-main', 'orphan-tag']);
    }
  });

  it('leave out the commit only a tag reaches, and keep the tag a branch reaches', async () => {
    const read = await readingOf(scratch, { ...EVERY, showCommitsOnlyReferencedByTags: false });
    const [second, first] = gitLines(scratch, ['rev-parse', 'main', 'main~1']);
    expect(hashesOf(read)).not.toContain(tagOnly);
    expect(hashesOf(read)).toEqual([second, first]);
    expect(namesOf(read, RefKind.Tag)).toContain('on-main');
  });

  it('are not read at all, nor the commit only a tag reaches, when showTags is false', async () => {
    const read = await readingOf(scratch, { ...EVERY, showTags: false });
    expect(hashesOf(read)).not.toContain(tagOnly);
    expect(namesOf(read, RefKind.Tag)).toEqual([]);
  });

  it('are not read when showTags is false, whatever tag-only commits say', async () => {
    const read = await readingOf(scratch, {
      ...EVERY,
      showTags: false,
      showCommitsOnlyReferencedByTags: true,
    });
    expect(hashesOf(read)).not.toContain(tagOnly);
    expect(namesOf(read, RefKind.Tag)).toEqual([]);
  });

  it('are not read under a selection of branches, whatever the switches say', async () => {
    const read = await readingOf(scratch, {
      branches: ['refs/heads/main'],
      showRemoteBranches: true,
    });
    expect(hashesOf(read)).not.toContain(tagOnly);
    expect(namesOf(read, RefKind.Tag).sort()).toEqual(['on-main', 'orphan-tag']);
  });
});

describe("a remote's HEAD", () => {
  it('is read in every case with remote branches shown', async () => {
    const where = fixtureAt('remotes');
    const selections: BranchSelection[] = [
      EVERY,
      { ...EVERY, showTags: false },
      { ...EVERY, showStashes: false, showCommitsOnlyReferencedByTags: false },
    ];
    for (const selection of selections) {
      const read = await readingOf(where, selection);
      expect(namesOf(read, RefKind.RemoteSymbolicHead)).toEqual(['origin/HEAD']);
    }
  });
});
