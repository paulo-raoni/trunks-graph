import { describe, expect, it } from 'vitest';

import { entryAt } from '../../contracts/column-read';
import { RowFlag } from '../../contracts/index';
import type { CommitColumns, LayoutRows } from '../../contracts/index';

import { createLayoutState, layoutPage } from './lane-layout';
import { columnsOf, layoutChecker, pagingViolations } from './layout-invariants.test';

/**
 * A first-parent view's layout (E01-M02-S05): the `listed` bytes, one per parent
 * entry, decide which later parents are drawn. Every history is written by hand
 * as `columnsOf` takes it, with the bytes beside it.
 */

/**
 * A copy of `columns` in which every parent entry whose byte is 0 is replaced by
 * that row's own index, the parent count unchanged: the unchanged `layoutChecker`
 * treats a parent at or above its row as neither drawable, nor a link, nor
 * unloaded, and still requires `RowFlag.Merge` of a commit with two entries, so
 * run over this view it checks a first-parent layout.
 */
export function firstParentView(columns: CommitColumns, listed: Uint8Array): CommitColumns {
  const parentIndices = Uint32Array.from(columns.parentIndices);
  for (let row = 0; row < columns.count; row += 1) {
    const end = entryAt(columns.parentOffsets, row + 1);
    for (let slot = entryAt(columns.parentOffsets, row); slot < end; slot += 1) {
      if (entryAt(listed, slot) === 0) {
        parentIndices[slot] = row;
      }
    }
  }
  return { ...columns, parentIndices };
}

/** One row's segments as `[from, to]`, in the order they were emitted. */
function segmentsOf(rows: LayoutRows, row: number): number[][] {
  const segments: number[][] = [];
  const end = entryAt(rows.segmentOffsets, row + 1);
  for (let at = entryAt(rows.segmentOffsets, row); at < end; at += 1) {
    segments.push([entryAt(rows.segmentFromLane, at), entryAt(rows.segmentToLane, at)]);
  }
  return segments;
}

const flagsOf = (rows: LayoutRows, row: number): number => entryAt(rows.flags, row);

describe('firstParentView', () => {
  it('replaces each entry whose byte is 0 by its own row, and nothing else', () => {
    const columns = columnsOf([[1, 2], [3], [3], []], 4);
    const view = firstParentView(columns, Uint8Array.of(1, 0, 1, 1));
    expect([...view.parentIndices]).toEqual([1, 0, 3, 3]);
    expect([...view.parentOffsets]).toEqual([...columns.parentOffsets]);
    expect([...columns.parentIndices]).toEqual([1, 2, 3, 3]);
  });
});

describe('a merge under the listed bytes', () => {
  it('draws a line to a later parent that is listed and loaded, which then has a line above it', () => {
    const rows = layoutPage(
      createLayoutState(),
      columnsOf([[1, 2], [3], [3], []], 4),
      0,
      Uint8Array.of(1, 1, 1, 1),
    );
    expect(segmentsOf(rows, 0)).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(flagsOf(rows, 2) & RowFlag.ClipAboveVertex).toBe(0);
    expect(flagsOf(rows, 0) & RowFlag.Merge).toBe(RowFlag.Merge);
  });

  it('draws no line to a later parent that is not listed, and the parent takes a free lane', () => {
    const rows = layoutPage(
      createLayoutState(),
      columnsOf([[1, 2], [3], [3], []], 4),
      0,
      Uint8Array.of(1, 0, 1, 1),
    );
    expect(segmentsOf(rows, 0)).toEqual([[0, 0]]);
    expect(entryAt(rows.laneIndex, 2)).toBe(1);
    expect(flagsOf(rows, 2) & RowFlag.ClipAboveVertex).toBe(RowFlag.ClipAboveVertex);
    expect(flagsOf(rows, 0) & RowFlag.Merge).toBe(RowFlag.Merge);
  });
});

describe('a merge whose later parent is not loaded', () => {
  it('leaves no lane open when the later parent is not listed and not loaded', () => {
    const state = createLayoutState();
    const rows = layoutPage(state, columnsOf([[1, 9], [2], []], 3), 0, Uint8Array.of(1, 0, 1));
    expect(
      [0, 1, 2]
        .flatMap((row) => segmentsOf(rows, row))
        .every(([from, to]) => from === 0 && to === 0),
    ).toBe(true);
    expect(rows.maxLane).toBe(0);
    expect(state.lanes.limit).toBe(0);
  });

  it('keeps a lane open when the later parent is listed and not loaded', () => {
    const state = createLayoutState();
    const rows = layoutPage(state, columnsOf([[1, 9], [], []], 2), 0, Uint8Array.of(1, 1));
    expect(segmentsOf(rows, 0)).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(state.lanes.limit).toBe(2);
    expect(rows.maxLane).toBe(1);
  });

  it('is laid out as before when no bytes are given', () => {
    const columns = columnsOf([[1, 2], [3], [3], []], 4);
    const without = layoutPage(createLayoutState(), columns, 0);
    const ones = layoutPage(createLayoutState(), columns, 0, Uint8Array.of(1, 1, 1, 1));
    expect(pagingViolations(without, [ones])).toEqual([]);
    const stateWithout = createLayoutState();
    layoutPage(stateWithout, columns, 0);
    expect(stateWithout.counters.parentEdges).toBe(4);
  });
});

/**
 * Eight rows: a merge whose later parent is listed, one whose later parent is
 * not listed (and loaded, which no real view has but the layout must survive), a
 * run, and a merge whose later parent is neither listed nor loaded.
 */
const HISTORY = [[1, 4], [2, 5], [3], [4], [6], [6], [7, 99], []];
const LISTED = Uint8Array.of(1, 1, 1, 0, 1, 1, 1, 1, 1, 0);

/** The history of the first `count` rows laid out, `done` of them already, one page. */
function laidOut(count: number, done: number, state = createLayoutState()): LayoutRows {
  return layoutPage(state, columnsOf(HISTORY, count), done, LISTED);
}

/** Pages of `sizes` rows laid out one after another, and what the checker found in each. */
function pagesOf(...sizes: number[]): { pages: LayoutRows[]; found: string[] } {
  const state = createLayoutState();
  const check = layoutChecker();
  const found: string[] = [];
  let done = 0;
  const pages = sizes.map((size) => {
    const rows = laidOut(done + size, done, state);
    done += size;
    found.push(...check(firstParentView(columnsOf(HISTORY, done), LISTED), rows));
    return rows;
  });
  return { pages, found };
}

describe('a first-parent layout laid out in pages', () => {
  it('gives the rows of one page, and the checker finds nothing, in two and in three parts', () => {
    const whole = pagesOf(8);
    expect(whole.found).toEqual([]);
    for (const sizes of [
      [3, 5],
      [5, 3],
      [2, 3, 3],
      [1, 1, 1, 1, 1, 1, 1, 1],
    ]) {
      const parts = pagesOf(...sizes);
      expect(parts.found).toEqual([]);
      expect(pagingViolations(laidOut(8, 0), parts.pages)).toEqual([]);
    }
  });

  it('draws the listed later parent and not the unlisted ones', () => {
    const rows = laidOut(8, 0);
    expect(segmentsOf(rows, 0)).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(segmentsOf(rows, 1)).toContainEqual([0, 0]);
    expect(rows.maxLane).toBe(1);
    expect(layoutPage(createLayoutState(), columnsOf(HISTORY, 8), 0).maxLane).toBe(2);
  });
});
