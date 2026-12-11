/**
 * What width each column of the table is drawn at (E01-M02-S09), from the width
 * the table has, the widths wanted and which columns are shown.
 *
 * **Why this ring.** Which column gives up width first in a narrow window, and
 * how far a dragged column may go, are decisions that can be wrong, and
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps every
 * decision out of `src/ui/`; this ring is mutation-tested. The window measures,
 * calls {@link drawnWidths} and writes the answer as CSS variables. The widths
 * wanted are never changed here: a narrow window changes what is drawn, never
 * what a person chose.
 *
 * It holds no top-level call, so the barrel that exports it keeps it out of the
 * main process's bundle.
 */
import type { GraphOptions } from './graph-options';
import { MIN_COLUMN_WIDTH, MIN_GRAPH_COLUMN_WIDTH } from './graph-options';

/** The width every column of the table is drawn at, in whole pixels; a hidden column is 0. */
export type ColumnWidths = {
  readonly graph: number;
  readonly description: number;
  readonly date: number;
  readonly author: number;
  readonly commit: number;
};

/** The narrowest Description is kept while a text column or the Graph column can still give up width. */
export const MIN_DESCRIPTION_WIDTH = 160;

/**
 * The widths to draw for a table `available` pixels wide whose Graph column
 * wants `graph`. A hidden column is 0 and Description takes its room. When
 * every shown column fits at its wanted width with Description at least
 * {@link MIN_DESCRIPTION_WIDTH}, each is drawn as wanted. Otherwise the shown
 * text columns give up width by one common factor (none below
 * {@link MIN_COLUMN_WIDTH}), and then the Graph column (none below
 * {@link MIN_GRAPH_COLUMN_WIDTH}); only when every floor is met and the table is
 * still too wide does Description shrink below its own.
 */
export function drawnWidths(available: number, graph: number, options: GraphOptions): ColumnWidths {
  const wanted = {
    date: options.dateColumn ? options.dateWidth : 0,
    author: options.authorColumn ? options.authorWidth : 0,
    commit: options.commitColumn ? options.commitWidth : 0,
  };
  const wantedSum = wanted.date + wanted.author + wanted.commit;
  if (graph + wantedSum + MIN_DESCRIPTION_WIDTH <= available) {
    return { graph, description: available - graph - wantedSum, ...wanted };
  }
  const factor = Math.max(0, (available - graph - MIN_DESCRIPTION_WIDTH) / wantedSum);
  const given = (width: number): number =>
    width === 0 ? 0 : Math.max(MIN_COLUMN_WIDTH, Math.floor(width * factor));
  const text = {
    date: given(wanted.date),
    author: given(wanted.author),
    commit: given(wanted.commit),
  };
  const textSum = text.date + text.author + text.commit;
  const excess = graph + textSum + MIN_DESCRIPTION_WIDTH - available;
  const drawnGraph = Math.max(MIN_GRAPH_COLUMN_WIDTH, graph - Math.max(0, excess));
  return { graph: drawnGraph, description: Math.max(0, available - drawnGraph - textSum), ...text };
}

/**
 * The width a dragged column has once the pointer has moved `delta` pixels from
 * where it started at `start`: a whole number from `floor` to `ceiling`.
 */
export function draggedWidth(start: number, delta: number, floor: number, ceiling: number): number {
  return Math.min(ceiling, Math.max(floor, Math.round(start + delta)));
}
