import { describe, expect, it } from 'vitest';

import {
  authorOf,
  commitCount,
  hexHashOf,
  parentsOf,
  readSnapshot,
  refCommitOf,
  refCount,
  refFlagsOf,
  RefFlag,
  RefKind,
  refKindOf,
  refNameOf,
  snapshotOf,
  subjectOf,
  UNKNOWN_INDEX,
} from '../../contracts/index';
import type { CommitColumns, GraphPage, Refs } from '../../contracts/index';
import type { RepositoryPage } from '../../ports/index';
import { createLayoutState } from '../layout/index';

import { addPage, layoutReading } from './graph-page';
import { createRowBlock } from './row-block';

/**
 * A page written as a snapshot, serialised, parsed and read back is the page
 * that was written, as far as a snapshot holds it. The layouts here are the
 * layout engine's.
 */

interface Commit {
  readonly parents: readonly number[];
  readonly author?: string;
  readonly subject?: string;
  readonly times?: readonly [number, number];
  readonly zones?: readonly [number, number];
}

type Ref = readonly [name: string, kind: number, commit: number, flags?: number];

interface Repository {
  readonly commits: readonly Commit[];
  readonly refs?: readonly Ref[];
  /** HEAD's row, or -1 for one that is unborn or outside the page. */
  readonly head?: number;
  readonly branch?: string | null;
  readonly hasMore?: boolean;
}

const OUTSIDE = -1;

function indexOf(row: number): number {
  return row === OUTSIDE ? UNKNOWN_INDEX : row;
}

function offsetsOf(runs: readonly { readonly length: number }[]): Uint32Array {
  let end = 0;
  return Uint32Array.from([0, ...runs.map(({ length }) => (end += length))]);
}

/** The columns of `commits`, each author a person of its own even where names repeat. */
function columnsOf(commits: readonly Commit[]): CommitColumns {
  const authors = commits.map(({ author = 'Ada' }) => author);
  const subjects = commits.map(({ subject = 'commit' }) => subject);
  const ids = Uint32Array.from(commits, (_, row) => row);
  return {
    count: commits.length,
    hashes: Uint8Array.from({ length: commits.length * 20 }, (_, at) => (at * 7 + at / 20) % 256),
    parentOffsets: offsetsOf(commits.map(({ parents }) => parents)),
    parentIndices: Uint32Array.from(
      commits.flatMap(({ parents }) => parents),
      indexOf,
    ),
    authorId: ids,
    committerId: ids,
    authorTime: Float64Array.from(commits, ({ times = [50, 50] }) => times[0]),
    commitTime: Float64Array.from(commits, ({ times = [50, 50] }) => times[1]),
    authorTzMinutes: Int16Array.from(commits, ({ zones = [0, 0] }) => zones[0]),
    commitTzMinutes: Int16Array.from(commits, ({ zones = [0, 0] }) => zones[1]),
    subjectOffsets: offsetsOf(subjects),
    subjects: subjects.join(''),
    people: { names: authors, emails: authors.map((_, at) => `${String(at)}@example.invalid`) },
  };
}

function refsOf(refs: readonly Ref[]): Refs {
  const names = refs.map(([name]) => name);
  return {
    count: refs.length,
    kind: Uint8Array.from(refs, ([, kind]) => kind),
    commitIndex: Uint32Array.from(refs, ([, , commit]) => indexOf(commit)),
    nameOffsets: offsetsOf(names),
    names: names.join(''),
    flags: Uint8Array.from(refs, ([, , , flags = 0]) => flags),
  };
}

/** The page the application would draw of `repository`. */
function pageOf(repository: Repository): GraphPage {
  const { commits, refs = [], head = 0, branch = 'main', hasMore = false } = repository;
  const read: RepositoryPage = {
    commits: columnsOf(commits),
    refs: refsOf(refs),
    workingTree: {
      hasChanges: false,
      changedFileCount: 0,
      untrackedFileCount: 0,
      headCommitIndex: indexOf(head),
      headRefName: branch,
      isDetached: branch === null,
    },
    hasMore,
  };
  const block = createRowBlock();
  const rows = layoutReading(createLayoutState(), block, read);
  // Checked before the rows are appended: `addPage` sizes its arrays from the last
  // offset, so a layout whose offsets are wrong would allocate without bound.
  expect(rows.segmentOffsets[rows.rowCount]).toBe(rows.segmentFromLane.length);
  return addPage(block, rows, read);
}

/** What a snapshot keeps of each commit. */
function commitsRead({ commits }: GraphPage): unknown[] {
  return Array.from({ length: commitCount(commits) }, (_, row) => ({
    hash: hexHashOf(commits, row),
    parents: [...parentsOf(commits, row)],
    subject: subjectOf(commits, row),
    author: authorOf(commits, row).name,
    times: [commits.authorTime[row], commits.commitTime[row]],
    zones: [commits.authorTzMinutes[row], commits.commitTzMinutes[row]],
  }));
}

