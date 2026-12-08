import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { entryAt } from '../contracts/column-read';
import { authorOf, hexHashOf, RowFlag, subjectOf, UNKNOWN_INDEX } from '../contracts/index';
import type { BranchSelection, CommitColumns, CommitOrder, LayoutRows } from '../contracts/index';
import { firstParentView } from '../core/layout/first-parent.test';
import { createLayoutState, layoutPage, openUncommittedLine } from '../core/layout/index';
import { layoutChecker, pagingViolations } from '../core/layout/layout-invariants.test';
import { FIRST_PAGE_COMMITS, FURTHER_PAGE_COMMITS, uncommittedLineEnd } from '../core/page/index';
import type { RepositoryPage } from '../ports/index';

import { fixtureAt, gitLines } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * The order, first parent only, reflog commits and `.mailmap` of a selection
 * (E01-M02-S05), read from real repositories through the reader.
 *
 * No committed fixture has a `.mailmap`, a commit only a reflog names, or dates
 * that reorder a small page, so the suite builds the shape it asserts on, every
 * date in git's raw form with its offset, and asks git itself for the order before
 * it asserts on a page. The case that deletes the branch `feature` is last.
 */

const reader = createGitRepositoryReader();

/** Every commit of this suite is made as a fixture's author, unsigned. */
const IDENTITY =
  '-c commit.gpgsign=false -c user.name=Fixture -c user.email=fixture@fixture.invalid'.split(' ');

let scratch = '';
let stash = '';
let dropped = '';
let alias = '';

/** Run git in the scratch repository, the dates in raw form, and answer what it wrote. */
function git(
  args: string[],
  at?: [number, number?],
  environment: Record<string, string> = {},
): string {
  const dates =
    at === undefined
      ? {}
      : {
          GIT_AUTHOR_DATE: `${String(at[0])} +0000`,
          GIT_COMMITTER_DATE: `${String(at[1] ?? at[0])} +0000`,
        };
  return execFileSync('git', ['-C', scratch, ...IDENTITY, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...dates, ...environment },
  }).trim();
}

/** An empty commit of `subject`, authored and committed at the given seconds. */
function commit(subject: string, at: [number, number?], more: string[] = []): void {
  git(['commit', '--quiet', '--allow-empty', '-m', subject, ...more], at);
}

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-s05-'));
  git(['init', '--quiet', '--initial-branch=main']);
  writeFileSync(join(scratch, 'file.txt'), 'one\n');
  git(['add', '--', 'file.txt']);
  commit('old tip', [1704000000]);
  git(['switch', '--quiet', '-c', 'feature']);
  commit('feature one', [1704362400]);
  commit('feature two', [1704448800, 1704794400]);
  git(['switch', '--quiet', 'main']);
  commit('main four', [1704535200]);
  git(['merge', '--quiet', '--no-ff', '--no-edit', '-m', 'merge feature', 'feature'], [1704880800]);
  commit('by an alias', [1704967200], ['--author=ana <ana@old.invalid>']);
  alias = git(['rev-parse', 'HEAD']);
  writeFileSync(join(scratch, '.mailmap'), 'Ana Lima <ana@new.invalid> ana <ana@old.invalid>\n');
  git(['add', '--', '.mailmap']);
  commit('add the mailmap', [1705053600]);
  commit('dropped, only in reflog', [1705140000]);
  dropped = git(['rev-parse', 'HEAD']);
  git(['reset', '--quiet', '--hard', 'HEAD~1']);
  git(['switch', '--quiet', '--detach', 'feature~1']);
  writeFileSync(join(scratch, 'file.txt'), 'two\n');
  const by = { GIT_AUTHOR_NAME: 'ana', GIT_AUTHOR_EMAIL: 'ana@old.invalid' };
  git(['stash', 'push', '--quiet'], [1704621600], by);
  stash = git(['rev-parse', 'stash@{0}']);
  git(['switch', '--quiet', 'main']);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

