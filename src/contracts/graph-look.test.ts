import { describe, expect, it } from 'vitest';

import { labelPlace, RefKind, rightmostLane } from './index';
import type { LabelAlignment, LayoutRows } from './index';

/** One hand-built row: its vertex's lane and its segments, each `[from lane, to lane]`. */
type Row = readonly [number, ...(readonly (readonly [number, number])[])];

/** Layout rows of `rows`, with the three columns `rightmostLane` reads. */
function layoutOf(rows: readonly Row[]): LayoutRows {
  const offsets = [0];
  const from: number[] = [];
  const to: number[] = [];
  for (const [, ...segments] of rows) {
    for (const [fromLane, toLane] of segments) {
      from.push(fromLane);
      to.push(toLane);
    }
    offsets.push(from.length);
  }
  return {
    rowCount: rows.length,
    laneIndex: Uint16Array.from(rows.map(([lane]) => lane)),
    colourIndex: new Uint8Array(rows.length),
    flags: new Uint8Array(rows.length),
    maxLane: 9,
    segmentOffsets: Uint32Array.from(offsets),
    segmentFromLane: Uint16Array.from(from),
    segmentToLane: Uint16Array.from(to),
    segmentColour: new Uint8Array(from.length),
  };
}

const KINDS = [
  ['a stash', RefKind.Stash],
  ['a local branch', RefKind.LocalHead],
  ['a remote HEAD', RefKind.RemoteSymbolicHead],
  ['a remote branch', RefKind.RemoteBranch],
  ['a tag', RefKind.Tag],
] as const;

describe('labelPlace', () => {
  it.each(KINDS)('puts %s before the subject under normal', (_name, kind) => {
    expect(labelPlace(kind, 'normal')).toBe('description');
  });

  it.each(KINDS)(
    'puts %s with the branches or at the right when branches are on the left',
    (_name, kind) => {
      expect(labelPlace(kind, 'branches-left-tags-right')).toBe(
        kind === RefKind.Tag ? 'right' : 'description',
      );
    },
  );

  it.each(KINDS)(
    'puts %s in the graph or at the right when branches are aligned',
    (_name, kind) => {
      const alignment: LabelAlignment = 'branches-graph-tags-right';
      expect(labelPlace(kind, alignment)).toBe(kind === RefKind.Tag ? 'right' : 'graph');
    },
  );
});

describe('rightmostLane', () => {
  it('is the vertex lane when no line is further right, whatever the neighbours hold', () => {
    const rows = layoutOf([
      [0, [0, 0]],
      [3, [0, 0], [3, 3]],
      [0, [0, 0]],
    ]);
    expect(rightmostLane(rows, 0)).toBe(0);
    expect(rightmostLane(rows, 1)).toBe(3);
    expect(rightmostLane(rows, 2)).toBe(0);
  });

  it('counts a line that passes the row further right', () => {
    expect(rightmostLane(layoutOf([[1, [1, 1], [4, 4]]]), 0)).toBe(4);
  });

  it('counts a line leaving to the right', () => {
    expect(rightmostLane(layoutOf([[0, [0, 0], [0, 2]]]), 0)).toBe(2);
  });

  it('counts a line arriving from the right', () => {
    expect(rightmostLane(layoutOf([[0, [0, 0], [5, 0]]]), 0)).toBe(5);
  });

  it('counts the far lane of a line of the row above that ends where one of this row begins', () => {
    const rows = layoutOf([
      [0, [0, 0], [6, 2]],
      [1, [2, 2], [1, 1]],
    ]);
    expect(rightmostLane(rows, 1)).toBe(6);
  });

  it('counts the far lane of a line of the row below that begins where one of this row ends', () => {
    const rows = layoutOf([
      [1, [2, 2], [1, 1]],
      [0, [2, 7], [0, 0]],
    ]);
    expect(rightmostLane(rows, 0)).toBe(7);
  });

  it('does not count a line of the row below that does not meet one of this row', () => {
    const rows = layoutOf([
      [0, [0, 0]],
      [0, [6, 9], [0, 0]],
    ]);
    expect(rightmostLane(rows, 0)).toBe(0);
  });

  it('does not count a line of the row above that does not meet one of this row', () => {
    const rows = layoutOf([
      [0, [0, 0]],
      [2, [4, 8]],
      [0, [0, 0]],
    ]);
    expect(rightmostLane(rows, 2)).toBe(0);
  });
});

describe('rightmostLane, at the edges of a row', () => {
  it('does not read the first segment of the row below this row as one of its own', () => {
    const rows = layoutOf([
      [0, [0, 0]],
      [0, [5, 5]],
    ]);
    expect(rightmostLane(rows, 0)).toBe(0);
  });

  it('does not read the first segment of the row after the row below as one of the row below', () => {
    const rows = layoutOf([
      [0, [0, 0]],
      [0, [0, 0]],
      [0, [0, 9]],
    ]);
    expect(rightmostLane(rows, 0)).toBe(0);
  });

  it('does not read the first segment of the row below as one of the row above', () => {
    const rows = layoutOf([
      [0, [8, 3]],
      [0, [0, 0]],
      [0, [3, 3]],
    ]);
    expect(rightmostLane(rows, 1)).toBe(0);
  });

  it('answers for the first and the last row, and refuses a row outside the layout', () => {
    const rows = layoutOf([
      [0, [3, 0]],
      [2, [2, 2]],
    ]);
    expect(rightmostLane(rows, 0)).toBe(3);
    expect(rightmostLane(rows, 1)).toBe(2);
    expect(() => rightmostLane(rows, 2)).toThrow(RangeError);
    expect(() => rightmostLane(rows, -1)).toThrow(RangeError);
  });
});
