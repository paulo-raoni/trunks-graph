import { ancestorsOfHead, DEFAULT_GRAPH_OPTIONS } from '../contracts/index';
import type { GraphOptions, GraphPage } from '../contracts/index';

import { createContextMenu } from './context-menu';
import type { ContextMenu } from './context-menu';
import { createDetailsArea } from './details-area';
import type { DetailsArea } from './details-area';
import { contextOf, initialContext, listenRows } from './graph-context';
import type { ContextState, ContextView } from './graph-context';
import { controlsOf, listenControls } from './details-controls';
import type { ControlsView } from './details-controls';
import {
  askDetails,
  closeDetails,
  gapRow,
  initialDetails,
  keepDetails,
  placeArea,
  toggleDetails,
  writeSizes,
} from './details-panel';
import type { DetailsListener, PanelState } from './details-panel';
import { createDiffView } from './diff-body';
import type { DiffListener, DiffView } from './diff-body';
import { listenDiff } from './diff-open';
import { watchPixelRatio } from './pixel-ratio';
import { drawnRowCount, firstDrawnRow, rowPoolSize, ROW_HEIGHT } from './geometry';
import type { ActionListener } from './file-pane';
import type { FileMenu, OptionGroup } from './file-menu';
import { graphWidthOf } from './aligned-labels';
import { paintGraph, paintHoveredVertex, resizeCanvas } from './graph-canvas';
import { DEFAULT_LOOK, lookOf } from './palette';
import { forgetRows, resizePool, writeRows } from './pool-rows';
import type { PoolState } from './pool-rows';
import { listenKeys } from './keys';
import { buildEmptyState, element } from './table-build';
import { buildHead, createHeadMenu, listenHead, sizeColumns, watchWidth } from './column-header';
import type { ColumnState } from './column-header';
import { createTooltip, listenHover, setHovered, tooltipControlsOf } from './vertex-tooltip';

export type { DetailsListener } from './details-panel';
export type { DiffListener } from './diff-body';

/**
 * The virtualised table: a fixed pool of row elements over a spacer, and one
 * viewport-sized canvas for the graph column.
 *
 * **Three invariants, and the whole slice rests on them.**
 *
 * 1. *Live elements are a function of the viewport.* The pool holds
 *    `rowPoolSize(viewport height)` elements and is rebuilt only when that
 *    number changes, which is a resize. Nothing in `paint` creates or destroys
 *    one, so scrolling a page of two hundred thousand rows holds the same
 *    forty-odd elements as scrolling a page of twenty.
 * 2. *One redraw per frame at most.* Every trigger calls the view's `schedule`,
 *    which requests an animation frame only when one is not already pending, so
 *    two scroll events in a frame paint once. (Closing the details area draws at
 *    once and cancels the pending frame, E04-M01-S10, so it is one redraw as well
 *    and the pool is never left hidden between a click and its frame.) The half
 *    that matters more is the
 *    other one: **nothing schedules anything when nothing happens.** There is no
 *    interval, no polling and no animation loop, so an idle window does no work
 *    at all, which is a budget of
 *    `docs/ADR-0002-architecture-and-performance.md` decision 6 and not a
 *    preference.
 * 3. *Read, then write.* `paint` takes every measurement it needs from the DOM
 *    before it writes anything, and writes nothing it then reads back. The
 *    alternation is what turns a scroll handler into a forced layout per row.
 *
 * **The details area (E04-M01-S09) keeps all three.** At most one row has its
 * details open, in the one element `./details-area` builds when the view is
 * mounted, so the pool holds the elements it held (1), the area is opened and
 * closed by a click, a key or a call and by nothing on a timer (2), and `paint` still
 * reads before it writes (3): the open row is state, not a measurement. Every row
 * after the open one is placed the area's height in force lower by `rowOffsetY` and
 * `rowTopY` of `./geometry`, which the DOM and the canvas both take their tops
 * from.
 *
 * The functions below take their state as a parameter rather than closing over
 * it, so that each one is short enough to read whole; `mountGraphTable` is the
 * only place the two halves are tied together.
 */

/** What the control below the last row says. */
const LOAD_MORE_LABEL = 'Load More Commits';

/**
 * What it says while the load it started is running.
 *
 * The control that started a request is the one that reports it, so this belongs
 * to the control and not to the bar: a person who pressed Load More is watching
 * the foot of the table, not the top of the window.
 */
const LOADING_LABEL = 'Loading…';

