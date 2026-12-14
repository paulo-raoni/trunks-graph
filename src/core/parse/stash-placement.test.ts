import { describe, expect, it } from 'vitest';

import { HASH_BYTE_LENGTH } from '../../contracts/index';
import type { CommitOrder } from '../../contracts/index';
import type { AppendedCommit } from '../store/index';

import { interleaveStashes, stashPlacement } from './stash-list';
import type { StashList, StashPlacement } from './stash-list';

/** A commit named by `byte`, authored at `authored`, committed at `committed`, made on `parent`. */
function commit(
  byte: number,
  authored: number,
  committed: number,
  parent?: number,
): AppendedCommit {
  return {
    hash: new Uint8Array(HASH_BYTE_LENGTH).fill(byte),
    parentHashes: new Uint8Array(parent === undefined ? 0 : HASH_BYTE_LENGTH).fill(parent ?? 0),
    authorName: '',
    authorEmail: '',
    authorTime: authored,
    authorTzMinutes: 0,
    committerName: '',
    committerEmail: '',
    commitTime: committed,
    commitTzMinutes: 0,
    subject: '',
  };
}

/** A list of stashes in the order given, named `stash@{n}`. */
function listOf(...commits: readonly AppendedCommit[]): StashList {
  return { entries: commits.map((one, at) => ({ name: `stash@{${String(at)}}`, commit: one })) };
}

/** The rows `log` becomes under `placement`, as the first byte of each row's name. */
function rowsOf(
  list: StashList,
  placement: StashPlacement,
  log: readonly AppendedCommit[],
): number[] {
  const rows: number[] = [];
  const sink = interleaveStashes(list, placement, (row) => rows.push(row.hash[0] ?? -1));
  for (const one of log) {
    sink(one);
  }
  return rows;
}

/** Newest first by commit time (30, 20, 10); the author times (5, 25, 10) disagree. */
const LOG = [commit(0x03, 5, 30), commit(0x02, 25, 20), commit(0x01, 10, 10)];

describe('the placement of a stash', () => {
  it.each<[boolean, CommitOrder, StashPlacement]>([
    [false, 'date', 'parent'],
    [false, 'author-date', 'parent'],
    [false, 'topo', 'parent'],
    [true, 'date', 'commit-time'],
    [true, 'author-date', 'author-time'],
    [true, 'topo', 'parent'],
  ])('is chosen for every branch %s under %s: %s', (everyBranch, order, placement) => {
    expect(stashPlacement(everyBranch, order)).toBe(placement);
  });
});

describe('interleaveStashes, under each placement', () => {
  const stash = commit(0x51, 15, 25, 0x01);

  it('puts a stash by its commit time under commit-time', () => {
    expect(rowsOf(listOf(stash), 'commit-time', LOG)).toEqual([0x03, 0x51, 0x02, 0x01]);
  });

  it('puts a stash by its author time under author-time, where its commit time would not', () => {
    expect(rowsOf(listOf(stash), 'author-time', LOG)).toEqual([0x51, 0x03, 0x02, 0x01]);
  });

  it('puts a stash directly above its first parent under parent, whatever the times', () => {
    expect(rowsOf(listOf(stash), 'parent', LOG)).toEqual([0x03, 0x02, 0x51, 0x01]);
  });

  it('keeps the list order for two stashes of one author time under author-time', () => {
    const first = commit(0x51, 15, 40, 0x01);
    const second = commit(0x52, 15, 50, 0x01);
    expect(rowsOf(listOf(first, second), 'author-time', LOG)).toEqual([
      0x51, 0x52, 0x03, 0x02, 0x01,
    ]);
    expect(rowsOf(listOf(first, second), 'commit-time', LOG)).toEqual([
      0x52, 0x51, 0x03, 0x02, 0x01,
    ]);
  });

  it('puts the newer author time first under author-time', () => {
    const older = commit(0x51, 12, 50, 0x01);
    const newer = commit(0x52, 14, 40, 0x01);
    expect(rowsOf(listOf(older, newer), 'author-time', LOG)).toEqual([
      0x52, 0x51, 0x03, 0x02, 0x01,
    ]);
  });

  it('puts a stash directly above its parent under parent, with a newer commit between', () => {
    const log = [commit(0x04, 1, 40), commit(0x03, 1, 30, 0x01), commit(0x01, 1, 10)];
    expect(rowsOf(listOf(commit(0x51, 1, 35, 0x01)), 'parent', log)).toEqual([
      0x04, 0x03, 0x51, 0x01,
    ]);
  });
});
