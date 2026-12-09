import { DEFAULT_LANE_COLOURS } from '../contracts/index';
import type { GraphOptions, GraphStyle, LabelAlignment } from '../contracts/index';

/**
 * The controls of how the graph looks (E01-M02-S07), which the Graph Options panel
 * holds after its other controls: the Graph Style list, the Reference Label
 * Alignment list, and the eight lane colours with a button that puts the defaults
 * back.
 *
 * Like the rest of the panel it decides nothing: which values are right is
 * `src/contracts/graph-options.ts`'s. The controls are disabled until {@link
 * LookControls.show} is called, a choice is reported with the whole options record
 * as every other control reports one, and a colour is reported when the picker
 * commits it (the \`change\` event), not on every step of a drag.
 *
 * Layout is the stylesheet's: each list and its label span the panel's row and
 * the list is no wider than the panel, and the colour squares are small and fixed,
 * so none of these controls widens the panel.
 */

/** What the panel needs of the controls. */
export interface LookControls {
  /** In the order the panel holds them: style label and list, alignment label and list, the colours. */
  readonly elements: readonly HTMLElement[];
  /** Show `options` in every control and make them usable. */
  readonly show: (options: GraphOptions) => void;
}

const STYLES: readonly (readonly [GraphStyle, string])[] = [
  ['rounded', 'Rounded'],
  ['angular', 'Angular'],
];

const ALIGNMENTS: readonly (readonly [LabelAlignment, string])[] = [
  ['normal', 'Normal'],
  ['branches-left-tags-right', 'Branches (on the left) & Tags (on the right)'],
  ['branches-graph-tags-right', 'Branches (aligned to the graph) & Tags (on the right)'],
];

/** The Graph Options panel's accessible name for the group of colour controls. */
const COLOURS_TITLE = 'Graph Colours';

function made<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

/** A list of `values` under its label, both spanning the panel's row, and what shows a value in it. */
function listOf<V extends GraphStyle | LabelAlignment>(
  id: string,
  title: string,
  values: readonly (readonly [V, string])[],
  chosen: (value: V) => void,
): { readonly label: HTMLElement; readonly select: HTMLSelectElement } {
  const label = made('label', 'graph-options__label graph-options__label--wide');
  label.htmlFor = id;
  label.textContent = title;
  const select = made('select', 'graph-options__select graph-options__select--wide');
  select.id = id;
  select.disabled = true;
  for (const [, words] of values) {
    const entry = document.createElement('option');
    entry.textContent = words;
    select.append(entry);
  }
  select.addEventListener('change', () => {
    const picked = values[select.selectedIndex];
    if (picked !== undefined) chosen(picked[0]);
  });
  return { label, select };
}

/** The group of eight colour controls and the button that puts the defaults back. */
function coloursOf(
  current: () => GraphOptions,
  choose: (options: GraphOptions) => void,
): {
  readonly colours: HTMLElement;
  readonly inputs: readonly HTMLInputElement[];
  readonly reset: HTMLButtonElement;
  readonly showColours: (laneColours: readonly string[]) => void;
} {
  const colours = made('div', 'graph-options__colours');
  colours.setAttribute('role', 'group');
  colours.setAttribute('aria-label', COLOURS_TITLE);
  const title = made('span', 'graph-options__label');
  title.textContent = COLOURS_TITLE;
  colours.append(title);
  const inputs = DEFAULT_LANE_COLOURS.map((_colour, lane) => {
    const input = made('input', 'graph-options__colour');
    input.type = 'color';
    input.disabled = true;
    input.setAttribute('aria-label', `Lane ${String(lane + 1)} Colour`);
    input.addEventListener('change', () => {
      choose({ ...current(), laneColours: inputs.map((each) => each.value) });
    });
    return input;
  });
  const reset = made('button', 'bar__button graph-options__reset');
  reset.type = 'button';
  reset.disabled = true;
  reset.textContent = 'Reset Colours';
  const showColours = (laneColours: readonly string[]): void => {
    for (const [lane, input] of inputs.entries()) input.value = laneColours[lane] ?? input.value;
  };
  reset.addEventListener('click', () => {
    showColours(DEFAULT_LANE_COLOURS);
    choose({ ...current(), laneColours: [...DEFAULT_LANE_COLOURS] });
  });
  colours.append(...inputs, reset);
  return { colours, inputs, reset, showColours };
}

/** Build the controls over `current` (the options in force) and `choose` (what a choice is reported to). */
export function mountLookControls(
  current: () => GraphOptions,
  choose: (options: GraphOptions) => void,
): LookControls {
  const style = listOf('bar-graph-look-style', 'Graph Style', STYLES, (graphStyle) => {
    choose({ ...current(), graphStyle });
  });
  const alignment = listOf(
    'bar-graph-look-alignment',
    'Reference Label Alignment',
    ALIGNMENTS,
    (labelAlignment) => {
      choose({ ...current(), labelAlignment });
    },
  );
  const { colours, inputs, reset, showColours } = coloursOf(current, choose);
  return {
    elements: [style.label, style.select, alignment.label, alignment.select, colours],
    show: (options: GraphOptions): void => {
      style.select.selectedIndex = STYLES.findIndex(([value]) => value === options.graphStyle);
      alignment.select.selectedIndex = ALIGNMENTS.findIndex(
        ([value]) => value === options.labelAlignment,
      );
      showColours(options.laneColours);
      style.select.disabled = false;
      alignment.select.disabled = false;
      reset.disabled = false;
      for (const input of inputs) input.disabled = false;
    },
  };
}
