import { RefFlag, RefKind, snapshotOf, UNKNOWN_INDEX } from '../../../src/contracts/index';
import type { CommitColumns, Refs, Snapshot } from '../../../src/contracts/index';
import { createLayoutState } from '../../../src/core/layout/index';
import { addPage, createRowBlock, layoutReading } from '../../../src/core/page/index';
import type { RepositoryPage } from '../../../src/ports/index';

/**
 * The snapshots of the browser build's cases (E08-M01-S03), written by
 * `snapshotOf` from a page made here and laid out by the application's engine.
 */

/** Where a commit's parent is outside the window. */
export const OUTSIDE = -1;

export interface Commit {
  readonly subject: string;
  readonly author: string;
  /** The rows of its parents, or {@link OUTSIDE}. */
  readonly parents: readonly number[];
}

export type Ref = readonly [name: string, kind: number, row: number, flags?: number];

export const COMMITS: readonly Commit[] = [
  { subject: 'merge the side line', author: 'Ada', parents: [1, 2] },
  { subject: 'correct the café notes', author: 'Grace', parents: [3] },
  { subject: 'begin a side line', author: 'Ada', parents: [3] },
  { subject: 'add the second file', author: 'Grace', parents: [4] },
  { subject: 'start over an older history', author: 'Ada', parents: [OUTSIDE] },
  { subject: 'a root of its own', author: 'Grace', parents: [] },
];

export const REFS: readonly Ref[] = [
  ['main', RefKind.LocalHead, 0, RefFlag.CheckedOut],
  ['origin/main', RefKind.RemoteBranch, 1],
  ['origin/HEAD', RefKind.RemoteSymbolicHead, 1],
  ['side', RefKind.LocalHead, 2],
  ['v1', RefKind.Tag, 3, RefFlag.AnnotatedTag],
];

/** The full object name of the commit at `row`. */
export function hashAt(row: number): string {
  return String(row + 1).repeat(40);
}

/** Its author date, one hour apart, newest first. */
const TIME = 1_700_000_000;

function offsetsOf(runs: readonly { readonly length: number }[]): Uint32Array {
  let end = 0;
  return Uint32Array.from([0, ...runs.map(({ length }) => (end += length))]);
}

function indexOf(row: number): number {
  return row === OUTSIDE ? UNKNOWN_INDEX : row;
}

function columnsOf(commits: readonly Commit[]): CommitColumns {
  const ids = Uint32Array.from(commits, (_, row) => row);
  const subjects = commits.map(({ subject }) => subject);
  const times = Float64Array.from(commits, (_, row) => TIME - row * 3600);
  return {
    count: commits.length,
    hashes: Uint8Array.from({ length: commits.length * 20 }, (_, at) =>
      Number.parseInt(hashAt(Math.floor(at / 20)).slice(0, 2), 16),
    ),
    parentOffsets: offsetsOf(commits.map(({ parents }) => parents)),
    parentIndices: Uint32Array.from(
      commits.flatMap(({ parents }) => parents),
      indexOf,
    ),
    authorId: ids,
    committerId: ids.slice(),
    authorTime: times,
    commitTime: times.slice(),
    authorTzMinutes: new Int16Array(commits.length).fill(-180),
    commitTzMinutes: new Int16Array(commits.length).fill(-180),
    subjectOffsets: offsetsOf(subjects),
    subjects: subjects.join(''),
    people: {
      names: commits.map(({ author }) => author),
      emails: commits.map(() => ''),
    },
  };
}

function refsOf(refs: readonly Ref[]): Refs {
  const names = refs.map(([name]) => name);
  return {
    count: refs.length,
    kind: Uint8Array.from(refs, ([, kind]) => kind),
    commitIndex: Uint32Array.from(refs, ([, , row]) => indexOf(row)),
    nameOffsets: offsetsOf(names),
    names: names.join(''),
    flags: Uint8Array.from(refs, ([, , , flags = 0]) => flags),
  };
}

/** The snapshot of `commits`, as the application would have read them, older commits existing. */
export function snapshotWith(
  commits: readonly Commit[],
  refs: readonly Ref[],
  name: string,
): Snapshot {
  const read: RepositoryPage = {
    commits: columnsOf(commits),
    refs: refsOf(refs),
    workingTree: {
      hasChanges: false,
      changedFileCount: 0,
      untrackedFileCount: 0,
      headCommitIndex: 0,
      headRefName: 'main',
      isDetached: false,
    },
    hasMore: true,
  };
  const block = createRowBlock();
  const page = addPage(block, layoutReading(createLayoutState(), block, read), read);
  return snapshotOf(page, {
    generator: 'test',
    name,
    commitUrl: 'https://example.invalid/commit/{hash}',
  });
}