const EVERY: BranchSelection = { branches: null, showRemoteBranches: true };
const FIRST_PARENT: BranchSelection = { ...EVERY, onlyFollowFirstParent: true };

/** A page of `where` of `pageSize` commits under `selection`, or a thrown failure. */
async function readingOf(
  where: string,
  selection: BranchSelection,
  pageSize = 100,
): Promise<RepositoryPage> {
  const outcome = await reader.readPage({ repositoryPath: where, pageSize, selection });
  if (!outcome.ok) {
    throw new Error(`${outcome.kind}: ${outcome.message}`);
  }
  return outcome.value;
}

const rowsOf = (columns: CommitColumns): number[] =>
  Array.from({ length: columns.count }, (_, at) => at);
const hashesOf = (read: RepositoryPage): string[] =>
  rowsOf(read.commits).map((row) => hexHashOf(read.commits, row));
const subjectsOf = (columns: CommitColumns): string[] =>
  rowsOf(columns).map((row) => subjectOf(columns, row));
const parentsAt = (columns: CommitColumns, row: number): number =>
  entryAt(columns.parentOffsets, row + 1) - entryAt(columns.parentOffsets, row);

/** The five subjects of the shape and the old tip's, which every order assertion is filtered to. */
const SHAPE = ['merge feature', 'feature two', 'main four', 'feature one', 'old tip'];

const AUTHOR = ['merge feature', 'main four', 'feature two', 'feature one', 'old tip'];
const TOPO = ['merge feature', 'feature two', 'feature one', 'main four', 'old tip'];
const ORDERS: [CommitOrder, string, string[], string][] = [
  ['date', '--date-order', SHAPE, 'main four'],
  ['author-date', '--author-date-order', AUTHOR, 'main four'],
  ['topo', '--topo-order', TOPO, 'feature one'],
];

describe('the order of a page', () => {
  it.each(ORDERS)('is %s order, as git lists the shape', async (order, option, expected) => {
    const listed = gitLines(scratch, ['log', option, '--format=%s', '--branches', 'HEAD']);
    expect(listed.filter((subject) => SHAPE.includes(subject))).toEqual(expected);
    const read = await readingOf(scratch, { ...EVERY, commitOrder: order });
    expect(subjectsOf(read.commits).filter((subject) => SHAPE.includes(subject))).toEqual(expected);
    expect('listedParents' in read).toBe(false);
  });

  it.each(ORDERS)(
    'puts the stash above what git puts below it, under %s order',
    async (order, option, _s, below) => {
      const tips = ['log', option, '--format=%H', '--branches', 'HEAD', stash];
      const listed = gitLines(scratch, tips).filter(
        (hash) => hash !== git(['rev-parse', 'stash@{0}^2']),
      );
      const read = await readingOf(scratch, { ...EVERY, commitOrder: order });
      const row = hashesOf(read).indexOf(stash);
      expect(row).toBeGreaterThanOrEqual(0);
      expect(hexHashOf(read.commits, row + 1)).toBe(listed[listed.indexOf(stash) + 1]);
      expect(subjectOf(read.commits, row + 1)).toBe(below);
    },
  );
});

describe('.mailmap', () => {
  it('maps a row, a stash row and the details with useMailmap, and none without', async () => {
    for (const [useMailmap, person] of [
      [true, { name: 'Ana Lima', email: 'ana@new.invalid' }],
      [false, { name: 'ana', email: 'ana@old.invalid' }],
    ] as const) {
      const read = await readingOf(scratch, { ...EVERY, useMailmap });
      for (const hash of [alias, stash]) {
        expect(authorOf(read.commits, hashesOf(read).indexOf(hash))).toEqual(person);
      }
      const query = { repositoryPath: scratch, target: { kind: 'commit', hash: alias } } as const;
      const details = await reader.readDetails({ ...query, useMailmap });
      expect(details.ok && 'author' in details.value ? details.value.author.name : null).toBe(
        person.name,
      );
    }
  });
});

