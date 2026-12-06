import { describe, expect, it } from 'vitest';

import { entryAt } from '../contracts/column-read';
import { HASH_BYTE_LENGTH, UNKNOWN_INDEX } from '../contracts/index';
import type { CommitColumns, LayoutRows } from '../contracts/index';
import { createLayoutState, layoutPage, openUncommittedLine } from '../core/layout/index';
import { layoutChecker, pagingViolations } from '../core/layout/layout-invariants.test';
import { FIRST_PAGE_COMMITS, FURTHER_PAGE_COMMITS, uncommittedLineEnd } from '../core/page/index';
import type { RepositoryPage } from '../ports/index';
import { readSpecification } from '../../test/fixtures/generate';

import { fixtureAt, gitLines } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * The `chaos` repository (`test/fixtures/chaos.ts`), read through the real
 * reader as the application reads it, and its graph held to the rules of
 * `src/core/layout/layout-invariants.test.ts` after every page (E01-M02-S10): a
 * first reading of `FIRST_PAGE_COMMITS`, then readings growing by
 * `FURTHER_PAGE_COMMITS`, each whole, each laid out from where the last ended,
 * the uncommitted line opened to HEAD's row on the first, as `layoutReading` of
 * `src/core/page/graph-page.ts` does.
 *
 * The second case reads what the repository is for from git itself, not from
 * the generator: a fixture that quietly lost its octopus merge or its second
 * root would keep every other check green.
 */

const reader = createGitRepositoryReader();

async function readingOf(repositoryPath: string, pageSize: number): Promise<RepositoryPage> {
  const outcome = await reader.readPage({ repositoryPath, pageSize });
  if (!outcome.ok) {
    throw new Error(`${outcome.kind}: ${outcome.message}`);
  }
  return outcome.value;
}

/** A reading begins with the previous one: the same commits, a parent resolved at most. */
function expectContinues(before: CommitColumns, now: CommitColumns): void {
  const width = before.count * HASH_BYTE_LENGTH;
  expect(Buffer.from(now.hashes.subarray(0, width)).equals(before.hashes.subarray(0, width))).toBe(
    true,
  );
  expect([...now.parentOffsets.subarray(0, before.count + 1)]).toEqual([
    ...before.parentOffsets.subarray(0, before.count + 1),
  ]);
  for (let at = 0; at < entryAt(before.parentOffsets, before.count); at += 1) {
    const was = entryAt(before.parentIndices, at);
    expect(was === UNKNOWN_INDEX || was === entryAt(now.parentIndices, at)).toBe(true);
  }
}

/** What reading `chaos` to its end, laying each reading out, left behind. */
interface Viewed {
  rows: number;
  pages: LayoutRows[];
  head: number;
  last: CommitColumns;
}

/** Every reading of `chaos` as the application makes them, the checker run after each page. */
async function readEveryPage(where: string): Promise<Viewed> {
  const state = createLayoutState();
  const pages: LayoutRows[] = [];
  let check = layoutChecker();
  let before: CommitColumns | undefined;
  let head = -1;
  for (let size = FIRST_PAGE_COMMITS; ; size += FURTHER_PAGE_COMMITS) {
    const read = await readingOf(where, size);
    if (before === undefined) {
      head = uncommittedLineEnd(read);
      check = layoutChecker(head);
      if (head >= 0) openUncommittedLine(state, head);
    } else {
      expectContinues(before, read.commits);
    }
    const rows = layoutPage(state, read.commits, before?.count ?? 0);
    pages.push(rows);
    expect(check(read.commits, rows)).toEqual([]);
    before = read.commits;
    if (!read.hasMore) return { rows: read.commits.count, pages, head, last: read.commits };
  }
}

/** The most segments any row of `pages` holds: the lines that cross it, and those that start or end. */
function busiest(pages: LayoutRows[]): number {
  const counts = pages.flatMap((page) =>
    Array.from(
      { length: page.rowCount },
      (_, row) => entryAt(page.segmentOffsets, row + 1) - entryAt(page.segmentOffsets, row),
    ),
  );
  return counts.reduce((most, count) => Math.max(most, count), 0);
}

