import { hiddenMenuActionsOf } from './menu-visibility';
import type { MenuActionKey } from './menu-visibility';

/**
 * The options of the graph, kept across restarts (E01-M02-S01): which fields
 * there are, what a person who never chose has, and which stored value is a set
 * of options at all.
 *
 * **Why this ring.** Which values an option may take and what a record from the
 * disk or a choice from the page must hold to be believed are decisions that can
 * be wrong, and `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps
 * every decision out of `src/ui/` and `src/app/`. The window shows and sends; the
 * main process reads and writes the record and calls {@link keptGraphOptions}.
 * This ring imports only its siblings and keeps nothing between calls.
 *
 * **How a later slice adds an option.** Three entries here, and nothing else in
 * this module changes:
 *
 * 1. a field in {@link GraphOptions}: for a list option a union of its values,
 *    with the list of those values beside it (as {@link DATE_FORMATS}); for an
 *    on/off option a `boolean`; for an option whose value is a list of strings
 *    (the lane colours) a `readonly string[]`; for a width a `number`;
 * 2. its default in {@link DEFAULT_GRAPH_OPTIONS};
 * 3. its check, in a function {@link keptGraphOptions} hands the fields to: one
 *    destructured name with its default, and one test in the refusal, `isOneOf`
 *    for a list option, `isBoolean` for an on/off one and `isColourList` for the
 *    colours, `isWidth` for a column's width (a whole number from the column's
 *    floor to {@link MAX_COLUMN_WIDTH}). `checkedOptions` holds the first
 *    slices' fields, `checkedLook` the three of how the graph looks (E01-M02-S07)
 *    and `checkedMuting` the three of the uncommitted row and the muted rows
 *    (E01-M02-S06), which `checkedDrawing` joins to the look's; `checkedColumns`
 *    joins `checkedShown` (which of Date, Author and Commit are shown) to
 *    `checkedWidths` (how wide each column is wanted, E01-M02-S09), and `checkedMenus`
 *    the list of hidden menu entries (E05-M01-S05), which `checkedLater` calls beside them; a function
 *    holds only as many checks as eslint's complexity limit allows, so an option
 *    that would pass it goes in a further function that `checkedOptions`,
 *    `checkedDrawing` or `checkedColumns` calls.
 *
 * A record kept before the field existed holds no such field, and **a field that
 * is absent reads as its default**, so the record stays valid and keeps its other
 * fields. A field that is present and not of its kind refuses the whole record.
 * Outside this ring, a list option usually gains one entry in the window's list of
 * option descriptions (`src/ui/graph-options.ts`), and an on/off option a checkbox
 * from that module's checkbox builder; a list or a checkbox may instead live in a
 * controls module the panel appends (`src/ui/look-controls.ts`,
 * `src/ui/muting-controls.ts`).
 */
/** Which of a commit's two dates the Date column shows. */
export type DateType = 'author' | 'commit';

/** How the Date column spells a date. */
export type DateFormat = 'date-time' | 'date' | 'iso-date-time' | 'iso-date' | 'relative';

/** Whether a local branch and its remote-tracking branches on one commit are one label or several. */
export type BranchLabels = 'combined' | 'separate';

/** How a change of lane is drawn: as a curve, or as a straight diagonal. */
export type GraphStyle = 'rounded' | 'angular';

/** Where a reference label sits: with the subject, tags at the right, or branches in the graph. */
export type LabelAlignment = 'normal' | 'branches-left-tags-right' | 'branches-graph-tags-right';

/** How the uncommitted row and HEAD's vertex are drawn: see {@link GraphOptions.uncommittedChanges}. */
export type UncommittedDrawing = 'uncommitted-row' | 'checked-out-commit';

/** The values of {@link GraphOptions.dateType}, the default first. */
export const DATE_TYPES: readonly DateType[] = ['author', 'commit'];

/** The values of {@link GraphOptions.dateFormat}, the default first. */
export const DATE_FORMATS: readonly DateFormat[] = [
  'date-time',
  'date',
  'iso-date-time',
  'iso-date',
  'relative',
];

/** The values of {@link GraphOptions.branchLabels}, the default first. */
export const BRANCH_LABELS: readonly BranchLabels[] = ['combined', 'separate'];

