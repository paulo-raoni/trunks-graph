import { menuActionText, MENU_ACTION_KEYS, withMenuAction } from '../contracts/index';
import type { GraphOptions, MenuAction, MenuActionKey, MenuName } from '../contracts/index';

/**
 * The controls of which context menu entries are hidden (E05-M01-S05), which the Graph
 * Options panel holds after everything else: one group per menu, a `fieldset` titled
 * with the menu, holding one checkbox per entry. Checked is shown.
 *
 * Like the rest of the panel it decides nothing: which key a box stands for, in which
 * order and what the list is after a change are `src/contracts/menu-visibility.ts`'s,
 * and the entry's words are `menuActionText`'s, so the panel and the menu spell an
 * entry in one place. The boxes are disabled until {@link MenuControls.show} is called,
 * and a change is reported with the whole options record, as every other control
 * reports one: it is put in the panel's state, which the panel hands over, and its
 * listener is called.
 *
 * Layout is the stylesheet's (`.graph-options__menu`): each group spans the panel's row
 * and each label in it is on its own line. A later action adds its key to
 * `MENU_ACTION_KEYS` and a title here only when it opens a menu of its own.
 */

/** The panel's state, as the controls read and write it. */
export interface MenuControlsState {
  options: GraphOptions;
  readonly listener: (options: GraphOptions) => void;
}

/** What the panel needs of the controls. */
export interface MenuControls {
  /** The five groups, in the order the panel holds them. */
  readonly elements: readonly HTMLElement[];
  /** Show `options` in every box and make them usable. */
  readonly show: (options: GraphOptions) => void;
}

/** The menus, in the order the panel holds them, each with the title of its group. */
const MENUS: readonly (readonly [MenuName, string])[] = [
  ['commit', 'Commit Menu'],
  ['branch', 'Branch Menu'],
  ['remote-branch', 'Remote Branch Menu'],
  ['tag', 'Tag Menu'],
  ['stash', 'Stash Menu'],
];

/** One box: the entry's key, and the element that checks it. */
interface Box {
  readonly key: MenuActionKey;
  readonly input: HTMLInputElement;
}

/** The action of `key`, which is what follows the menu's name and its `:`. */
function actionOf(key: MenuActionKey, menu: MenuName): MenuAction {
  return key.slice(menu.length + 1) as MenuAction;
}

/** The group of one menu: its `fieldset` and a labelled box for each key of it. */
function groupOf(
  menu: MenuName,
  title: string,
  state: MenuControlsState,
): { readonly group: HTMLElement; readonly boxes: readonly Box[] } {
  const group = document.createElement('fieldset');
  group.className = 'graph-options__menu';
  const legend = document.createElement('legend');
  legend.textContent = title;
  group.append(legend);
  const boxes = MENU_ACTION_KEYS.filter((key) => key.startsWith(`${menu}:`)).map((key) => {
    const label = document.createElement('label');
    label.className = 'bar__label';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.disabled = true;
    input.addEventListener('change', () => {
      state.options = {
        ...state.options,
        hiddenMenuActions: withMenuAction(state.options.hiddenMenuActions, key, input.checked),
      };
      state.listener(state.options);
    });
    label.append(input, menuActionText(actionOf(key, menu)));
    group.append(label);
    return { key, input };
  });
  return { group, boxes };
}

/** Build the controls over the panel's `state`. */
export function mountMenuControls(state: MenuControlsState): MenuControls {
  const groups = MENUS.map(([menu, title]) => groupOf(menu, title, state));
  return {
    elements: groups.map(({ group }) => group),
    show: (options: GraphOptions): void => {
      for (const { boxes } of groups) {
        for (const { key, input } of boxes) {
          input.checked = !options.hiddenMenuActions.includes(key);
          input.disabled = false;
        }
      }
    },
  };
}