describe('the commits a reflog names', () => {
  it('are read on every branch with the option, and not without it nor under a selection', async () => {
    expect(gitLines(scratch, ['log', '--reflog', '--format=%H'])).toContain(dropped);
    const on = { ...EVERY, includeCommitsMentionedByReflogs: true };
    const named = {
      branches: ['refs/heads/main'],
      showRemoteBranches: true,
      includeCommitsMentionedByReflogs: true,
    };
    expect(hashesOf(await readingOf(scratch, EVERY))).not.toContain(dropped);
    expect(hashesOf(await readingOf(scratch, on))).toContain(dropped);
    expect(hashesOf(await readingOf(scratch, named))).not.toContain(dropped);
  });
});

/** The columns of the first `count` rows of `columns`, a parent below them not loaded. */
function prefixOf(columns: CommitColumns, count: number): CommitColumns {
  const end = entryAt(columns.parentOffsets, count);
  const parentIndices = columns.parentIndices.slice(0, end);
  return {
    ...columns,
    count,
    parentOffsets: columns.parentOffsets.slice(0, count + 1),
    parentIndices: parentIndices.map((parent) => (parent >= count ? UNKNOWN_INDEX : parent)),
  };
}

/** `chaos` read to its end as the application reads it, each reading laid out from where the last ended. */
async function readEveryPage(selection: BranchSelection): Promise<{
  read: RepositoryPage;
  pages: LayoutRows[];
  whole: LayoutRows;
  found: string[];
  aligned: boolean;
}> {
  const where = fixtureAt('chaos');
  const state = createLayoutState();
  const pages: LayoutRows[] = [];
  const found: string[] = [];
  let check = layoutChecker();
  let aligned = true;
  let head = -1;
  for (let size = FIRST_PAGE_COMMITS; ; size += FURTHER_PAGE_COMMITS) {
    const read = await readingOf(where, selection, size);
    const done = pages.reduce((sum, rows) => sum + rows.rowCount, 0);
    if (done === 0) {
      head = uncommittedLineEnd(read);
      check = layoutChecker(head);
      if (head >= 0) openUncommittedLine(state, head);
    }
    const rows = layoutPage(state, read.commits, done, read.listedParents);
    pages.push(rows);
    const listed = read.listedParents;
    found.push(
      ...check(listed === undefined ? read.commits : firstParentView(read.commits, listed), rows),
    );
    aligned &&=
      listed === undefined ||
      listed.length === entryAt(read.commits.parentOffsets, read.commits.count);
    if (!read.hasMore) {
      const fresh = createLayoutState();
      if (head >= 0) openUncommittedLine(fresh, head);
      return { read, pages, whole: layoutPage(fresh, read.commits, 0, listed), found, aligned };
    }
  }
}

describe('the chaos repository under each order and first parent only', () => {
  it.each([['author-date'], ['topo']] as const)(
    'is laid out whole by the checker under %s order',
    async (commitOrder) => {
      const viewed = await readEveryPage({ ...EVERY, commitOrder });
      expect(viewed.found).toEqual([]);
      expect(pagingViolations(viewed.whole, viewed.pages)).toEqual([]);
      expect(viewed.read.listedParents).toBeUndefined();
    },
  );

  it('is laid out whole over the first-parent view, in fewer rows, some later parents drawn', async () => {
    const every = await readingOf(fixtureAt('chaos'), EVERY, 100000);
    const viewed = await readEveryPage(FIRST_PARENT);
    const { commits, listedParents: listed = new Uint8Array() } = viewed.read;
    expect(viewed.found).toEqual([]);
    expect(viewed.aligned).toBe(true);
    expect(pagingViolations(viewed.whole, viewed.pages)).toEqual([]);
    expect(commits.count).toBeLessThan(every.commits.count);
    const later = rowsOf(commits).flatMap((row) =>
      Array.from(
        { length: Math.max(parentsAt(commits, row) - 1, 0) },
        (_, at) => entryAt(commits.parentOffsets, row) + 1 + at,
      ),
    );
    expect(later.filter((slot) => entryAt(listed, slot) === 1).length).toBeGreaterThan(0);
    expect(later.filter((slot) => entryAt(listed, slot) === 0).length).toBeGreaterThan(0);
    const one = layoutPage(createLayoutState(), commits, 0, listed);
    for (const size of [50, 333, 1000]) {
      const state = createLayoutState();
      const parts = [];
      for (let done = 0; done < commits.count; done += size) {
        parts.push(
          layoutPage(state, prefixOf(commits, Math.min(done + size, commits.count)), done, listed),
        );
      }
      expect(pagingViolations(one, parts)).toEqual([]);
    }
  });
});

