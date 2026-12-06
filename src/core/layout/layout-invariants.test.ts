import { describe, expect, it } from 'vitest';

import { entryAt } from '../../contracts/column-read';
import {
  HASH_BYTE_LENGTH,
  RowFlag,
  UNCOMMITTED_COLOUR,
  UNKNOWN_INDEX,
} from '../../contracts/index';
import type { CommitColumns, LayoutRows } from '../../contracts/index';

import { colourOfLane, createLayoutState, layoutPage, openUncommittedLine } from './lane-layout';

/**
 * What a drawing of the commit graph must never break, checked over any layout
 * (E01-M02-S10): {@link layoutViolations} reads the rows `layoutPage` made and
 * the commits they were made from, and answers what is wrong, as one line per
 * finding beginning with the rule's name, or nothing when nothing is.
 *
 * - `vertex`: a row's lane is within `maxLane`, `maxLane` is the largest lane
 *   any array holds, and a segment that changes lane has the vertex at one end;
 * - `lines`: following the segments row by row draws exactly the parent links of
 *   the loaded commits, each line coloured `colourOfLane` of the lane it runs in
 *   (`UNCOMMITTED_COLOUR` for the uncommitted line), and a line to a parent not
 *   loaded runs to the last row;
 * - `collision`: in a row, no lane but the vertex's holds more than one segment;
 * - `edges`: the flags are the ones `lane-layout.ts`'s header and `RowFlag`
 *   state, HEAD's row under the uncommitted line included;
 * - `paging`: ({@link pagingViolations}) pages give the rows one page does.
 *
 * It is a `*.test.ts` file because that is the only place the configuration
 * lets it live outside the mutation run, so it holds its own planted-defect
 * tests, one per rule; importing it registers them in the importer too.
 */

/** The row a lane's line began at, free, or the uncommitted row's line. */
const FREE = -1;
const UNCOMMITTED = -2;
/** No uncommitted line is open. */
export const NO_HEAD = -1;

/** The columns of a history, `parents[row]` naming rows; one at or past `count` is not loaded. */
export function columnsOf(parents: readonly (readonly number[])[], count: number): CommitColumns {
  const parentOffsets = new Uint32Array(count + 1);
  const flat: number[] = [];
  for (const [row, list] of parents.slice(0, count).entries()) {
    flat.push(...list.map((parent) => (parent >= count ? UNKNOWN_INDEX : parent)));
    parentOffsets[row + 1] = flat.length;
  }
  return {
    count,
    hashes: new Uint8Array(count * HASH_BYTE_LENGTH),
    parentOffsets,
    parentIndices: Uint32Array.from(flat),
    authorId: new Uint32Array(count),
    committerId: new Uint32Array(count),
    authorTime: new Float64Array(count),
    commitTime: new Float64Array(count),
    authorTzMinutes: new Int16Array(count),
    commitTzMinutes: new Int16Array(count),
    subjectOffsets: new Uint32Array(count + 1),
    subjects: '',
    people: { names: [], emails: [] },
  };
}

/** The row each lane's line began at, and what the row being followed has seen and will change. */
type Walk = {
  open: number[];
  seen: number[];
  used: number[];
  ended: number[];
  found: string[];
  frees: number[];
  starts: number[];
  done: number;
  row: number;
  vertex: number;
  straight: boolean;
};

/** Room for a link as one number: its child's row times this, plus its parent's. */
const STRIDE = 2 ** 20;

function say(w: Walk, rule: string, text: string): void {
  w.found.push(`${rule}: row ${String(w.row)}: ${text}`);
}

const lineIn = (w: Walk, lane: number): number => w.open[lane] ?? FREE;

/** A lane is touched once by the segments of a row, unless it is the vertex's. */
function touch(w: Walk, lane: number): void {
  if (lane !== w.vertex && w.used[lane] === w.row + 1)
    say(w, 'collision', `lane ${String(lane)} has two segments`);
  w.used[lane] = w.row + 1;
}

/** A line passing through lane `lane`, or the vertex's own straight segment: the colour it should have. */
function passing(w: Walk, lane: number): number {
  w.seen[lane] = w.row + 1;
  w.straight = w.straight || lane === w.vertex;
  if (lane !== w.vertex && lineIn(w, lane) === FREE)
    say(w, 'lines', `lane ${String(lane)} has a segment and no line`);
  return lane !== w.vertex && lineIn(w, lane) === UNCOMMITTED
    ? UNCOMMITTED_COLOUR
    : colourOfLane(lane);
}

