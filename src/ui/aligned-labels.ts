import { refCommitOf, refCount, rightmostLane, UNKNOWN_INDEX } from '../contracts/index';
import type { GraphOptions, GraphPage, LayoutRows } from '../contracts/index';

import { graphColumnWidth, laneCentreX, LANE_WIDTH } from './geometry';
import type { GraphLook } from './palette';
import { placedLabels } from './row-element';
import { rowViewAt } from './row-model';

/**
 * Where reference labels sit in the Graph column, and how wide the column must be
 * to hold them (E01-M02-S07), under the alignment `'branches-graph-tags-right'`.
 *
 * **The gap** between the last lane a row's lines reach and its labels, and
 * between the widest label and the column's edge, is 8 pixels: the lanes are 14
 * pixels apart and a line is 1.6 wide, so 8 keeps a label clear of the ink and
 * reads as one step further, as the Date column's own padding does. It is the
 * orchestrator's choice, not observed in the reference.
 *
 * **The cap** is 480 pixels: the reference was not seen with a label that long,
 * and without one a single long branch name could push every text column out of
 * the window. Narrow windows belong to E01-M02-S09.
 */

/** The space, in pixels, between the lines and the labels, and after the widest label. */
export const LABEL_GAP = 8;

/** The widest the Graph column grows to hold labels; a label wider is cut at the column's edge. */
export const MAX_ALIGNED_WIDTH = 480;

const ALIGNED = 'branches-graph-tags-right';

/** The left edge, in the Graph column, of the labels of layout row `row`: past every lane its lines reach. */
export function graphLabelLeft(rows: LayoutRows, row: number): number {
  return laneCentreX(rightmostLane(rows, row)) + LANE_WIDTH / 2 + LABEL_GAP;
}

/** What {@link graphLabelLeft} says under the aligned value, and zero under the others. */
export function graphLeft(rows: LayoutRows, row: number, look: GraphLook): number {
  return look.alignment === ALIGNED ? graphLabelLeft(rows, row) : 0;
}

/**
 * The layout rows that a reference points at, each once.
 *
 * One walk of the reference block. A reference whose commit is not on the page
 * (`UNKNOWN_INDEX`) has no row. The layout row of a commit is its index plus one
 * when the working tree has changes, as `rowOfTarget` of `./row-model` computes
 * it (`src/contracts/graph-page.ts` makes the two row counts differ by it).
 */
function labelledRows(page: GraphPage): readonly number[] {
  const shift = page.workingTree.hasChanges ? 1 : 0;
  const rows = new Set<number>();
  for (let ref = 0; ref < refCount(page.refs); ref += 1) {
    const commit = refCommitOf(page.refs, ref);
    if (commit !== UNKNOWN_INDEX) rows.add(commit + shift);
  }
  return [...rows];
}

/**
 * How wide the Graph column is for `page` under `options`.
 *
 * Under the aligned value it is the greater of the column the lanes need and, over
 * every row holding a label placed in the Graph column, that row's left edge plus
 * the labels' width plus {@link LABEL_GAP} capped at {@link MAX_ALIGNED_WIDTH}: the cap is
 * for the room labels ask for, and the lanes are never cut by it (E01-M05-S01). The
 * labels are built by the function the row write uses, laid out but not seen in a
 * holder inside `host`, and every width is read after one layout. It is called
 * once per page and once per change of the options, never per frame. Under the
 * other values it is `graphColumnWidth` and nothing is measured.
 */
export function graphWidthOf(
  page: GraphPage,
  options: GraphOptions,
  look: GraphLook,
  host: HTMLElement,
): number {
  const base = graphColumnWidth(page.layout.maxLane);
  if (look.alignment !== ALIGNED) {
    return base;
  }
  const now = Date.now() / 1000;
  const measure = document.createElement('div');
  measure.className = 'graph__measure';
  const lefts: number[] = [];
  for (const row of labelledRows(page)) {
    const labels = placedLabels(rowViewAt(page, row, options, now), look).graph;
    if (labels.length > 0) {
      const holder = document.createElement('span');
      holder.className = 'row__graph-labels';
      holder.append(...labels);
      measure.append(holder);
      lefts.push(graphLabelLeft(page.layout, row));
    }
  }
  host.append(measure);
  let widest = 0;
  for (const [at, holder] of [...measure.children].entries()) {
    widest = Math.max(widest, (lefts[at] ?? 0) + holder.getBoundingClientRect().width + LABEL_GAP);
  }
  measure.remove();
  return Math.max(base, Math.min(widest, MAX_ALIGNED_WIDTH));
}
