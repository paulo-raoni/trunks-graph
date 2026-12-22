import {
  automaticGraphWidth,
  draggedWidth,
  drawnWidths,
  graphDragCeiling,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  MIN_GRAPH_COLUMN_WIDTH,
} from '../contracts/index';
import type { GraphOptions, GraphPage } from '../contracts/index';

import { createFileMenu, optionEntries } from './file-menu';
import type { FileMenu, MenuEntry, OptionGroup } from './file-menu';
import { graphColumnWidth } from './geometry';
import { element } from './table-build';

/**
 * The column headings of the table, the dividers a person drags to resize a
 * column, the menu that shows and hides a column, and the writing of the widths
 * the columns are drawn at (E01-M02-S09).
 *
 * **It decides nothing.** What width each column is drawn at, from the table's
 * width, the widths wanted and the columns shown, is `drawnWidths` of
 * `src/contracts/column-widths.ts`; how far a drag goes is its `draggedWidth`.
 * This module measures, calls them and writes four CSS variables onto the view:
 * `--graph-width`, `--date-width`, `--author-width` and `--commit-width`, which
 * the head's grid, every row's grid, the canvas and the details area all read, so
 * that head and rows cannot disagree. Description takes what is left
 * (`minmax(0, 1fr)`), and a hidden column is drawn at width 0 with a class
 * (`graph--no-date` and its two like) that takes its padding away: its cells stay
 * in every row, so no element is built or removed by a choice (invariant 1 of
 * `./graph-table`).
 *
 * **A drag writes variables and asks for a frame, and nothing else** (invariant
 * 2): no timer, and nothing at all while no divider is held. The release reports
 * the record once, through `chosen`, which is the road a choice in the panel
 * takes. The width wanted is the person's and a narrow window never changes it:
 * the drawn width is derived from it each time.
 *
 * **The Graph width has two sources** (E01-M05-S01): a width kept in the options, or,
 * while `graphWidth` is `null`, the automatic one, which `automaticGraphWidth` of the
 * contracts ring takes from the page's need and the room the window has. While it is
 * automatic and the graph is still cut, resizing the window or hiding or resizing a text
 * column gives or takes its room from Graph with Description held at 320 pixels; with a
 * kept width, Description absorbs it and the text columns give up width first
 * (`drawnWidths`). A graph drawn narrower than its lanes need carries the class
 * `graph--cut`, which fades the canvas's right edge, and its heading says so.
 */

/** The state the head reads and writes; the table's own state holds these fields. */
export interface ColumnState {
  /** The options in force, whose columns and widths are drawn. */
  options: GraphOptions;
  /** The content width of the scrolling element, in whole pixels, or `0` before it is measured. */
  available: number;
  /** The page drawn, whose widest lane says what the Graph column needs, or `null`. */
  page: GraphPage | null;
  /** The Graph column's width the page asks for, which a kept width replaces. */
  wantedGraph: number;
  /** What a choice made in the head is reported to, or `null`. */
  chosen: ((options: GraphOptions) => void) | null;
  /** The option groups the head's menu lists after the columns. */
  headerGroups: OptionGroup[];
  /** Ask for a frame, once however often it is called before the frame runs. */
  schedule: () => void;
}

/** The elements the head works over. */
export interface ColumnParts {
  readonly view: HTMLElement;
  readonly scroll: HTMLElement;
  readonly head: HTMLElement;
  readonly headMenu: FileMenu;
}

/** The five column headings, left to right, with the words each says. */
const HEADINGS = [
  ['graph', 'Graph'],
  ['description', 'Description'],
  ['date', 'Date'],
  ['author', 'Author'],
  ['commit', 'Commit'],
] as const;

/**
 * The four dividers: the field each one changes, how narrow that column may be
 * dragged, and which way a drag to the right moves it (Graph grows, the columns
 * to the right of Description shrink). How wide Graph may be dragged is `graphDragCeiling`;
 * the others stop at `MAX_COLUMN_WIDTH`.
 */