/**
 * What this module hands S06.
 *
 * Deliberately functions only, and no state of the caller's: S06 owns the page,
 * asks for it to be drawn, and is told when the user wants more. The view
 * answers no question about a repository and reaches for nothing — it holds no
 * bridge, no channel and no loader — which is what lets this slice be judged on
 * what it draws. The details of a row are the same: the view says what it wants
 * read and is handed the reply.
 */
export interface GraphTableView extends ControlsView, ContextView {
  /**
   * Draw this page, replacing whatever is on screen, at the scroll offset the
   * table already has: a grown or re-read page of the same repository. Open
   * details stay open on the same commit, or on the uncommitted changes, when the
   * page still has its row, and close when it has not (E04-M01-S09).
   */
  readonly showPage: (page: GraphPage) => void;
  /**
   * Draw the first page of a repository just opened, from its first row.
   *
   * A second member rather than an argument to `showPage`, so that `showPage`
   * keeps the promise S05's slice document made of it — it does not touch
   * `scrollTop` — and the offset is reset by exactly one line of this module.
   * Open details are closed: they belong to the repository and selection before.
   */
  readonly showOpenedPage: (page: GraphPage) => void;
  /** Register the listener the Load More Commits control calls. */
  readonly onLoadMore: (listener: () => void) => void;
  /**
   * Disable the Load More Commits control and say a load is running, or put it
   * back.
   *
   * The view still starts nothing and waits for nothing: S06 owns everything
   * that loads, and this is how it reports one on the control that asked for it.
   * It is here rather than in the caller because the element belongs to this
   * module, and a caller reaching into the document for `.graph__more` would be
   * a second place that knows how a row of this view is spelled.
   */
  readonly setLoadingMore: (loading: boolean) => void;
  /** Register the listener that is asked to read the details of the row just opened. */
  readonly onDetails: (listener: DetailsListener) => void;
  /**
   * Open the details of layout row `row` under it. When they are that row's
   * already, close the diff view and keep them, or close them when no diff is shown:
   * what a click on the row does, and what following a parent link does. A key does not call it: it opens a row with
   * `openDetails` of `./details-panel` and never closes (`./keys`, E04-M01-S11).
   */
  readonly toggleDetails: (row: number) => void;
  /** Close the open details, if any. The view does not scroll back. */
  readonly closeDetails: () => void;
  /** Ask again for the open details if they are the uncommitted changes', which a Refresh may have changed. */
  readonly rereadUncommitted: () => void;
  /** Register what a file action of the files pane is done with (E04-M01-S10). */
  readonly onFileAction: (listener: ActionListener) => void;
  /**
   * Register what is called to read a file's diff when a person clicks the file in the
   * files pane, and is handed the reply of (E04-M02-S05). With none set a click opens nothing.
   */
  readonly onFileDiff: (listener: DiffListener) => void;
  /** Add an option and its values to the files pane's options menu. */
  readonly addFileOptions: (group: OptionGroup) => void;
  /**
   * Apply the options of the graph (E01-M02-S01): every row on screen is written
   * again in the next frame, from the page already held, with no re-read. The
   * scroll offset, the selection and the open details area stay as they were.
   */
  readonly setGraphOptions: (options: GraphOptions) => void;
  /**
   * Say whether the page about to be shown was read following only first parents,
   * which decides whether the vertex tooltip may say a commit is not in HEAD
   * (E01-M02-S08). Called before the page it is about, and starting `false`.
   */
  readonly setFirstParentOnly: (only: boolean) => void;
  /**
   * Register what the head reports with when a person shows or hides a column or drags a
   * divider (E01-M02-S09): the whole options record, as the panel's choice reports it. With
   * none registered a choice does nothing.
   */
  readonly onChooseOptions: (listener: (options: GraphOptions) => void) => void;
  /** Add an option and its values to the head's menu, after the three columns. */
  readonly addHeaderOptions: (group: OptionGroup) => void;
}

/** The elements the view is made of, found once so that no frame looks them up. */
interface TableParts {
  readonly empty: HTMLElement;
  readonly view: HTMLElement;
  readonly scroll: HTMLElement;
  readonly head: HTMLElement;
  readonly headMenu: FileMenu;
  readonly contextMenu: ContextMenu;
  readonly spacer: HTMLElement;
  readonly more: HTMLButtonElement;
  readonly canvas: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
  readonly tooltip: HTMLElement;
  readonly area: DetailsArea;
  readonly diff: DiffView;
}