/** A line arriving from `lane` into the vertex: the colour it should have. */
function arriving(w: Walk, lane: number): number {
  w.seen[lane] = w.row + 1;
  w.frees.push(lane);
  if (lineIn(w, lane) < 0)
    say(w, 'lines', `a line arrives from lane ${String(lane)}, which holds none`);
  else w.ended.push(lineIn(w, lane) * STRIDE + w.row);
  return colourOfLane(lane);
}

/** One segment of the row: the colour it should have, whatever kind it is. */
function follow(w: Walk, from: number, to: number): number {
  touch(w, from);
  if (to !== from) touch(w, to);
  if (from === to) return passing(w, from);
  if (to === w.vertex) return arriving(w, from);
  if (from !== w.vertex)
    say(w, 'vertex', `segment ${String(from)} to ${String(to)} has no end on the vertex`);
  w.starts.push(to);
  return colourOfLane(to);
}

/** What the vertex's lane holds when the row begins: a commit's line, which arrives, or the uncommitted one. */
function arrived(w: Walk, head: number): void {
  const line = lineIn(w, w.vertex);
  if (line === FREE) return;
  w.seen[w.vertex] = w.row + 1;
  w.frees.push(w.vertex);
  if (line >= 0) w.ended.push(line * STRIDE + w.row);
  if (line >= 0 && !w.straight) say(w, 'lines', 'a line arrives and the vertex has no segment');
  if (line === UNCOMMITTED && w.row !== head)
    say(w, 'edges', 'the vertex sits on the uncommitted line');
}

/** The flags of the row, the documented ones, from what arrived and what the commit says. */
function flagRules(w: Walk, rows: LayoutRows, at: number, parents: number, head: number): void {
  const clip =
    (lineIn(w, w.vertex) >= 0 ? 0 : RowFlag.ClipAboveVertex) |
    (parents === 0 ? RowFlag.ClipBelowVertex : 0);
  const wanted =
    clip | (parents > 1 ? RowFlag.Merge : 0) | (w.row === head ? RowFlag.UncommittedAbove : 0);
  if (entryAt(rows.flags, at) !== wanted)
    say(w, 'edges', `flags ${String(entryAt(rows.flags, at))} are not ${String(wanted)}`);
  if (entryAt(rows.colourIndex, at) !== colourOfLane(w.vertex))
    say(w, 'lines', 'the vertex is not coloured by its lane');
  if (w.vertex > rows.maxLane) say(w, 'vertex', `lane ${String(w.vertex)} is past maxLane`);
}

/** The straight segment and departures against the lines the commit draws, then the lines left open. */
function lineRules(w: Walk, drawable: number): void {
  if (w.straight !== (drawable > 0 || lineIn(w, w.vertex) >= 0))
    say(w, 'lines', 'the straight segment and the line to draw disagree');
  if (w.starts.length !== Math.max(0, drawable - 1))
    say(w, 'lines', `${String(w.starts.length)} departures, ${String(drawable)} parents`);
  for (let lane = 0; lane < w.open.length; lane += 1) {
    if (lineIn(w, lane) !== FREE && w.seen[lane] !== w.row + 1)
      say(w, 'lines', `the line of lane ${String(lane)} has no segment`);
  }
  for (const lane of w.frees) w.open[lane] = FREE;
  if (drawable > 0) w.open[w.vertex] = w.row;
  for (const lane of w.starts) w.open[lane] = w.row;
}

/** The largest lane any array of `rows` holds. */
function widest(rows: LayoutRows): number {
  const most = (lanes: Uint16Array): number => lanes.reduce((a, b) => Math.max(a, b), 0);
  return Math.max(most(rows.laneIndex), most(rows.segmentFromLane), most(rows.segmentToLane));
}