const DIVIDERS = {
  graph: { field: 'graphWidth', floor: MIN_GRAPH_COLUMN_WIDTH, direction: 1 },
  date: { field: 'dateWidth', floor: MIN_COLUMN_WIDTH, direction: -1 },
  author: { field: 'authorWidth', floor: MIN_COLUMN_WIDTH, direction: -1 },
  commit: { field: 'commitWidth', floor: MIN_COLUMN_WIDTH, direction: -1 },
} as const;

type Divider = keyof typeof DIVIDERS;

/** The head, sharing the rows' grid so that the two line up exactly, with a divider at each boundary. */
export function buildHead(): HTMLElement {
  const head = element('div', 'graph__head');
  for (const [column, words] of HEADINGS) {
    const cell = element('div', `row__cell graph__heading--${column}`);
    cell.textContent = words;
    head.append(cell);
  }
  for (const column of Object.keys(DIVIDERS)) {
    const divider = element('div', `graph__divider graph__divider--${column}`);
    divider.dataset['column'] = column;
    head.append(divider);
  }
  return head;
}

/**
 * The head's menu, built once: the files menu's builder, with its root given the
 * class `graph__menu` in place of `files__menu`, so that a locator for the files
 * menu still finds one element. Its entries keep the files menu's classes.
 */
export function createHeadMenu(): FileMenu {
  const menu = createFileMenu();
  menu.root.classList.replace('files__menu', 'graph__menu');
  return menu;
}

/** What the Graph column's heading says while the graph is cut. */
const CUT_TITLE = 'Some branches are cut off. Drag the edge or widen the window to see more.';

/** The width the table has, or unlimited before it is measured. */
function roomOf(state: ColumnState): number {
  return state.available > 0 ? state.available : Infinity;
}

/** The Graph width in force before `drawnWidths` shares the room: the kept one, or the automatic one. */
function graphInForce(state: ColumnState): number {
  const { options } = state;
  return options.graphWidth ?? automaticGraphWidth(state.available, state.wantedGraph, options);
}

/** The width the Graph column is drawn at now, whether automatic or kept. */
function drawnGraph(state: ColumnState): number {
  return drawnWidths(roomOf(state), graphInForce(state), state.options).graph;
}

/** Write the widths the columns are drawn at, and which are hidden, onto the view. */
export function writeColumns(view: HTMLElement, state: ColumnState): void {
  const { options } = state;
  const drawn = drawnWidths(roomOf(state), graphInForce(state), options);
  const set = (name: string, pixels: number): void => {
    view.style.setProperty(name, `${String(pixels)}px`);
  };
  set('--graph-width', drawn.graph);
  set('--date-width', drawn.date);
  set('--author-width', drawn.author);
  set('--commit-width', drawn.commit);
  view.classList.toggle('graph--no-date', !options.dateColumn);
  view.classList.toggle('graph--no-author', !options.authorColumn);
  view.classList.toggle('graph--no-commit', !options.commitColumn);
  const cut = state.page !== null && drawn.graph < graphColumnWidth(state.page.layout.maxLane);
  view.classList.toggle('graph--cut', cut);
  const heading = view.querySelector('.graph__heading--graph');
  if (cut) {
    heading?.setAttribute('title', CUT_TITLE);
  } else {
    heading?.removeAttribute('title');
  }
}

/**
 * Write the widths for a page just shown or an option just taken. A table not measured
 * yet is measured once here, from the scrolling element, so that the first widths
 * written are the ones the window's room gives and not the unlimited ones.
 */
export function sizeColumns(parts: ColumnParts, state: ColumnState): void {
  if (!(state.available > 0)) {
    state.available = parts.scroll.clientWidth;
  }
  writeColumns(parts.view, state);
}

/**
 * Measure the scrolling element's content width, which leaves out its scroll bar,
 * when it changes, and write the widths again from it. The view's size changes
 * ask for a frame as they did before, whether or not the width changed.
 */
export function watchWidth(parts: ColumnParts, state: ColumnState): void {
  new ResizeObserver((entries) => {
    const width = Math.floor(entries[entries.length - 1]?.contentRect.width ?? 0);
    if (width !== state.available) {
      state.available = width;
      if (!parts.view.hidden) {
        writeColumns(parts.view, state);
      }
    }
    state.schedule();
  }).observe(parts.scroll);
}

