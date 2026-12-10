import { describe, expect, it } from 'vitest';

import { ancestorsOfHead, headAncestorMarks, isMutedRow } from './muted-rows';
import { RowFlag, UNKNOWN_INDEX } from './index';
import type { GraphPage } from './index';

const UNLOADED = UNKNOWN_INDEX;

/** The commits of a page written by hand: the parent list of each, as commit indices or `UNLOADED`. */
function commitsOf(parents: readonly (readonly number[])[]): GraphPage['commits'] {
  const offsets = [0];
  for (const list of parents) {
    offsets.push((offsets.at(-1) ?? 0) + list.length);
  }
  return {
    count: parents.length,
    hashes: new Uint8Array(parents.length * 20),
    parentOffsets: Uint32Array.from(offsets),
    parentIndices: Uint32Array.from(parents.flat()),
    authorId: new Uint32Array(parents.length),
    committerId: new Uint32Array(parents.length),
    authorTime: new Float64Array(parents.length),
    commitTime: new Float64Array(parents.length),
    authorTzMinutes: new Int16Array(parents.length),
    commitTzMinutes: new Int16Array(parents.length),
    subjectOffsets: new Uint32Array(parents.length + 1),
    subjects: '',
    people: { names: [], emails: [] },
  };
}

/** The marks of the commits `head` reaches, as a plain list. */
function marksOf(parents: readonly (readonly number[])[], head: number): number[] {
  return Array.from(headAncestorMarks(commitsOf(parents), head));
}

/**
 * A page of these commits, `flags` being the layout flags of every layout row, the
 * uncommitted row's first when `hasChanges`, and HEAD on commit `head`.
 */
function pageOf(
  parents: readonly (readonly number[])[],
  flags: readonly number[],
  hasChanges: boolean,
  head: number,
): GraphPage {
  const rows = parents.length + (hasChanges ? 1 : 0);
  return {
    commits: commitsOf(parents),
    refs: {
      count: 0,
      kind: new Uint8Array(0),
      commitIndex: new Uint32Array(0),
      nameOffsets: new Uint32Array(1),
      names: '',
      flags: new Uint8Array(0),
    },
    workingTree: {
      hasChanges,
      changedFileCount: hasChanges ? 1 : 0,
      untrackedFileCount: 0,
      headCommitIndex: head,
      headRefName: null,
      isDetached: false,
    },
    layout: {
      rowCount: rows,
      laneIndex: new Uint16Array(rows),
      colourIndex: new Uint8Array(rows),
      flags: Uint8Array.from(flags),
      maxLane: 0,
      segmentOffsets: new Uint32Array(rows + 1),
      segmentFromLane: new Uint16Array(0),
      segmentToLane: new Uint16Array(0),
      segmentColour: new Uint8Array(0),
    },
    hasMore: false,
  };
}

describe('headAncestorMarks', () => {
  it('marks HEAD and every commit below it on a straight line', () => {
    expect(marksOf([[1], [2], []], 0)).toEqual([1, 1, 1]);
  });

  it('leaves the rows above HEAD at 0', () => {
    expect(marksOf([[1], [2], []], 1)).toEqual([0, 1, 1]);
    expect(marksOf([[1], [2], []], 2)).toEqual([0, 0, 1]);
  });

  it('follows a merge`s second parent', () => {
    // 0 is a merge of 1 and 2; 1 and 2 both sit on 3. Commit 2 is reached by the second parent alone.
    expect(marksOf([[1, 2], [3], [3], []], 0)).toEqual([1, 1, 1, 1]);
  });

  it('leaves a commit HEAD does not reach at 0, and what only it reaches', () => {
    // 1 is a sibling of HEAD on 2; 3 sits under 1 alone.
    expect(marksOf([[2], [3], [], []], 0)).toEqual([1, 0, 1, 0]);
    // 2 is not reached, and its parent 3 is reached by nobody HEAD reaches.
    expect(marksOf([[1], [], [3], []], 0)).toEqual([1, 1, 0, 0]);
  });

  it('does not follow a parent entry above its child', () => {
    // Commit 1, HEAD, lists commit 0 as a parent: 0 is above it, and is not reached.
    expect(marksOf([[], [0], []], 1)).toEqual([0, 1, 0]);
  });

  it('reads a parent entry that is not loaded as reaching nothing, and the answer is right', () => {
    expect(marksOf([[UNLOADED, 1], [UNLOADED], []], 0)).toEqual([1, 1, 0]);
  });

  it('reads no parent entry beyond HEAD`s own and its marked descendants`', () => {
    // Commit 0 has no parents; the next commit`s parent entry is not 0`s.
    expect(marksOf([[], [2], []], 0)).toEqual([1, 0, 0]);
  });

  it('answers one entry per commit, HEAD on the last one included', () => {
    expect(marksOf([[1], []], 1)).toEqual([0, 1]);
  });

  it('refuses a commit outside the page', () => {
    const commits = commitsOf([[1], []]);
    expect(() => headAncestorMarks(commits, -1)).toThrow(RangeError);
    expect(() => headAncestorMarks(commits, 2)).toThrow(/commit 2 is not one of a page of 2/);
    expect(() => headAncestorMarks(commits, 0.5)).toThrow(RangeError);
    expect(() => headAncestorMarks(commitsOf([]), 0)).toThrow(RangeError);
  });
});

