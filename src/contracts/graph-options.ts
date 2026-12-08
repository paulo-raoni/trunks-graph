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
 *    on/off option a `boolean`;
 * 2. its default in {@link DEFAULT_GRAPH_OPTIONS};
 * 3. its check in `checkedOptions`, the function {@link keptGraphOptions} hands
 *    its fields to: one destructured name with its default, and one test in the
 *    refusal, `isOneOf` for a list option and `isBoolean` for an on/off one.
 *
 * A record kept before the field existed holds no such field, and **a field that
 * is absent reads as its default**, so the record stays valid and keeps its other
 * fields. A field that is present and not of its kind refuses the whole record.
 * Outside this ring, a list option gains one entry in the window's list of option
 * descriptions (`src/ui/graph-options.ts`), and an on/off option gets a checkbox
 * from that module's checkbox builder.
 */

/** Which of a commit's two dates the Date column shows. */
export type DateType = 'author' | 'commit';

/** How the Date column spells a date. */
export type DateFormat = 'date-time' | 'date' | 'iso-date-time' | 'iso-date' | 'relative';

/** Whether a local branch and its remote-tracking branches on one commit are one label or several. */
export type BranchLabels = 'combined' | 'separate';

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

/** The options of the graph: the application's, kept across restarts. */
export interface GraphOptions {
  readonly dateType: DateType;
  readonly dateFormat: DateFormat;
  readonly branchLabels: BranchLabels;
  /** Whether a remote's symbolic HEAD (`origin/HEAD`) has a label. */
  readonly showRemoteHeads: boolean;
}

/**
 * The options a person who never chose one has: the author date, as date and
 * time, a local branch and its remote as one label, and remote HEADs shown.
 */
export const DEFAULT_GRAPH_OPTIONS: GraphOptions = /* @__PURE__ */ Object.freeze({
  dateType: 'author',
  dateFormat: 'date-time',
  branchLabels: 'combined',
  showRemoteHeads: true,
});

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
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

/** The options `fields` holds, each absent one at its default, or `null` when one present is not of its kind. */
function checkedOptions(fields: Partial<Record<string, unknown>>): GraphOptions | null {
  const {
    dateType = DEFAULT_GRAPH_OPTIONS.dateType,
    dateFormat = DEFAULT_GRAPH_OPTIONS.dateFormat,
    branchLabels = DEFAULT_GRAPH_OPTIONS.branchLabels,
    showRemoteHeads = DEFAULT_GRAPH_OPTIONS.showRemoteHeads,
  } = fields;
  if (
    !isOneOf(DATE_TYPES, dateType) ||
    !isOneOf(DATE_FORMATS, dateFormat) ||
    !isOneOf(BRANCH_LABELS, branchLabels) ||
    !isBoolean(showRemoteHeads)
  ) {
    return null;
  }
  return { dateType, dateFormat, branchLabels, showRemoteHeads };
}
