import { entryAt } from './column-read';
import type { NumericColumn } from './column-read';
import type { LabelAlignment } from './graph-options';
import type { LayoutRows } from './layout';
import { RefKind } from './refs';

/**
 * How the graph looks beyond its colours (E01-M02-S07): where a reference label
 * sits, and how far right a row's lines can reach, which is where a label placed
 * in the Graph column may start.
 *
 * Both are decisions that can be wrong, so they live in this ring and not in
 * `src/ui/`, which only draws what they answer.
 */

/** Where one label is put: in the Graph column, before the subject, or at the end of the Description column. */
export type LabelPlace = 'graph' | 'description' | 'right';

/**
 * Where a label of `kind` sits under `alignment`. Under `'normal'` every label is
 * before the subject. Under the other two a tag is at the right of the
 * Description column and every other kind (a stash, a local branch, a remote
 * branch, a remote HEAD) is placed with the branches: before the subject for
 * `'branches-left-tags-right'`, in the Graph column for
 * `'branches-graph-tags-right'`.
 *
 * Only the tag's place and the branch's were observed in the reference extension;
 * that a stash, a remote branch and a remote HEAD go with the branches under the
 * aligned value is the orchestrator's decision (E01-M02-S07).
 */
export function labelPlace(kind: RefKind, alignment: LabelAlignment): LabelPlace {
  if (alignment === 'normal') {
    return 'description';
  }
  if (kind === RefKind.Tag) {
    return 'right';
  }
  return alignment === 'branches-left-tags-right' ? 'description' : 'graph';
}

/**
 * The greatest lane, among the segments of `row` and of its neighbour `other`
 * that meet at an edge, which the neighbour's line reaches: of each neighbour's
 * segment whose lane at the shared edge (`there`) equals the lane one of this
 * row's segments has at it (`here`), the neighbour's lane at its far end (`far`).
 * Zero when none meets.
 */
function reachVia(
  rows: LayoutRows,
  row: number,
  other: number,
  edges: {
    readonly there: NumericColumn;
    readonly here: NumericColumn;
    readonly far: NumericColumn;
  },
): number {
  const first = entryAt(rows.segmentOffsets, row);
  const last = entryAt(rows.segmentOffsets, row + 1);
  const otherLast = entryAt(rows.segmentOffsets, other + 1);
  let reach = 0;
  for (let segment = entryAt(rows.segmentOffsets, other); segment < otherLast; segment += 1) {
    for (let mine = first; mine < last; mine += 1) {
      if (entryAt(edges.there, segment) === entryAt(edges.here, mine)) {
        reach = Math.max(reach, entryAt(edges.far, segment));
      }
    }
  }
  return reach;
}

/** The greatest lane the vertex of `row` and the lanes of its own segments name. */
function ownReach(rows: LayoutRows, row: number): number {
  const last = entryAt(rows.segmentOffsets, row + 1);
  let reach = entryAt(rows.laneIndex, row);
  for (let segment = entryAt(rows.segmentOffsets, row); segment < last; segment += 1) {
    reach = Math.max(reach, entryAt(rows.segmentFromLane, segment));
    reach = Math.max(reach, entryAt(rows.segmentToLane, segment));
  }
  return reach;
}

/**
 * The greatest lane whose ink can reach the band of layout row `row`: where a
 * label placed in the Graph column must start past.
 *
 * It is the greatest of the row's vertex lane, the lanes of its own segments,
 * the far lane of each segment of the row above that ends where one of this row's
 * begins, and the far lane of each segment of the row below that begins where one
 * of this row's ends.
 *
 * **Why that is enough, by construction.** `segmentLines` (`src/ui/geometry.ts`)
 * draws a segment through its centre lane, which is its from or its to lane, and
 * bends at the top edge to the half-way point between that lane and the lane the
 * matching segment of the row above has at its centre: that segment's to lane,
 * which equals this segment's from lane, or its from lane. The bottom edge is the
 * same with the row below. A half-way point is never right of the greater of its
 * two lanes, and beside an open area the bend moves onto the segment's own centre
 * lane, which is already counted, so the ink never passes the counted lanes. It
 * can count more than the ink needs, by up to half the distance between two lanes.
 *
 * @throws RangeError when `row` is not a row of the layout
 */
export function rightmostLane(rows: LayoutRows, row: number): number {
  const own = ownReach(rows, row);
  const above =
    row > 0
      ? reachVia(rows, row, row - 1, {
          there: rows.segmentToLane,
          here: rows.segmentFromLane,
          far: rows.segmentFromLane,
        })
      : 0;
  const below =
    row + 1 < rows.rowCount
      ? reachVia(rows, row, row + 1, {
          there: rows.segmentFromLane,
          here: rows.segmentToLane,
          far: rows.segmentToLane,
        })
      : 0;
  return Math.max(own, above, below);
}