/** The links the columns ask for, against the lines that were followed and those left open. */
function linkRules(columns: CommitColumns, w: Walk): string[] {
  const links: number[] = [];
  const unloaded: number[] = [];
  for (let row = 0; row < columns.count; row += 1) {
    for (
      let at = entryAt(columns.parentOffsets, row);
      at < entryAt(columns.parentOffsets, row + 1);
      at += 1
    ) {
      const parent = entryAt(columns.parentIndices, at);
      if (parent === UNKNOWN_INDEX) unloaded.push(row);
      else if (parent > row) links.push(row * STRIDE + parent);
    }
  }
  const name = (link: number): string =>
    `${String(Math.floor(link / STRIDE))}>${String(link % STRIDE)}`;
  const [drawn, wanted] = [new Set(w.ended), new Set(links)];
  const missing = links
    .filter((link) => !drawn.has(link))
    .map((link) => `lines: link ${name(link)} is not drawn`);
  const extra = w.ended
    .filter((link) => !wanted.has(link))
    .map((link) => `lines: line ${name(link)} is no link`);
  const open = Array.from(w.open)
    .filter((origin) => origin >= 0)
    .sort((a, b) => a - b);
  const left =
    open.join() === unloaded.join() ? [] : [`edges: lines left open from rows ${open.join()}`];
  return [...missing, ...extra, ...left];
}

/** The rows of one page, followed segment by segment from where the last page ended. */
function followPage(w: Walk, rows: LayoutRows, columns: CommitColumns, head: number): void {
  if (widest(rows) !== rows.maxLane)
    w.found.push(`vertex: the page at row ${String(w.done)} has a wrong maxLane`);
  for (let at = 0; at < rows.rowCount; at += 1) {
    const row = w.done + at;
    const first = entryAt(columns.parentOffsets, row);
    const parents = entryAt(columns.parentOffsets, row + 1) - first;
    const drawable = columns.parentIndices
      .subarray(first, first + parents)
      .filter((one) => one > row).length;
    Object.assign(w, {
      row,
      vertex: entryAt(rows.laneIndex, at),
      straight: false,
      frees: [],
      starts: [],
    });
    for (
      let one = entryAt(rows.segmentOffsets, at);
      one < entryAt(rows.segmentOffsets, at + 1);
      one += 1
    ) {
      const wanted = follow(
        w,
        entryAt(rows.segmentFromLane, one),
        entryAt(rows.segmentToLane, one),
      );
      if (entryAt(rows.segmentColour, one) !== wanted)
        say(w, 'lines', `a segment is not coloured ${String(wanted)}`);
    }
    arrived(w, head);
    flagRules(w, rows, at, parents, head);
    lineRules(w, drawable);
  }
  w.done += rows.rowCount;
}

/**
 * A checker for one view: called with each page as it is laid out, and the
 * commits loaded when it was, it answers what is wrong with all of the rows so
 * far, as one line per finding. `head` is the row of HEAD when the uncommitted
 * line was opened to it.
 */
export function layoutChecker(
  head = NO_HEAD,
): (columns: CommitColumns, rows: LayoutRows) => string[] {
  const w: Walk = {
    open: [head === NO_HEAD ? FREE : UNCOMMITTED],
    seen: [],
    used: [],
    ended: [],
    found: [],
    frees: [],
    starts: [],
    done: 0,
    row: 0,
    vertex: 0,
    straight: false,
  };
  return (columns, rows) => {
    followPage(w, rows, columns, head);
    const count =
      w.done === columns.count
        ? []
        : [`vertex: ${String(w.done)} rows for ${String(columns.count)} commits`];
    return [...count, ...w.found, ...linkRules(columns, w)];
  };
}

/** What is wrong with `pages`, the layout of `columns` in one page or more. */
export function layoutViolations(
  columns: CommitColumns,
  pages: readonly LayoutRows[],
  head = NO_HEAD,
): string[] {
  const check = layoutChecker(head);
  return pages.reduce<string[]>((_, rows) => check(columns, rows), []);
}