/** The values of {@link GraphOptions.graphStyle}, the default first. */
export const GRAPH_STYLES: readonly GraphStyle[] = ['rounded', 'angular'];

/** The values of {@link GraphOptions.labelAlignment}, the default first. */
export const LABEL_ALIGNMENTS: readonly LabelAlignment[] = [
  'normal',
  'branches-left-tags-right',
  'branches-graph-tags-right',
];

/** The values of {@link GraphOptions.uncommittedChanges}, the default first. */
export const UNCOMMITTED_DRAWINGS: readonly UncommittedDrawing[] = [
  'uncommitted-row',
  'checked-out-commit',
];

/** The eight lane colours a person who never chose has, as `#rrggbb`, in lane order. */
export const DEFAULT_LANE_COLOURS: readonly string[] = /* @__PURE__ */ Object.freeze([
  '#3d7fd6',
  '#d9534f',
  '#3fa34d',
  '#a86fd0',
  '#e08b2f',
  '#2aa9a0',
  '#c2569a',
  '#8a8f3a',
]);

/** The options of the graph: the application's, kept across restarts. */
export interface GraphOptions {
  readonly dateType: DateType;
  readonly dateFormat: DateFormat;
  readonly branchLabels: BranchLabels;
  /** Whether a remote's symbolic HEAD (`origin/HEAD`) has a label. */
  readonly showRemoteHeads: boolean;
  /** How a change of lane is drawn. */
  readonly graphStyle: GraphStyle;
  /** Where the reference labels sit. */
  readonly labelAlignment: LabelAlignment;
  /** Exactly eight `#rrggbb` colours in lower case, one per lane colour. */
  readonly laneColours: readonly string[];
  /**
   * Which vertex is a ring: the uncommitted row's (`uncommitted-row`), or HEAD's, the
   * uncommitted row's being a small filled dot and its line dotted (`checked-out-commit`).
   */
  readonly uncommittedChanges: UncommittedDrawing;
  /** Whether a merge commit's text is drawn muted. */
  readonly muteMergeCommits: boolean;
  /** Whether the text of a commit that HEAD does not reach is drawn muted, where the page can prove it. */
  readonly muteNotAncestorsOfHead: boolean;
  /** Whether the Date column is shown. */
  readonly dateColumn: boolean;
  /** Whether the Author column is shown. */
  readonly authorColumn: boolean;
  /** Whether the Commit column is shown. */
  readonly commitColumn: boolean;
  /** How wide the Date column is wanted, in pixels. */
  readonly dateWidth: number;
  /** How wide the Author column is wanted, in pixels. */
  readonly authorWidth: number;
  /** How wide the Commit column is wanted, in pixels. */
  readonly commitWidth: number;
  /** How wide the Graph column is wanted, or `null` for the width its lanes and labels need, as the window allows. */
  readonly graphWidth: number | null;
  /** The entries of the context menus that are hidden, each by its menu and action, in `MENU_ACTION_KEYS`' order. */
  readonly hiddenMenuActions: readonly MenuActionKey[];
}

/** The narrowest a text column is wanted, in pixels. */
export const MIN_COLUMN_WIDTH = 40;

/** The widest any column is wanted, in pixels. */
export const MAX_COLUMN_WIDTH = 600;

/** The narrowest the Graph column is wanted, in pixels: a copy of `MIN_GRAPH_WIDTH` of `src/ui/geometry.ts`. */
export const MIN_GRAPH_COLUMN_WIDTH = 64;

/**
 * The widest a kept Graph width may be, in pixels: a sanity bound on a file, not a design
 * limit. How far a drag goes is the window's room (`graphDragCeiling` of
 * `./column-widths`), and a graph of 700 lanes needs about this much.
 */
export const MAX_GRAPH_COLUMN_WIDTH = 10_000;

/**
 * The options a person who never chose one has: the author date, as date and
 * time, a local branch and its remote as one label, and remote HEADs shown.
 */
