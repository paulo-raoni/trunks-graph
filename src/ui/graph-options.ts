import { DEFAULT_GRAPH_OPTIONS } from '../contracts/index';
import type { BranchLabels, DateFormat, DateType, GraphOptions, Result } from '../contracts/index';

import type { OptionGroup } from './file-menu';
import type { GraphTableView } from './graph-table';
import { mountLookControls } from './look-controls';
import { mountMenuControls } from './menu-controls';
import { mountMutingControls } from './muting-controls';

/**
 * The bar's Graph Options control (E01-M02-S01): a button that opens a panel of
 * labelled lists, one per option of the graph, and the reading, applying and
 * keeping of the stored options.
 *
 * **It decides nothing about the options.** Which values an option may take and
 * which record is one are `src/contracts/graph-options.ts`'s, and how a date is
 * spelt is `src/contracts/date-text.ts`'s; this module draws what it is handed,
 * reports what was chosen, and hands the table the options so that the rows on
 * screen change at once.
 *
 * **How a later slice adds an option** (S02 to S09): for a list option, one entry in
 * {@link groupsOf}'s list, built with {@link group} from the option's field in
 * `GraphOptions` and its values with the words the list shows; the panel is built
 * from that list, so nothing else here changes. An on/off option is a checkbox
 * instead, built with {@link switchOf} from its field and its words, and placed
 * after the extras the panel is given (the Show Remote HEADs checkbox is the first). The three
 * options of how the graph looks (E01-M02-S07) are the exception: they are built by
 * `./look-controls`, which the panel places after its own, and the muting's by `./muting-controls` and
 * the menus' (E05-M01-S05) by `./menu-controls`, which it places last. The list reuses the shape of
 * `OptionGroup` and `OptionChoice` of `./file-menu.ts`, which describe an option
 * and its values for the details options menu: a title, and per value its label,
 * whether it is the one in force and what choosing it does.
 *
 * The panel is built when the control is, hidden, so that opening it creates
 * nothing; hidden, none of it can be focused. Everything is built from elements
 * and `textContent`, never from a markup string.
 */

/** What the button says, and what names the panel. */
const BUTTON_LABEL = 'Graph Options';

/** The `id` of the panel, which the button names with `aria-controls`. */
const PANEL_ID = 'bar-graph-options-panel';

/** What `./shell.ts` places in the bar and `./renderer.ts` drives. */
export interface GraphOptionsControl {
  /** The element the bar shows: the button and, under it, the panel. */
  readonly root: HTMLElement;
  /** Show `options` in the lists, and make them usable. */
  readonly show: (options: GraphOptions) => void;
  /**
   * Take `options` as a choice made outside the panel (the column header's, E01-M02-S09):
   * show them in the panel's controls and report them as a choice in the panel is.
   */
  readonly choose: (options: GraphOptions) => void;
  /** Register what is called with the options after a person chose a value. */
  readonly onChoose: (listener: (options: GraphOptions) => void) => void;
}

/** What the control holds between events. */
interface ControlState {
  options: GraphOptions;
  listener: (options: GraphOptions) => void;
}

/** One option of the list: the lists in the panel, in order, and what shows each one. */
interface Row {
  readonly select: HTMLSelectElement;
  readonly group: OptionGroup;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  return made;
}

/**
 * One option as the panel lists it: its title and, for each of `values`, the
 * words it shows and the field's value it sets, in the order given.
 */
function group<K extends keyof GraphOptions>(
  state: ControlState,
  title: string,
  field: K,
  values: readonly (readonly [GraphOptions[K], string])[],
): OptionGroup {
  return {
    title,
    choices: values.map(([value, label]) => ({
      label,
      selected: (): boolean => state.options[field] === value,
      choose: (): void => {
        state.options = { ...state.options, [field]: value };
        state.listener(state.options);
      },
    })),
  };
}

const DATE_TYPES: readonly (readonly [DateType, string])[] = [
  ['author', 'Author Date'],
  ['commit', 'Commit Date'],
];

const DATE_FORMATS: readonly (readonly [DateFormat, string])[] = [
  ['date-time', 'Date & Time'],
  ['date', 'Date Only'],
  ['iso-date-time', 'ISO Date & Time'],
  ['iso-date', 'ISO Date Only'],
  ['relative', 'Relative'],
];

const BRANCH_LABELS: readonly (readonly [BranchLabels, string])[] = [
  ['combined', 'Combine Local and Remote'],
  ['separate', 'Separate'],
];

/** The options the panel lists, in order. A later slice adds its own entry here. */
function groupsOf(state: ControlState): readonly OptionGroup[] {
  return [
    group(state, 'Date Type', 'dateType', DATE_TYPES),
    group(state, 'Date Format', 'dateFormat', DATE_FORMATS),
    group(state, 'Branch Labels', 'branchLabels', BRANCH_LABELS),
  ];
}

/** The fields of {@link GraphOptions} that are on/off, each a checkbox in the panel. */
type SwitchField = {
  [K in keyof GraphOptions]: GraphOptions[K] extends boolean ? K : never;
}[keyof GraphOptions];

/** What a checkbox option of the panel is: its label and the box in it. */
interface Switch {
  readonly label: HTMLElement;
  readonly input: HTMLInputElement;
  readonly field: SwitchField;
}

/**
 * One on/off option as a labelled checkbox, built as the Show Remote Branches one
 * is (`label.bar__label` around the box), disabled until `show` is called, and
 * choosing as a list does: it sets the field and reports the options.
 */