/** Pages laid out one after another, as one `LayoutRows`: what a view holds after the last of them. */
export function joinRows(pages: readonly LayoutRows[]): LayoutRows {
  const all = (of: (page: LayoutRows) => ArrayLike<number>): number[] =>
    pages.flatMap((page) => Array.from(of(page)));
  const offsets = [0];
  for (const page of pages)
    offsets.push(
      ...Array.from(page.segmentOffsets, (offset) => offset + (offsets.at(-1) ?? 0)).slice(1),
    );
  return {
    rowCount: pages.reduce((sum, page) => sum + page.rowCount, 0),
    laneIndex: Uint16Array.from(all((page) => page.laneIndex)),
    colourIndex: Uint8Array.from(all((page) => page.colourIndex)),
    flags: Uint8Array.from(all((page) => page.flags)),
    maxLane: pages.reduce((most, page) => Math.max(most, page.maxLane), 0),
    segmentOffsets: Uint32Array.from(offsets),
    segmentFromLane: Uint16Array.from(all((page) => page.segmentFromLane)),
    segmentToLane: Uint16Array.from(all((page) => page.segmentToLane)),
    segmentColour: Uint8Array.from(all((page) => page.segmentColour)),
  };
}

/** Whether laying a history out in `pages` gave the rows one page gives (ADR-0002 decision 4). */
export function pagingViolations(whole: LayoutRows, pages: readonly LayoutRows[]): string[] {
  const joined = joinRows(pages);
  return (Object.keys(whole) as (keyof LayoutRows)[])
    .filter((name) => String(whole[name]) !== String(joined[name]))
    .map((name) => `paging: ${name} differs from one page`);
}

/**
 * A history of seven rows, HEAD at row 2: a merge, a branch rejoining, a root,
 * and in its first four rows two lines left running off the page.
 */
const HISTORY = [[1, 3], [2], [5], [4], [5], [6], []];
const HEAD_ROW = 2;

/** The history laid out in pages of `sizes`, the uncommitted line open to HEAD's row. */
function laidOut(...sizes: number[]): LayoutRows[] {
  const state = createLayoutState();
  openUncommittedLine(state, HEAD_ROW);
  let done = 0;
  return sizes.map((size) => {
    done += size;
    return layoutPage(state, columnsOf(HISTORY, done), done - size);
  });
}

type Lane = 'laneIndex' | 'flags' | 'segmentColour' | 'segmentFromLane' | 'segmentToLane';

function edit(rows: LayoutRows, name: Lane, at: number, value: number): LayoutRows {
  rows[name][at] = value;
  return rows;
}

/** A defect planted in a correct layout (the joined rows of two pages), and the rule that must report it. */
const PLANTED: readonly (readonly [string, (rows: LayoutRows) => LayoutRows])[] = [
  ['vertex', (rows): LayoutRows => ({ ...rows, maxLane: rows.maxLane + 1 })],
  ['vertex', (rows): LayoutRows => edit(rows, 'laneIndex', 3, 9)],
  ['lines', (rows): LayoutRows => edit(rows, 'segmentColour', 4, 99)],
  ['lines', (rows): LayoutRows => edit(rows, 'segmentToLane', 2, 1)],
  ['collision', (rows): LayoutRows => edit(rows, 'segmentFromLane', 5, 0)],
  ['edges', (rows): LayoutRows => edit(rows, 'flags', 3, RowFlag.ClipAboveVertex)],
];

describe('the layout invariants', () => {
  const columns = columnsOf(HISTORY, 7);

  it('find nothing wrong in a correct layout, whole, in pages or in a first page alone', () => {
    const pages = laidOut(4, 3);
    expect(layoutViolations(columns, pages, HEAD_ROW)).toEqual([]);
    expect(layoutViolations(columns, laidOut(7), HEAD_ROW)).toEqual([]);
    expect(layoutViolations(columnsOf(HISTORY, 4), pages.slice(0, 1), HEAD_ROW)).toEqual([]);
    expect(pagingViolations(joinRows(laidOut(7)), pages)).toEqual([]);
  });

  it.each(PLANTED)('report a `%s` defect planted in a correct layout', (rule, plant) => {
    const found = layoutViolations(columns, [plant(joinRows(laidOut(4, 3)))], HEAD_ROW);
    expect(found.some((line) => line.startsWith(`${rule}:`))).toBe(true);
  });

  it('report a paging defect planted in the second of two pages', () => {
    const pages = laidOut(4, 3).map((page, at) =>
      at === 1 ? edit(page, 'flags', 0, RowFlag.Merge) : page,
    );
    expect(pagingViolations(joinRows(laidOut(7)), pages)).toEqual([
      'paging: flags differs from one page',
    ]);
  });
});