/** Everything that changes: the details area's state, and the pool and the frame. */
interface TableState extends PanelState, PoolState, ColumnState, Pick<ContextState, 'context'> {
  /** The animation frame already requested, or `null`. */
  frame: number | null;
  listener: (() => void) | null;
  /** Whether the page drawn follows only first parents (E01-M02-S08). */
  firstParentOnly: boolean;
}

/**
 * Build both states of the view into `root`, with the table hidden.
 *
 * Both now rather than the table when a page arrives: building it later would
 * put element creation on the path between a repository opening and its first
 * frame, which is the 800 ms budget of
 * `docs/ADR-0002-architecture-and-performance.md` decision 6.
 *
 * The head sits **inside** the scrolling element, stuck to its top. That is what
 * makes the headings share the rows' width exactly: outside it they would span
 * the scrollbar as well, and every column would be a scrollbar's width out of
 * true. It also puts the head in the flow above the spacer, so a row's offset
 * inside the spacer and its offset on the canvas differ by the head's height at
 * every scroll position — which cancels, because the canvas starts below the
 * head too.
 */
function buildParts(root: HTMLElement): TableParts {
  const empty = buildEmptyState();
  const view = element('div', 'graph');
  const scroll = element('div', 'graph__scroll');
  const spacer = element('div', 'graph__spacer');
  const more = element('button', 'graph__more');
  const canvas = element('canvas', 'graph__canvas');
  const area = createDetailsArea();
  const diff = createDiffView();
  const tooltip = createTooltip();
  const head = buildHead();
  const headMenu = createHeadMenu();
  const contextMenu = createContextMenu();
  more.type = 'button';
  more.textContent = LOAD_MORE_LABEL;
  more.hidden = true;
  spacer.append(area.root);
  scroll.append(head, spacer, more);
  view.append(scroll, diff.root, canvas, tooltip, area.menu, headMenu.root, contextMenu.root);
  view.hidden = true;
  view.style.setProperty('--row-height', `${String(ROW_HEIGHT)}px`);
  root.replaceChildren(empty, view);
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('This window has no 2D canvas context, so the graph cannot be drawn.');
  }
  return {
    empty,
    view,
    scroll,
    head,
    headMenu,
    contextMenu,
    spacer,
    more,
    canvas,
    context,
    tooltip,
    area,
    diff,
  };
}

/** One frame: read every measurement, then write the rows and the canvas. */
function paint(parts: TableParts, state: TableState): void {
  state.frame = null;
  const page = state.page;
  if (page === null) {
    return;
  }
  const scrollTop = parts.scroll.scrollTop;
  const height = parts.canvas.clientHeight;
  const width = parts.canvas.clientWidth;
  const ratio = devicePixelRatio;
  const rowCount = page.layout.rowCount;
  const size = rowPoolSize(height);
  if (state.pool.length !== size) {
    resizePool(parts, state, size);
  }
  const open = gapRow(state);
  const first = firstDrawnRow(scrollTop, height, rowCount, open, state.height);
  const count = drawnRowCount(first, height, rowCount);
  writeRows(state, page, first, count);
  resizeCanvas(parts.canvas, Math.round(width * ratio), Math.round(height * ratio));
  paintGraph(parts.context, page, first, count, scrollTop, ratio, open, state.height, state.look);
  if (state.hovered >= first && state.hovered < first + count) {
    const { hovered, height: gap, look } = state;
    paintHoveredVertex(parts.context, page, hovered, scrollTop, ratio, open, gap, look);
  }
}

/** Size the columns for `page` under the options and the look in force. */
function writeGraphWidth(parts: TableParts, state: TableState, page: GraphPage): void {
  state.wantedGraph = graphWidthOf(page, state.options, state.look, parts.view);
  sizeColumns(parts, state);
}

/** Find the commits HEAD reaches, for muting the others, which `ancestorsOfHead` says when it can. */
function markAncestors(state: TableState, page: GraphPage): void {
  const { muteNotAncestorsOfHead } = state.options;
  state.ancestors = ancestorsOfHead(page, muteNotAncestorsOfHead, state.firstParentOnly);
}

/** Take new options: prepare their look, size the column again, and write every row again. */
function setOptions(parts: TableParts, state: TableState, options: GraphOptions): void {
  setHovered(parts, state, -1);
  state.options = options;
  state.look = lookOf(options);
  if (state.page !== null) {
    writeGraphWidth(parts, state, state.page);
    markAncestors(state, state.page);
  }
  state.forget();
  state.schedule();
}

