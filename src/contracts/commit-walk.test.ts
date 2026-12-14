import { describe, expect, it } from 'vitest';

import { COMMIT_ORDERS, commitWalk, DEFAULT_COMMIT_WALK, orderOption, walkFields } from './index';
import type { BranchSelection, CommitWalk } from './index';

const EVERY: BranchSelection = { branches: null, showRemoteBranches: true };

/** A selection holding a value of the wrong type, as a record read from the disk can. */
const wrong = (field: string, value: unknown): BranchSelection => ({ ...EVERY, [field]: value });

describe('the defaults of a walk', () => {
  it('are commit date order and nothing else', () => {
    expect(DEFAULT_COMMIT_WALK).toEqual({
      commitOrder: 'date',
      onlyFollowFirstParent: false,
      includeCommitsMentionedByReflogs: false,
      useMailmap: false,
    });
    expect(COMMIT_ORDERS).toEqual(['date', 'author-date', 'topo']);
  });
});

describe('the walk of a selection', () => {
  it('is the defaults when there is no selection or no field', () => {
    expect(commitWalk(undefined)).toEqual(DEFAULT_COMMIT_WALK);
    expect(commitWalk(EVERY)).toEqual(DEFAULT_COMMIT_WALK);
  });

  it.each(['date', 'author-date', 'topo'] as const)('reads the order %s', (order) => {
    expect(commitWalk({ ...EVERY, commitOrder: order }).commitOrder).toBe(order);
  });

  it.each(['onlyFollowFirstParent', 'includeCommitsMentionedByReflogs', 'useMailmap'] as const)(
    'reads %s as true only when it is exactly true',
    (name) => {
      expect(commitWalk({ ...EVERY, [name]: true })[name]).toBe(true);
      expect(commitWalk({ ...EVERY, [name]: false })[name]).toBe(false);
      for (const value of ['true', 1, 'random', null]) {
        expect(commitWalk(wrong(name, value))[name]).toBe(false);
      }
    },
  );

  it('reads a wrong order as commit date order', () => {
    for (const value of ['random', 1, 'topological', null]) {
      expect(commitWalk(wrong('commitOrder', value)).commitOrder).toBe('date');
    }
  });

  it('reads each field on its own', () => {
    const all: BranchSelection = {
      ...EVERY,
      commitOrder: 'topo',
      onlyFollowFirstParent: true,
      includeCommitsMentionedByReflogs: true,
      useMailmap: true,
    };
    expect(commitWalk(all)).toEqual({
      commitOrder: 'topo',
      onlyFollowFirstParent: true,
      includeCommitsMentionedByReflogs: true,
      useMailmap: true,
    });
  });
});

describe('the fields a walk writes into a selection', () => {
  it('are none for the defaults', () => {
    expect(walkFields(DEFAULT_COMMIT_WALK)).toEqual({});
    expect(Object.keys(walkFields(DEFAULT_COMMIT_WALK))).toEqual([]);
  });

  it('are the one that changed, and that alone', () => {
    const changes: readonly (readonly [Partial<CommitWalk>, Partial<BranchSelection>])[] = [
      [{ commitOrder: 'author-date' }, { commitOrder: 'author-date' }],
      [{ commitOrder: 'topo' }, { commitOrder: 'topo' }],
      [{ onlyFollowFirstParent: true }, { onlyFollowFirstParent: true }],
      [{ includeCommitsMentionedByReflogs: true }, { includeCommitsMentionedByReflogs: true }],
      [{ useMailmap: true }, { useMailmap: true }],
    ];
    for (const [change, written] of changes) {
      const fields = walkFields({ ...DEFAULT_COMMIT_WALK, ...change });
      expect(fields).toEqual(written);
      expect(Object.keys(fields)).toEqual(Object.keys(written));
    }
  });

  it('are all four when all four changed', () => {
    expect(
      walkFields({
        commitOrder: 'topo',
        onlyFollowFirstParent: true,
        includeCommitsMentionedByReflogs: true,
        useMailmap: true,
      }),
    ).toEqual({
      commitOrder: 'topo',
      onlyFollowFirstParent: true,
      includeCommitsMentionedByReflogs: true,
      useMailmap: true,
    });
  });
});

describe('the option of git log for an order', () => {
  it('is the one that reads in it', () => {
    expect(orderOption('date')).toBe('--date-order');
    expect(orderOption('author-date')).toBe('--author-date-order');
    expect(orderOption('topo')).toBe('--topo-order');
  });
});