function switchOf(state: ControlState, field: SwitchField, words: string): Switch {
  const label = element('label', 'bar__label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.disabled = true;
  input.addEventListener('change', () => {
    state.options = { ...state.options, [field]: input.checked };
    state.listener(state.options);
  });
  label.append(input, words);
  return { label, input, field };
}

/** One option as a labelled native list, which the keyboard reaches and changes as it does any. */
function rowOf(panel: HTMLElement, option: OptionGroup, at: number): Row {
  const id = `bar-graph-option-${String(at)}`;
  const label = element('label', 'graph-options__label');
  label.htmlFor = id;
  label.textContent = option.title;
  const select = element('select', 'graph-options__select');
  select.id = id;
  select.disabled = true;
  for (const choice of option.choices) {
    const entry = document.createElement('option');
    entry.textContent = choice.label;
    select.append(entry);
  }
  select.addEventListener('change', () => {
    option.choices[select.selectedIndex]?.choose();
  });
  panel.append(label, select);
  return { select, group: option };
}

/** Put every list on the value in force. */
function showRows(rows: readonly Row[]): void {
  for (const { select, group: option } of rows) {
    select.selectedIndex = option.choices.findIndex((choice) => choice.selected());
    select.disabled = false;
  }
}

/**
 * Open and close the panel: the button's second press, Escape inside the control,
 * a press outside it, and the focus moving on to another control all close it.
 * A change of a list does not.
 *
 * Escape is the panel's alone: it is withheld with `preventDefault`, so that the
 * open details area behind it, which closes on Escape (`./keys.ts`), stays open,
 * and `./shell.ts` tells the open's Cancel that it is not its key.
 */
function wire(root: HTMLElement, button: HTMLButtonElement, panel: HTMLElement): void {
  const toggle = (open: boolean): void => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => {
    toggle(button.getAttribute('aria-expanded') !== 'true');
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      toggle(false);
      button.focus();
    }
  });
  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) toggle(false);
  });
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!panel.hidden && !root.contains(event.target as Node)) toggle(false);
    },
    true,
  );
}

/** The button that opens the panel, naming the panel it controls. */
function buttonOf(): HTMLButtonElement {
  const button = element('button', 'bar__button graph-options__button');
  button.type = 'button';
  button.textContent = BUTTON_LABEL;
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', PANEL_ID);
  return button;
}

/** The controls the panel appends after its own, in order: the look's, the muting's and the menus'. */
function appendedControls(state: ControlState): readonly {
  readonly elements: readonly HTMLElement[];
  readonly show: (options: GraphOptions) => void;
}[] {
  return [
    mountLookControls(
      () => state.options,
      (options) => {
        state.options = options;
        state.listener(options);
      },
    ),
    mountMutingControls(state),
    mountMenuControls(state),
  ];
}

/**
 * Build the control: the button, and the panel closed under it, its lists disabled until shown.
 * `extras` are controls that belong to the graph but not to its options record, such as the
 * Show Remote Branches checkbox, which the panel holds after its lists; `trailing` are the
 * ones it holds after its own Show Remote HEADs (E01-M02-S05), so that every control placed
 * before keeps its place in the Tab order.
 */
export function mountGraphOptions(
  extras: readonly HTMLElement[],
  trailing: readonly HTMLElement[] = [],
): GraphOptionsControl {
  const state: ControlState = {
    options: DEFAULT_GRAPH_OPTIONS,
    listener: () => undefined,
  };
  const root = element('div', 'graph-options');
  const button = buttonOf();
  const panel = element('div', 'graph-options__panel');
  panel.id = PANEL_ID;
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', BUTTON_LABEL);
  const rows = groupsOf(state).map((option, at) => rowOf(panel, option, at));
  const heads = switchOf(state, 'showRemoteHeads', 'Show Remote HEADs');
  const appended = appendedControls(state);
  panel.append(
    ...extras,
    heads.label,
    ...trailing,
    ...appended.flatMap(({ elements }) => elements),
  );
  root.append(button, panel);
  wire(root, button, panel);
  const show = (options: GraphOptions): void => {
    state.options = options;
    showRows(rows);
    heads.input.checked = options[heads.field];
    heads.input.disabled = false;
    for (const controls of appended) controls.show(options);
  };
  return {
    root,
    show,
    choose: (options: GraphOptions): void => {
      show(options);
      state.listener(options);
    },
    onChoose: (listener: (options: GraphOptions) => void): void => {
      state.listener = listener;
    },
  };
}

/**
 * Wire the control to the table and the bridge, and apply the options the main
 * process kept, or say why it could not (`keeping` reports a failure, as it does
 * for every choice that is kept). A choice reaches the table at once and is then
 * sent to be kept; the main process checks it again before writing, because the
 * page is not trusted.
 *
 * It answers when the stored options are in the table, so that the first page is
 * not drawn before them: the Date column's first paint is already in the kept
 * spelling.
 */
export async function showStoredGraphOptions(
  control: GraphOptionsControl,
  view: GraphTableView,
  keeping: (work: Promise<Result<unknown>>) => void,
): Promise<void> {
  control.onChoose((options) => {
    view.setGraphOptions(options);
    keeping(window.gitGraphical.chooseGraphOptions(options));
  });
  const stored = window.gitGraphical.graphOptions().then((reply) => {
    if (reply.ok) {
      control.show(reply.value);
      view.setGraphOptions(reply.value);
    }
    return reply;
  });
  keeping(stored);
  await stored;
}
