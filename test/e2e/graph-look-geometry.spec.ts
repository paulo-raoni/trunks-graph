import { expect, test } from '@playwright/test';

import { entryAt } from '../../src/contracts/column-read';
import type { LayoutRows } from '../../src/contracts/index';
import {
  DETAILS_HEIGHT,
  GAP_ABOVE,
  GAP_BELOW,
  GAP_NONE,
  gapLines,
  ROW_HEIGHT,
  segmentLines,
} from '../../src/ui/geometry';

/**
 * The angular style of the graph's lines (E01-M02-S07), with no window: every
 * change of lane is written as straight halves whose control points lie on the
 * chord between the half's two ends, and the ends are the rounded curve's.
 */

/** One hand-built row: its vertex lane, then its segments as `[from lane, to lane]`. */
type Row = readonly [number, ...(readonly (readonly [number, number])[])];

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
    maxLane: 3,
    segmentOffsets: Uint32Array.from(offsets),
    segmentFromLane: Uint16Array.from(from),
    segmentToLane: Uint16Array.from(to),
    segmentColour: new Uint8Array(from.length),
  };
}

/** A change of lane to the right, to the left, a fan-out of two lanes, and a merge in. */
const LAYOUTS: readonly (readonly [string, LayoutRows])[] = [
  [
    'to the right',
    layoutOf([
      [0, [0, 0], [0, 1]],
      [1, [1, 1]],
    ]),
  ],
  [
    'to the left',
    layoutOf([
      [2, [2, 2], [2, 0]],
      [0, [0, 0]],
    ]),
  ],
  [
    'a fan-out of two lanes',
    layoutOf([
      [0, [0, 0], [0, 1], [0, 2]],
      [1, [1, 1], [2, 2]],
    ]),
  ],
  [
    'a lane rejoining',
    layoutOf([
      [1, [1, 1]],
      [0, [0, 0], [1, 0]],
    ]),
  ],
];

const NUMBERS = 14;

/** What `write` leaves in a fresh scratch array, and how many halves it wrote. */
function written(write: (into: number[]) => number): { halves: number; numbers: number[] } {
  const into = new Array<number>(NUMBERS).fill(Number.NaN);
  const halves = write(into);
  return { halves, numbers: into.slice(0, 2 + 6 * halves) };
}

type Point = readonly [number, number];

/** One half: its start, its two control points and its end. */
type Piece = readonly [Point, Point, Point, Point];

/** Every half of `numbers` as a {@link Piece}. */
function pieces(numbers: readonly number[]): Piece[] {
  const point = (at: number): Point => [numbers[at] ?? Number.NaN, numbers[at + 1] ?? Number.NaN];
  const found: Piece[] = [];
  for (let at = 2; at < numbers.length; at += 6) {
    found.push([point(at - 2), point(at), point(at + 2), point(at + 4)]);
  }
  return found;
}

/** The cross product of the chord and the vector from the start to `point`. */
function offChord(
  start: readonly number[],
  end: readonly number[],
  point: readonly number[],
): number {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, x = 0, y = 0] = [...start, ...end, ...point];
  return (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0);
}

/** Compare rounded and angular writes of every segment of `rows`; answer how many curved halves were seen. */
function compared(
  rows: LayoutRows,
  write: (into: number[], row: number, segment: number, angular?: boolean) => number,
  rowsToRead: readonly number[],
): number {
  let bent = 0;
  for (const row of rowsToRead) {
    for (
      let segment = entryAt(rows.segmentOffsets, row);
      segment < entryAt(rows.segmentOffsets, row + 1);
      segment += 1
    ) {
      const plain = written((into) => write(into, row, segment));
      const rounded = written((into) => write(into, row, segment, false));
      const angular = written((into) => write(into, row, segment, true));
      expect(rounded).toEqual(plain);
      expect(angular.halves).toBe(rounded.halves);
      expect(angular.numbers.slice(0, 2)).toEqual(rounded.numbers.slice(0, 2));
      const [straight, curved] = [pieces(angular.numbers), pieces(rounded.numbers)];
      for (const [at, [start, c1, c2, end]] of straight.entries()) {
        const round = curved[at];
        expect(start).toEqual(round?.[0]);
        expect(end).toEqual(round?.[3]);
        expect(Math.abs(offChord(start, end, c1))).toBeLessThan(1e-9);
        expect(Math.abs(offChord(start, end, c2))).toBeLessThan(1e-9);
        if (start[0] !== end[0]) {
          expect(c1).not.toEqual(round?.[1]);
          expect(c2).not.toEqual(round?.[2]);
          bent += 1;
        }
      }
    }
  }
  return bent;
}

for (const [name, rows] of LAYOUTS) {
  test(`angular writes straight halves with the rounded ends for ${name}`, () => {
    const every = Array.from({ length: rows.rowCount }, (_unused, row) => row);
    const bent = compared(
      rows,
      (into, row, segment, angular) =>
        angular === undefined
          ? segmentLines(into, rows, row, segment, row * ROW_HEIGHT)
          : segmentLines(into, rows, row, segment, row * ROW_HEIGHT, GAP_NONE, angular),
      every,
    );
    expect(bent).toBeGreaterThan(0);
  });
}

test('angular writes straight halves beside an open area, in the row and in its gap', () => {
  const rows = layoutOf([
    [0, [0, 0], [0, 1]],
    [1, [1, 1], [0, 0]],
  ]);
  const rowBent = compared(
    rows,
    (into, row, segment, angular) =>
      angular === undefined
        ? segmentLines(
            into,
            rows,
            row,
            segment,
            row * ROW_HEIGHT,
            row === 0 ? GAP_BELOW : GAP_ABOVE,
          )
        : segmentLines(
            into,
            rows,
            row,
            segment,
            row * ROW_HEIGHT,
            row === 0 ? GAP_BELOW : GAP_ABOVE,
            angular,
          ),
    [0, 1],
  );
  const gapBent = compared(
    rows,
    (into, row, segment, angular) =>
      angular === undefined
        ? gapLines(into, rows, row, segment, ROW_HEIGHT)
        : gapLines(into, rows, row, segment, ROW_HEIGHT, DETAILS_HEIGHT, angular),
    [0],
  );
  expect(rowBent + gapBent).toBeGreaterThan(0);
  expect(gapBent).toBeGreaterThan(0);
});

test('the two halves of one angular change of lane are one straight line through the boundary', () => {
  const rows = layoutOf([
    [0, [0, 0], [0, 2]],
    [2, [2, 2]],
  ]);
  const upper = written((into) => segmentLines(into, rows, 0, 1, 0, GAP_NONE, true));
  const lower = written((into) => segmentLines(into, rows, 1, 2, ROW_HEIGHT, GAP_NONE, true));
  const start = pieces(upper.numbers).at(-1)?.[0] ?? [Number.NaN, Number.NaN];
  const end = pieces(upper.numbers).at(-1)?.[3] ?? [Number.NaN, Number.NaN];
  const boundary = pieces(lower.numbers)[0]?.[0] ?? [Number.NaN, Number.NaN];
  const centre = pieces(lower.numbers)[0]?.[3] ?? [Number.NaN, Number.NaN];
  expect(end[1]).toBe(ROW_HEIGHT);
  expect(boundary[1]).toBe(ROW_HEIGHT);
  expect(offChord(start, centre, boundary)).toBeCloseTo(0, 9);
});