/** The column whose divider `target` is, or `null`. */
function dividerOf(target: EventTarget | null): Divider | null {
  const column = target instanceof HTMLElement ? target.dataset['column'] : undefined;
  return column !== undefined && column in DIVIDERS ? (column as Divider) : null;
}

/** The width the column is wanted at now: the kept one, or for Graph the page's, which is not the drawn one. */
function wantedOf(state: ColumnState, column: Divider): number {
  const { options } = state;
  return column === 'graph'
    ? (options.graphWidth ?? state.wantedGraph)
    : options[DIVIDERS[column].field];
}

/** What a held divider remembers: where it started and the options before it moved anything. */
interface Drag {
  readonly column: Divider;
  readonly startX: number;
  readonly start: number;
  readonly before: GraphOptions;
}

/** Move the held divider to the pointer: write the width, and ask for a frame when it changed. */
function dragTo(parts: ColumnParts, state: ColumnState, drag: Drag, clientX: number): void {
  const { field, floor, direction } = DIVIDERS[drag.column];
  const delta = (clientX - drag.startX) * direction;
  const ceiling =
    drag.column === 'graph' ? graphDragCeiling(state.available, state.options) : MAX_COLUMN_WIDTH;
  const width = draggedWidth(drag.start, delta, floor, ceiling);
  // Before anything moved, the width to compare with is where the drag started: the drawn
  // width, which is not the one kept or the one the page asks for.
  const unchanged = state.options === drag.before ? drag.start : wantedOf(state, drag.column);
  if (width === unchanged) {
    return;
  }
  state.options = { ...state.options, [field]: width };
  writeColumns(parts.view, state);
  state.schedule();
}

/** Give the Graph column back to its automatic width, reporting it as a choice; nothing while it is automatic. */
function automaticWidth(state: ColumnState): void {
  if (state.options.graphWidth !== null) {
    state.chosen?.({ ...state.options, graphWidth: null });
  }
}

/** The head's menu: the three columns, a shown one marked, the Graph width, then the groups added. */
function menuEntries(state: ColumnState): MenuEntry[] {
  const column = (
    label: string,
    field: 'dateColumn' | 'authorColumn' | 'commitColumn',
  ): MenuEntry => ({
    label,
    selected: state.options[field],
    run: (): void => {
      state.chosen?.({ ...state.options, [field]: !state.options[field] });
    },
  });
  return [
    column('Date', 'dateColumn'),
    column('Author', 'authorColumn'),
    column('Commit', 'commitColumn'),
    {
      label: 'Automatic Graph Width',
      selected: state.options.graphWidth === null,
      run: (): void => {
        automaticWidth(state);
      },
    },
    ...optionEntries(state.headerGroups),
  ];
}

/** Register the head's listeners: the drag of a divider, and the menu a right-click opens. */
export function listenHead(parts: ColumnParts, state: ColumnState): void {
  let drag: Drag | null = null;
  const end = (): void => {
    const held = drag;
    drag = null;
    if (held !== null && state.options !== held.before) {
      state.chosen?.(state.options);
    }
  };
  parts.head.addEventListener('pointerdown', (event) => {
    const column = dividerOf(event.target);
    if (column === null || event.button !== 0 || !(event.target instanceof HTMLElement)) {
      return;
    }
    event.target.setPointerCapture(event.pointerId);
    event.preventDefault();
    const start = column === 'graph' ? drawnGraph(state) : wantedOf(state, column);
    drag = { column, startX: event.clientX, start, before: state.options };
  });
  parts.head.addEventListener('pointermove', (event) => {
    if (drag !== null) {
      dragTo(parts, state, drag, event.clientX);
    }
  });
  parts.head.addEventListener('pointerup', end);
  parts.head.addEventListener('pointercancel', end);
  parts.head.addEventListener('dblclick', (event) => {
    if (dividerOf(event.target) === 'graph') {
      automaticWidth(state);
    }
  });
  parts.head.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    parts.headMenu.open(menuEntries(state), event.clientX, event.clientY, event);
  });
}