type Logged = {
  hash: string;
  parents: string[];
  committed: number;
  authored: number;
  subject: string;
};

/** Every commit a page of `chaos` shows, as git logs it: names, both dates, and the subject. */
function commitsOf(where: string): Logged[] {
  return gitLines(where, [
    'log',
    '--branches',
    '--tags',
    '--remotes',
    '--format=%H %P|%ct|%at|%s',
  ]).map((line) => {
    const [names = '', committed = '', authored = '', subject = ''] = line.split('|');
    const [hash = '', ...parents] = names.split(' ');
    return { hash, parents, committed: Number(committed), authored: Number(authored), subject };
  });
}

describe('the chaos repository, read as the application reads it', () => {
  it('lays out every reading, to the end, breaking no rule of the drawing', async () => {
    const { rows, pages, head, last } = await readEveryPage(fixtureAt('chaos'));
    expect(rows).toBe(
      readSpecification().repositories.find((one) => one.name === 'chaos')?.commits,
    );
    expect(head).toBeGreaterThan(0);
    expect(head).toBeLessThan(FIRST_PAGE_COMMITS);
    const state = createLayoutState();
    openUncommittedLine(state, head);
    expect(pagingViolations(layoutPage(state, last, 0), pages)).toEqual([]);
    expect(busiest(pages)).toBeGreaterThanOrEqual(15);
  });
});

describe('the chaos repository, as git reports it', () => {
  const where = fixtureAt('chaos');
  const lines = (...args: string[]): string[] => gitLines(where, args);

  it('holds every shape of history it was made for, as git reports them', () => {
    const commits = commitsOf(where);
    const byHash = new Map(commits.map((commit) => [commit.hash, commit]));
    const pairs = commits
      .filter((one) => one.parents.length === 2)
      .map((one) => one.parents.toSorted().join());
    const copies = commits.map((one) => `${one.subject} ${String(one.authored)}`);
    const parentTime = (one: Logged): number => byHash.get(one.parents[0] ?? '')?.committed ?? 0;
    expect(Math.max(...commits.map((one) => one.parents.length))).toBeGreaterThanOrEqual(8);
    expect(
      lines('rev-list', '--branches', '--tags', '--remotes', '--max-parents=0').length,
    ).toBeGreaterThanOrEqual(3);
    expect(new Set(pairs).size).toBeLessThan(pairs.length);
    expect(copies.some((copy, at) => copies.indexOf(copy) !== at)).toBe(true);
    expect(commits.some((one) => one.subject.startsWith('Squash '))).toBe(true);
    expect(commits.some((one) => one.committed < parentTime(one))).toBe(true);
    expect(Math.max(...commits.map((one) => one.committed - one.authored))).toBeGreaterThan(
      7 * 86_400,
    );
  });

  it('holds every kind of reference and working tree it was made for, as git reports them', () => {
    expect(lines('for-each-ref', 'refs/heads').length).toBeGreaterThanOrEqual(40);
    expect(new Set(lines('for-each-ref', '--format=%(objecttype)', 'refs/tags'))).toEqual(
      new Set(['commit', 'tag']),
    );
    expect(lines('stash', 'list')).toHaveLength(2);
    expect(
      lines('status', '--porcelain')
        .map((line) => line.slice(0, 2))
        .toSorted(),
    ).toEqual([' M', '??']);
    expect(lines('for-each-ref', '--format=%(refname)', 'refs/remotes')).toEqual(
      expect.arrayContaining([
        'refs/remotes/origin/HEAD',
        'refs/remotes/origin/main',
        'refs/remotes/origin/remote-only',
      ]),
    );
    expect(lines('rev-list', '--count', 'origin/main..main')).not.toEqual(['0']);
    expect(lines('branch', '--list', 'remote-only')).toEqual([]);
  });
});