export const DEFAULT_GRAPH_OPTIONS: GraphOptions = /* @__PURE__ */ Object.freeze({
  dateType: 'author',
  dateFormat: 'date-time',
  branchLabels: 'combined',
  showRemoteHeads: true,
  graphStyle: 'rounded',
  labelAlignment: 'normal',
  laneColours: DEFAULT_LANE_COLOURS,
  uncommittedChanges: 'uncommitted-row',
  muteMergeCommits: true,
  muteNotAncestorsOfHead: false,
  dateColumn: true,
  authorColumn: true,
  commitColumn: true,
  dateWidth: 132,
  authorWidth: 148,
  commitWidth: 84,
  graphWidth: null,
  hiddenMenuActions: [],
});

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/** Whether `value` is a whole number from `floor` to `ceiling`, which is {@link MAX_COLUMN_WIDTH} unless given. */
export function isWidth(
  value: unknown,
  floor: number,
  ceiling = MAX_COLUMN_WIDTH,
): value is number {
  return Number.isInteger(value) && (value as number) >= floor && (value as number) <= ceiling;
}

/** One colour as a colour control reports it: `#`, then six lower-case hex digits. */
const COLOUR_PATTERN = /^#[0-9a-f]{6}$/;

function isColourList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.length === DEFAULT_LANE_COLOURS.length &&
    value.every((entry) => typeof entry === 'string' && COLOUR_PATTERN.test(entry))
  );
}

/**
 * The options `value` holds, or `null` when it is not exactly options this
 * application writes: an object whose every field that is present is of its own
 * set. A field that is absent reads as its default. The answer is a new object
 * holding the known fields alone.
 *
 * It is how a record read from the disk is checked, and how options that arrived
 * from the page are checked before they are written: neither is trusted.
 */
export function keptGraphOptions(value: unknown): GraphOptions | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return checkedOptions(value);
}

/** The three fields of how the graph looks, each absent one at its default, or `null` when one present is not of its kind. */
function checkedLook(
  fields: Partial<Record<string, unknown>>,
): Pick<GraphOptions, 'graphStyle' | 'labelAlignment' | 'laneColours'> | null {
  const {
    graphStyle = DEFAULT_GRAPH_OPTIONS.graphStyle,
    labelAlignment = DEFAULT_GRAPH_OPTIONS.labelAlignment,
    laneColours = DEFAULT_GRAPH_OPTIONS.laneColours,
  } = fields;
  if (
    !isOneOf(GRAPH_STYLES, graphStyle) ||
    !isOneOf(LABEL_ALIGNMENTS, labelAlignment) ||
    !isColourList(laneColours)
  ) {
    return null;
  }
  return { graphStyle, labelAlignment, laneColours: [...laneColours] };
}

/** The three fields of the uncommitted row and of muting, each absent one at its default, or `null` when one present is not of its kind. */
function checkedMuting(
  fields: Partial<Record<string, unknown>>,
): Pick<GraphOptions, 'uncommittedChanges' | 'muteMergeCommits' | 'muteNotAncestorsOfHead'> | null {
  const {
    uncommittedChanges = DEFAULT_GRAPH_OPTIONS.uncommittedChanges,
    muteMergeCommits = DEFAULT_GRAPH_OPTIONS.muteMergeCommits,
    muteNotAncestorsOfHead = DEFAULT_GRAPH_OPTIONS.muteNotAncestorsOfHead,
  } = fields;
  if (
    !isOneOf(UNCOMMITTED_DRAWINGS, uncommittedChanges) ||
    !isBoolean(muteMergeCommits) ||
    !isBoolean(muteNotAncestorsOfHead)
  ) {
    return null;
  }
  return { uncommittedChanges, muteMergeCommits, muteNotAncestorsOfHead };
}

/** The six fields of how the graph is drawn, the look's three and the muting's three, or `null`. */
function checkedDrawing(
  fields: Partial<Record<string, unknown>>,
): Pick<
  GraphOptions,
  | 'graphStyle'
  | 'labelAlignment'
  | 'laneColours'
  | 'uncommittedChanges'
  | 'muteMergeCommits'
  | 'muteNotAncestorsOfHead'
> | null {
  const look = checkedLook(fields);
  const muting = checkedMuting(fields);
  return look === null || muting === null ? null : { ...look, ...muting };
}