/** The row of `subject`, and the lane of its vertex, the segments of its row and its flags, laid out under first parent. */
function drawn(
  read: RepositoryPage,
  subject: string,
): {
  rows: LayoutRows;
  row: number;
  leaving: number[];
  state: ReturnType<typeof createLayoutState>;
} {
  const state = createLayoutState();
  const rows = layoutPage(state, read.commits, 0, read.listedParents);
  const row = subjectsOf(read.commits).indexOf(subject);
  const leaving: number[] = [];
  for (
    let at = entryAt(rows.segmentOffsets, row);
    at < entryAt(rows.segmentOffsets, row + 1);
    at += 1
  ) {
    leaving.push(entryAt(rows.segmentToLane, at));
  }
  return { rows, row, leaving, state };
}

describe('first parent only, with the merged branch kept and then deleted (last)', () => {
  it('reads both branch commits and draws the merge to its second parent', async () => {
    const read = await readingOf(scratch, FIRST_PARENT);
    const { rows, row, leaving } = drawn(read, 'merge feature');
    expect(subjectsOf(read.commits)).toEqual(
      expect.arrayContaining(['feature one', 'feature two']),
    );
    expect(parentsAt(read.commits, row)).toBe(2);
    expect(read.listedParents?.length).toBe(
      entryAt(read.commits.parentOffsets, read.commits.count),
    );
    expect(read.listedParents?.[entryAt(read.commits.parentOffsets, row) + 1]).toBe(1);
    expect(leaving.some((to) => to !== entryAt(rows.laneIndex, row))).toBe(true);
    const flags = entryAt(rows.flags, subjectsOf(read.commits).indexOf('feature two'));
    expect(flags & RowFlag.ClipAboveVertex).toBe(0);
  });

  it('reads neither branch commit once it is deleted, and leaves no line to the second parent', async () => {
    // The stash was made on *feature one*, which would keep that commit read as a tip.
    git(['stash', 'drop', '--quiet']);
    git(['branch', '-D', 'feature']);
    const read = await readingOf(scratch, FIRST_PARENT);
    const { rows, row, leaving, state } = drawn(read, 'merge feature');
    expect(subjectsOf(read.commits)).not.toEqual(expect.arrayContaining(['feature one']));
    expect(subjectsOf(read.commits)).not.toContain('feature two');
    expect(parentsAt(read.commits, row)).toBe(2);
    expect(read.listedParents?.[entryAt(read.commits.parentOffsets, row) + 1]).toBe(0);
    expect(read.listedParents?.length).toBe(
      entryAt(read.commits.parentOffsets, read.commits.count),
    );
    expect(leaving.every((to) => to === entryAt(rows.laneIndex, row))).toBe(true);
    expect([rows.maxLane, state.lanes.limit]).toEqual([0, 0]);
    expect(entryAt(rows.flags, row) & RowFlag.Merge).toBe(RowFlag.Merge);
  });
});