describe('ancestorsOfHead', () => {
  const page = pageOf([[2], [2], []], [0, 0, 0], false, 1);

  it('marks what HEAD reaches when the option is on and the page can prove it', () => {
    expect(Array.from(ancestorsOfHead(page, true, false) ?? [])).toEqual([0, 1, 1]);
  });

  it('answers null when the option is off', () => {
    expect(ancestorsOfHead(page, false, false)).toBeNull();
  });

  it('answers null when HEAD is not on the page', () => {
    expect(ancestorsOfHead(pageOf([[1], []], [0, 0], false, UNLOADED), true, false)).toBeNull();
  });

  it('answers null under first parent, where a path through an unlisted parent is invisible', () => {
    expect(ancestorsOfHead(page, true, true)).toBeNull();
  });
});

describe('isMutedRow', () => {
  const MERGE = RowFlag.Merge;
  const ALL_REACHED = Uint8Array.from([1, 1, 1]);

  it('mutes a merge commit while the option is on, and not with it off', () => {
    const page = pageOf([[1, 2], [2], []], [MERGE, 0, 0], false, 0);
    expect(isMutedRow(page, 0, true, null)).toBe(true);
    expect(isMutedRow(page, 0, false, null)).toBe(false);
    expect(isMutedRow(page, 1, true, null)).toBe(false);
  });

  it('mutes a commit HEAD does not reach, and no other, by the marks', () => {
    const page = pageOf([[2], [2], []], [0, 0, 0], false, 0);
    const marks = Uint8Array.from([1, 0, 1]);
    expect(isMutedRow(page, 0, true, marks)).toBe(false);
    expect(isMutedRow(page, 1, true, marks)).toBe(true);
    expect(isMutedRow(page, 2, true, marks)).toBe(false);
  });

  it('mutes nothing by that rule without marks', () => {
    const page = pageOf([[2], [2], []], [0, 0, 0], false, 0);
    expect(isMutedRow(page, 1, true, null)).toBe(false);
  });

  it('mutes by either rule alone, and by both', () => {
    const page = pageOf([[1], [], []], [MERGE, 0, 0], false, 1);
    const marks = Uint8Array.from([0, 1, 0]);
    expect(isMutedRow(page, 0, true, marks)).toBe(true);
    expect(isMutedRow(page, 0, false, marks)).toBe(true);
    expect(isMutedRow(page, 0, true, ALL_REACHED)).toBe(true);
    expect(isMutedRow(page, 0, false, ALL_REACHED)).toBe(false);
    expect(isMutedRow(page, 2, false, marks)).toBe(true);
  });
});

describe('isMutedRow, with stashes and the uncommitted row', () => {
  const MERGE = RowFlag.Merge;
  const STASH = RowFlag.Stash;

  it('never mutes a stash, by either rule', () => {
    const page = pageOf([[2], [2], []], [STASH, 0, 0], false, 1);
    const marks = Uint8Array.from([0, 1, 1]);
    expect(isMutedRow(page, 0, true, marks)).toBe(false);
    expect(isMutedRow(page, 0, true, null)).toBe(false);
    const merged = pageOf([[2], [2], []], [STASH | MERGE, 0, 0], false, 1);
    expect(isMutedRow(merged, 0, true, marks)).toBe(false);
    expect(isMutedRow(merged, 0, true, null)).toBe(false);
  });

  it('never mutes the uncommitted row, and reads the commit one row further in', () => {
    // Layout row 0 is the uncommitted row (given a merge bit here only to prove it is not read).
    const page = pageOf([[1], []], [MERGE, MERGE, 0], true, 1);
    const marks = Uint8Array.from([0, 1]);
    expect(isMutedRow(page, 0, true, marks)).toBe(false);
    expect(isMutedRow(page, 0, false, Uint8Array.from([0, 0]))).toBe(false);
    expect(isMutedRow(page, 1, false, marks)).toBe(true);
    expect(isMutedRow(page, 1, true, null)).toBe(true);
    expect(isMutedRow(page, 2, false, marks)).toBe(false);
  });

  it('reads the commit at the same index as the row when there is no uncommitted row', () => {
    const page = pageOf([[1], []], [0, 0], false, 1);
    const marks = Uint8Array.from([0, 1]);
    expect(isMutedRow(page, 0, false, marks)).toBe(true);
    expect(isMutedRow(page, 1, false, marks)).toBe(false);
  });
});