/** The three fields of which text columns are shown, each absent one at its default, or `null`. */
function checkedShown(
  fields: Partial<Record<string, unknown>>,
): Pick<GraphOptions, 'dateColumn' | 'authorColumn' | 'commitColumn'> | null {
  const {
    dateColumn = DEFAULT_GRAPH_OPTIONS.dateColumn,
    authorColumn = DEFAULT_GRAPH_OPTIONS.authorColumn,
    commitColumn = DEFAULT_GRAPH_OPTIONS.commitColumn,
  } = fields;
  if (!isBoolean(dateColumn) || !isBoolean(authorColumn) || !isBoolean(commitColumn)) {
    return null;
  }
  return { dateColumn, authorColumn, commitColumn };
}

/** The four fields of how wide the columns are wanted, each absent one at its default, or `null`. */
function checkedWidths(
  fields: Partial<Record<string, unknown>>,
): Pick<GraphOptions, 'dateWidth' | 'authorWidth' | 'commitWidth' | 'graphWidth'> | null {
  const {
    dateWidth = DEFAULT_GRAPH_OPTIONS.dateWidth,
    authorWidth = DEFAULT_GRAPH_OPTIONS.authorWidth,
    commitWidth = DEFAULT_GRAPH_OPTIONS.commitWidth,
    graphWidth = DEFAULT_GRAPH_OPTIONS.graphWidth,
  } = fields;
  if (
    !isWidth(dateWidth, MIN_COLUMN_WIDTH) ||
    !isWidth(authorWidth, MIN_COLUMN_WIDTH) ||
    !isWidth(commitWidth, MIN_COLUMN_WIDTH) ||
    (graphWidth !== null && !isWidth(graphWidth, MIN_GRAPH_COLUMN_WIDTH, MAX_GRAPH_COLUMN_WIDTH))
  ) {
    return null;
  }
  return { dateWidth, authorWidth, commitWidth, graphWidth };
}

/** The seven fields of the columns, which are shown and how wide, or `null`. */
function checkedColumns(
  fields: Partial<Record<string, unknown>>,
): Pick<
  GraphOptions,
  | 'dateColumn'
  | 'authorColumn'
  | 'commitColumn'
  | 'dateWidth'
  | 'authorWidth'
  | 'commitWidth'
  | 'graphWidth'
> | null {
  const shown = checkedShown(fields);
  const widths = checkedWidths(fields);
  return shown === null || widths === null ? null : { ...shown, ...widths };
}

/** The field of which menu entries are hidden, absent at its default, or `null` when present and not a list of strings. */
function checkedMenus(
  fields: Partial<Record<string, unknown>>,
): Pick<GraphOptions, 'hiddenMenuActions'> | null {
  const { hiddenMenuActions = DEFAULT_GRAPH_OPTIONS.hiddenMenuActions } = fields;
  const hidden = hiddenMenuActionsOf(hiddenMenuActions);
  return hidden === null ? null : { hiddenMenuActions: hidden };
}

/** Every field after the first four: the drawing's six, the columns' seven and the menus' one, or `null`. */
function checkedLater(
  fields: Partial<Record<string, unknown>>,
): Omit<GraphOptions, 'dateType' | 'dateFormat' | 'branchLabels' | 'showRemoteHeads'> | null {
  const drawing = checkedDrawing(fields);
  const columns = checkedColumns(fields);
  const menus = checkedMenus(fields);
  return drawing === null || columns === null || menus === null
    ? null
    : { ...drawing, ...columns, ...menus };
}

/** The options `fields` holds, each absent one at its default, or `null` when one present is not of its kind. */
function checkedOptions(fields: Partial<Record<string, unknown>>): GraphOptions | null {
  const later = checkedLater(fields);
  const {
    dateType = DEFAULT_GRAPH_OPTIONS.dateType,
    dateFormat = DEFAULT_GRAPH_OPTIONS.dateFormat,
    branchLabels = DEFAULT_GRAPH_OPTIONS.branchLabels,
    showRemoteHeads = DEFAULT_GRAPH_OPTIONS.showRemoteHeads,
  } = fields;
  if (
    later === null ||
    !isOneOf(DATE_TYPES, dateType) ||
    !isOneOf(DATE_FORMATS, dateFormat) ||
    !isOneOf(BRANCH_LABELS, branchLabels) ||
    !isBoolean(showRemoteHeads)
  ) {
    return null;
  }
  return { dateType, dateFormat, branchLabels, showRemoteHeads, ...later };
}
