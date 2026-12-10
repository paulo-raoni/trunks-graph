import type { GraphOptions, UncommittedDrawing } from '../contracts/index';

/**
 * The controls of the uncommitted row and of the muted rows (E01-M02-S06), which the
 * Graph Options panel holds after everything else: the Uncommitted Changes list, and
 * the checkboxes Mute Merge Commits and Mute Non-Ancestors of HEAD.
 *
 * Like the rest of the panel it decides nothing: which values are right is
 * `src/contracts/graph-options.ts`'s and which rows are muted is
 * `src/contracts/muted-rows.ts`'s. The controls are disabled until {@link
 * MutingControls.show} is called, and a choice is reported with the whole options
 * record, as every other control reports one: it is put in the panel's state, which
 * the panel hands over, and its listener is called. (The panel's builder is at the
 * length limit, so it passes its state and not a pair of closures over it.)
 *
 * Layout is the stylesheet's: the list and its label span the panel's row and the list
 * is no wider than the panel, as the look's lists are, and each checkbox is a direct
 * child of the panel so that its label does not wrap; the longest label is 26
 * characters, under the longest the panel already holds. The builders are written here
 * and not shared with `./look-controls` (a list typed for its own values) or
 * `./graph-options` (a private checkbox builder), which are not this slice's to change.
 */

/** The panel's state, as the controls read and write it. */
export interface MutingState {
  options: GraphOptions;
  readonly listener: (options: GraphOptions) => void;
}

/** What the panel needs of the controls. */
export interface MutingControls {
  /** In the order the panel holds them: the list's label and list, then the two checkboxes. */
  readonly elements: readonly HTMLElement[];
  /** Show `options` in every control and make them usable. */
  readonly show: (options: GraphOptions) => void;
}

const DRAWINGS: readonly (readonly [UncommittedDrawing, string])[] = [
  ['uncommitted-row', 'Open Circle on the Uncommitted Row'],
  ['checked-out-commit', 'Open Circle at the Checked Out Commit'],
];

/** The two checkboxes' fields. */
type MuteField = 'muteMergeCommits' | 'muteNotAncestorsOfHead';

function made<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

/** The Uncommitted Changes list under its label, both spanning the panel's row. */
function drawingList(
  title: string,
  chosen: (value: UncommittedDrawing) => void,
): { readonly label: HTMLElement; readonly select: HTMLSelectElement } {
  const label = made('label', 'graph-options__label graph-options__label--wide');
  label.htmlFor = 'bar-graph-uncommitted-changes';
  label.textContent = title;
  const select = made('select', 'graph-options__select graph-options__select--wide');
  select.id = 'bar-graph-uncommitted-changes';
  select.disabled = true;
  for (const [, words] of DRAWINGS) {
    const entry = document.createElement('option');
    entry.textContent = words;
    select.append(entry);
  }
  select.addEventListener('change', () => {
    const picked = DRAWINGS[select.selectedIndex];
    if (picked !== undefined) chosen(picked[0]);
  });
  return { label, select };
}

/** One on/off option as a labelled checkbox, disabled until shown, reporting the whole record. */
function checkbox(
  field: MuteField,
  words: string,
  current: () => GraphOptions,
  choose: (options: GraphOptions) => void,
): { readonly label: HTMLElement; readonly input: HTMLInputElement } {
  const label = made('label', 'bar__label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.disabled = true;
  input.addEventListener('change', () => {
    choose({ ...current(), [field]: input.checked });
  });
  label.append(input, words);
  return { label, input };
}

/** Build the controls over the panel's `state`. */
export function mountMutingControls(state: MutingState): MutingControls {
  const current = (): GraphOptions => state.options;
  const choose = (options: GraphOptions): void => {
    state.options = options;
    state.listener(options);
  };
  const drawing = drawingList('Uncommitted Changes', (uncommittedChanges) => {
    choose({ ...current(), uncommittedChanges });
  });
  const merges = checkbox('muteMergeCommits', 'Mute Merge Commits', current, choose);
  const others = checkbox('muteNotAncestorsOfHead', 'Mute Non-Ancestors of HEAD', current, choose);
  return {
    elements: [drawing.label, drawing.select, merges.label, others.label],
    show: (options: GraphOptions): void => {
      drawing.select.selectedIndex = DRAWINGS.findIndex(
        ([value]) => value === options.uncommittedChanges,
      );
      merges.input.checked = options.muteMergeCommits;
      others.input.checked = options.muteNotAncestorsOfHead;
      drawing.select.disabled = false;
      merges.input.disabled = false;
      others.input.disabled = false;
    },
  };
}