/** What a snapshot keeps of each reference, those it drops left out. */
function refsRead({ refs }: GraphPage): unknown[] {
  return Array.from({ length: refCount(refs) }, (_, ref) => ({
    name: refNameOf(refs, ref),
    kind: refKindOf(refs, ref),
    commit: refCommitOf(refs, ref),
    flags: refFlagsOf(refs, ref),
  })).filter(({ commit, kind }) => commit !== UNKNOWN_INDEX || kind === RefKind.RemoteSymbolicHead);
}

function written(page: GraphPage): string {
  return JSON.stringify(snapshotOf(page, { generator: 'test', name: 'repository' }));
}

const chain = [{ parents: [1] }, { parents: [] }];

const REPOSITORIES: Readonly<Record<string, Repository>> = {
  'merges, several roots and a parent outside the page': {
    commits: [
      { parents: [1, 2] },
      { parents: [3] },
      { parents: [4, OUTSIDE] },
      { parents: [] },
      { parents: [OUTSIDE] },
      { parents: [] },
    ],
    refs: [
      ['main', RefKind.LocalHead, 0, RefFlag.CheckedOut],
      ['v1', RefKind.Tag, 3, RefFlag.AnnotatedTag],
      ['old', RefKind.Tag, OUTSIDE],
      ['origin/main', RefKind.RemoteBranch, 2],
    ],
    hasMore: true,
  },
  'a detached head below the top': {
    commits: [{ parents: [2] }, { parents: [2] }, { parents: [] }],
    refs: [['side', RefKind.LocalHead, 1, RefFlag.DetachedHead]],
    head: 1,
    branch: null,
  },
  'an unborn head beside another history': { commits: chain, head: OUTSIDE, branch: 'orphan' },
  'a detached head outside the page': { commits: chain, head: OUTSIDE, branch: null },
  'two people of one name, and every kind of time zone': {
    commits: [
      { parents: [1], author: 'Sam', times: [200, 260], zones: [-420, -420] },
      { parents: [2], author: 'Sam', times: [150, 150], zones: [-180, 330] },
      { parents: [3], author: 'Kim', times: [-10, 5], zones: [0, -60] },
      { parents: [], author: 'Sam', zones: [60, 0] },
    ],
  },
  "a remote's symbolic HEAD outside the page": {
    commits: chain,
    refs: [
      ['gone', RefKind.RemoteBranch, OUTSIDE],
      ['upstream/HEAD', RefKind.RemoteSymbolicHead, OUTSIDE],
      ['origin/HEAD', RefKind.RemoteSymbolicHead, 1],
    ],
  },
  'subjects and names beyond ASCII, one with a lone surrogate': {
    commits: [
      { parents: [1], subject: 'correção 日本語 🌳', author: 'Zoë' },
      { parents: [2], subject: 'half \ud800 a pair' },
      { parents: [], subject: '' },
    ],
    refs: [['função', RefKind.LocalHead, 0]],
  },
  'an empty repository': { commits: [], head: OUTSIDE },
  'more than 255 lanes': {
    commits: [...Array.from({ length: 300 }, () => ({ parents: [300] })), { parents: [] }],
  },
};

/** A repository's page, its snapshot's text and the page read back from it. */
function roundTripOf(repository: Repository): { page: GraphPage; text: string; back: GraphPage } {
  const page = pageOf(repository);
  const text = written(page);
  const result = readSnapshot(JSON.parse(text));
  if (!result.ok) {
    throw new Error(result.message);
  }
  return { page, text, back: result.value.page };
}

describe.each(Object.entries(REPOSITORIES))('the round trip of %s', (_, repository) => {
  it('draws the same layout', () => {
    const { page, back } = roundTripOf(repository);
    expect(back.layout).toEqual(page.layout);
  });

  it('holds the same commits, references and head', () => {
    const { page, back } = roundTripOf(repository);
    expect(commitsRead(back)).toEqual(commitsRead(page));
    expect(refsRead(back)).toEqual(refsRead(page));
    expect(refCount(back.refs)).toBe(refsRead(page).length);
    expect(back.workingTree).toEqual(page.workingTree);
    expect(back.hasMore).toBe(page.hasMore);
  });

  it('is written again as the same bytes', () => {
    const { page, text, back } = roundTripOf(repository);
    expect(written(back)).toBe(text);
    expect(written(page)).toBe(text);
  });
});

describe('the layouts the round trip is seen on', () => {
  it('include a lane above 255', () => {
    const wide = REPOSITORIES['more than 255 lanes'] ?? { commits: [] };
    expect(pageOf(wide).layout.maxLane).toBe(299);
  });
});
