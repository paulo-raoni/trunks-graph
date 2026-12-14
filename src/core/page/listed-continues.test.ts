import { describe, expect, it } from 'vitest';

import { HASH_BYTE_LENGTH, UNKNOWN_INDEX } from '../../contracts/index';
import type { RepositoryPage } from '../../ports/index';

import { continuesReading } from './graph-page';
import { createRowBlock } from './row-block';

/** A reading of `count` commits in a chain, under the bytes `listed` when it has any. */
function reading(count: number, listed?: readonly number[]): RepositoryPage {
  const parentOffsets = Uint32Array.from({ length: count + 1 }, (_, at) => at);
  const read = {
    commits: {
      count,
      hashes: Uint8Array.from({ length: count * HASH_BYTE_LENGTH }, (_, at) =>
        Math.floor(at / HASH_BYTE_LENGTH),
      ),
      parentOffsets,
      parentIndices: Uint32Array.from({ length: count }, (_, at) =>
        at + 1 < count ? at + 1 : UNKNOWN_INDEX,
      ),
    },
    workingTree: { hasChanges: false, headCommitIndex: UNKNOWN_INDEX },
    hasMore: false,
    ...(listed === undefined ? {} : { listedParents: Uint8Array.from(listed) }),
  };
  return read as unknown as RepositoryPage;
}

/** Whether a reading under `now` continues a block laid out from two commits under `before`. */
function continues(
  before: readonly number[] | undefined,
  now: readonly number[] | undefined,
): boolean {
  const block = createRowBlock();
  block.rowCount = 2;
  const first = reading(2, before);
  const laidOutFrom = first.commits.hashes;
  return continuesReading(
    block,
    laidOutFrom,
    reading(4, now),
    before === undefined ? undefined : Uint8Array.from(before),
  );
}

describe('a further reading under the listed bytes', () => {
  it('continues when both carry none', () => {
    expect(continues(undefined, undefined)).toBe(true);
  });

  it('continues when the entries already laid out read the same', () => {
    expect(continues([1, 1], [1, 1, 1, 0])).toBe(true);
    expect(continues([1, 0], [1, 0, 1, 1])).toBe(true);
  });

  it('is laid out again when a 1 became 0 or a 0 became 1', () => {
    expect(continues([1, 1], [1, 0, 1, 1])).toBe(false);
    expect(continues([1, 0], [1, 1, 1, 1])).toBe(false);
  });

  it('is laid out again when bytes are present on one side only', () => {
    expect(continues(undefined, [1, 1, 1, 1])).toBe(false);
    expect(continues([1, 1], undefined)).toBe(false);
  });
});