/** Show a page: size the spacer and the graph column, then ask for a frame. */
function showPage(parts: TableParts, state: TableState, page: GraphPage): void {
  setHovered(parts, state, -1);
  state.page = page;
  markAncestors(state, page);
  keepDetails(parts, state, page);
  parts.empty.hidden = true;
  parts.view.hidden = false;
  writeGraphWidth(parts, state, page);
  parts.more.hidden = !page.hasMore;
  placeArea(parts, state);
}

/** Register every listener of the view: each one asks for a frame or hands an intent on. */
function listen(parts: TableParts, state: TableState): void {
  parts.scroll.addEventListener('scroll', state.schedule, { passive: true });
  parts.more.addEventListener('click', () => state.listener?.());
  parts.area.close.addEventListener('click', () => {
    closeDetails(parts, state);
  });
  listenRows(parts, state);
  listenKeys(parts, state);
  listenDiff(parts, state);
  listenControls(parts, state);
  listenHover(parts, state);
  listenHead(parts, state);
  watchWidth(parts, state);
  watchPixelRatio(state.schedule);
}

/** The two members of the view that wire the column head (E01-M02-S09). */
function headerOf(state: TableState): Pick<GraphTableView, 'onChooseOptions' | 'addHeaderOptions'> {
  return {
    onChooseOptions: (listener: (options: GraphOptions) => void): void => {
      state.chosen = listener;
    },
    addHeaderOptions: (group: OptionGroup): void => {
      state.headerGroups.push(group);
    },
  };
}

/** The three members of the view that wire the files pane and the diff view (E04-M01-S10, E04-M02-S05). */
function filesOf(
  parts: TableParts,
): Pick<GraphTableView, 'onFileAction' | 'onFileDiff' | 'addFileOptions'> {
  return {
    onFileAction: (listener: ActionListener): void => {
      parts.area.pane.on.action = listener;
    },
    onFileDiff: (listener: DiffListener): void => {
      parts.diff.on.diff = listener;
    },
    addFileOptions: (group: OptionGroup): void => {
      parts.area.pane.addOptions(group);
    },
  };
}

/** What the view hands its caller, over the parts and the state. */
function viewOf(parts: TableParts, state: TableState): GraphTableView {
  return {
    showPage: (page: GraphPage): void => {
      showPage(parts, state, page);
      state.schedule();
    },
    showOpenedPage: (page: GraphPage): void => {
      state.target = null;
      showPage(parts, state, page);
      // After the spacer is sized for the new page. The scroll event this may
      // fire calls `schedule` too, which asks for one frame however often it is
      // called before that frame runs (invariant 2).
      parts.scroll.scrollTop = 0;
      state.schedule();
    },
    onLoadMore: (listener: () => void): void => {
      state.listener = listener;
    },
    setLoadingMore: (loading: boolean): void => {
      parts.more.disabled = loading;
      parts.more.textContent = loading ? LOADING_LABEL : LOAD_MORE_LABEL;
    },
    onDetails: (listener: DetailsListener): void => {
      state.details = listener;
    },
    toggleDetails: (row: number): void => {
      toggleDetails(parts, state, row);
    },
    closeDetails: (): void => {
      closeDetails(parts, state);
    },
    rereadUncommitted: (): void => {
      if (state.target?.kind === 'uncommitted') {
        askDetails(parts, state, true);
      }
    },
    ...filesOf(parts),
    ...controlsOf(parts, state),
    setGraphOptions: (options: GraphOptions): void => {
      setOptions(parts, state, options);
    },
    ...tooltipControlsOf(state),
    ...headerOf(state),
    ...contextOf(state),
  };
}

/** Mount the view into `root` and return what S06 drives it with. */
export function mountGraphTable(root: HTMLElement): GraphTableView {
  const parts = buildParts(root);
  const state: TableState = {
    ...initialDetails(),
    pool: [],
    slotRows: new Int32Array(0),
    frame: null,
    listener: null,
    options: DEFAULT_GRAPH_OPTIONS,
    look: DEFAULT_LOOK,
    ancestors: null,
    hovered: -1,
    firstParentOnly: false,
    available: 0,
    wantedGraph: 0,
    chosen: null,
    headerGroups: [],
    context: initialContext(),
    schedule: () => undefined,
    forget: () => {
      forgetRows(state);
    },
    flush: () => undefined,
  };
  state.schedule = (): void => {
    state.frame ??= requestAnimationFrame(() => {
      paint(parts, state);
    });
  };
  state.flush = (): void => {
    if (state.frame !== null) {
      cancelAnimationFrame(state.frame);
    }
    paint(parts, state);
  };
  writeSizes(parts, state);
  listen(parts, state);
  return viewOf(parts, state);
}
