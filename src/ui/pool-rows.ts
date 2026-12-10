import { entryAt } from '../contracts/column-read';
import { isMutedRow } from '../contracts/index';
import type { GraphOptions, GraphPage } from '../contracts/index';

import { gapRow } from './details-panel';
import type { PanelState } from './details-panel';
import { rowInSlot, rowOffsetY } from './geometry';
import { graphLeft } from './aligned-labels';
import type { GraphLook } from './palette';
import { createRowElement, writeRow } from './row-element';
import type { RowElement } from './row-element';
import { rowViewAt } from './row-model';

/**
 * The pool of row elements and the writing of rows into it (moved out of
 * `./graph-table` unchanged by E01-M02-S08, which needed that module's lines;
 * `writeRows` also gives the hovered row its class).
 */

/** What the pool and its rows are written from. */
export interface PoolState extends Pick<PanelState, 'open' | 'place' | 'diffShown' | 'height'> {
  pool: RowElement[];
  /** The row each pool slot currently holds, or `-1`. Sized with the pool. */
  slotRows: Int32Array;
  /** The graph options in force, which decide each row's date. */
  options: GraphOptions;
  /** What the options say about the drawing, prepared when they change (E01-M02-S07). */
  look: GraphLook;
  /**
   * The commits HEAD reaches, when *Mute Non-Ancestors of HEAD* is on and the page can
   * prove them, or `null` (E01-M02-S06). Made again when a page is shown or the options change.
   */
  ancestors: Uint8Array | null;
  /** The layout row whose vertex the pointer is on, or `-1` (E01-M02-S08). */
  hovered: number;
}

/**
 * Grow or shrink the pool to `size`.
 *
 * Called when the view is mounted and when a resize changes how many rows fit,
 * and at no other time. Every slot is marked as holding no row, because the
 * modulo assignment in `./geometry` is relative to the pool's length and a
 * different length puts every row in a different slot.
 */
export function resizePool(
  parts: { readonly spacer: HTMLElement },
  state: PoolState,
  size: number,
): void {
  while (state.pool.length > size) {
    state.pool.pop()?.root.remove();
  }
  while (state.pool.length < size) {
    const made = createRowElement();
    state.pool.push(made);
    parts.spacer.append(made.root);
  }
  state.slotRows = new Int32Array(size);
  forgetRows(state);
}

/**
 * Mark every slot as holding no row, and hide what it is showing.
 *
 * **Hiding is half of this and is not tidiness.** `writeRows` leaves a slot
 * alone when the row it should hold is the row it already holds, so recording
 * "no row" without hiding the element leaves it on screen, unwritten, for as
 * long as it stays outside the drawn window. Found by looking at a short page
 * drawn after a long one: rows 20 to 37 of the page before it were still there,
 * with their text, under a graph that had correctly stopped at row 19. Every
 * assertion still passed, because each was about a row that was supposed to be
 * there. `graph-table.spec.ts` now counts the visible rows of a complete page.
 */
export function forgetRows(state: Pick<PoolState, 'pool' | 'slotRows'>): void {
  for (const made of state.pool) {
    made.root.hidden = true;
  }
  state.slotRows.fill(-1);
}

/**
 * Put the right row in every slot, rewriting only the slots whose row changed.
 *
 * A scroll of one row changes one slot, whatever the viewport holds, because
 * `rowInSlot` assigns a row to a slot by its own index and not by its distance
 * from the top of the view.
 */
export function writeRows(state: PoolState, page: GraphPage, first: number, count: number): void {
  // Read once for the rows this frame writes, never once per row (`Relative` only).
  const now = Date.now() / 1000;
  for (const [slot, made] of state.pool.entries()) {
    const row = rowInSlot(slot, first, count, state.pool.length);
    if (entryAt(state.slotRows, slot) === row) {
      continue;
    }
    state.slotRows[slot] = row;
    made.root.hidden = row < 0;
    if (row >= 0) {
      const view = rowViewAt(page, row, state.options, now);
      const top = rowOffsetY(row, gapRow(state), state.height);
      const left = graphLeft(page.layout, row, state.look);
      const muted = isMutedRow(page, row, state.options.muteMergeCommits, state.ancestors);
      writeRow(made, view, top, state.look, left, muted);
      made.root.classList.toggle('row--open', row === state.open);
      made.root.classList.toggle('row--hovered', row === state.hovered);
    }
  }
}
