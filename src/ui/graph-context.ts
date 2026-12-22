import { entryAt } from '../contracts/column-read';
import {
  archiveReferenceOf,
  copiedTextOf,
  menuGroupsOf,
  menuTargetAt,
  referenceOf,
  visibleGroupsOf,
} from '../contracts/index';
import type { GraphOptions, MenuAction, MenuTarget, PointedLabel } from '../contracts/index';

import type { ContextMenu } from './context-menu';
import { toggleDetails } from './details-panel';
import type { PanelParts, PanelState } from './details-panel';
import type { PoolState } from './pool-rows';
import { labelKindOf } from './row-element';

/**
 * What a pointer does on the graph's rows: a left click opens the row's details
 * (moved here unchanged from `./graph-table` by E05-M01-S01, which needed that module's
 * lines), and a right-click opens the menu of what was under it.
 *
 * **It decides nothing about the menu.** What the pointer named, which entries that
 * has and what each copies are `src/contracts/context-menus.ts`'s; this module reads
 * the DOM for the three facts the contract asks of it (the layout row, the label under
 * the pointer and its remote section) and hands the answer to `./context-menu`.
 *
 * **How a label element becomes the label the contract is given.** The element is
 * not matched to a `RowLabel` held anywhere: nothing is kept per row, and `writeRow`,
 * which is the scrolling path, is unchanged and writes no attribute for this. The
 * right-click reads the label back from the element it hit: its kind from the classes
 * `labelElement` gave it (`labelKindOf` of `./row-element`), its name from its `.ref__name`
 * part and, when the pointer was on a combined label's remote section, that remote
 * from its `.ref__remote` part. Those are the texts `labelElement` wrote from the
 * `RowLabel`, so no row is looked up again; the work is done on a right-click and is
 * nothing while the table scrolls.
 */

/** What the menu does, which the renderer connects to the bridge and to the Branches control. */
export interface ContextHooks {
  /** Put a text on the clipboard. */
  copy: (text: string) => void;
  /** Whether the Branches dropdown has the branch of this full reference name checked. */
  checked: (reference: string) => boolean;
  /** Press the entry of the branch of this full reference name in the Branches list. */
  toggle: (reference: string) => void;
  /** Show the details of the annotated tag of this name (E05-M01-S03). */
  tagDetails: (name: string) => void;
  /** Save an archive of the reference of this full name, which the label shows as `name` (E05-M01-S04). */
  createArchive: (reference: string, name: string) => void;
}

/** The three members of the view that wire the context menu (E05-M01-S01). */
export interface ContextView {
  /** Register what a copy entry is done with. With none set a copy does nothing. */
  readonly onCopyText: (listener: (text: string) => void) => void;
  /**
   * Register what the Select in Branches Dropdown entry asks: whether a branch is checked
   * and what pressing its entry in the list does, both by full reference name.
   */
  readonly onBranches: (
    checked: (reference: string) => boolean,
    toggle: (reference: string) => void,
  ) => void;
  /** Register what the View Details entry of an annotated tag does, given the tag's name. */
  readonly onTagDetails: (listener: (name: string) => void) => void;
  /** Register what the Create Archive entry does, given the full reference name and the label's name. */
  readonly onCreateArchive: (listener: (reference: string, name: string) => void) => void;
}

/** What the elements the pointer works over are. */
export interface ContextParts extends Pick<PanelParts, 'spacer'> {
  readonly contextMenu: ContextMenu;
}

/** What the pointer reads: the rows' pool and the page, the options in force (which entries are hidden), and the hooks. */
export interface ContextState extends Pick<PoolState, 'pool' | 'slotRows'> {
  readonly page: PanelState['page'];
  readonly options: Pick<GraphOptions, 'hiddenMenuActions'>;
  readonly context: ContextHooks;
}

/** The hooks before the renderer sets any: a copy and a toggle do nothing, and nothing is checked. */
export function initialContext(): ContextHooks {
  return {
    copy: () => undefined,
    checked: () => false,
    toggle: () => undefined,
    tagDetails: () => undefined,
    createArchive: () => undefined,
  };
}

/** The members of the view that set the hooks. */
export function contextOf(state: Pick<ContextState, 'context'>): ContextView {
  return {
    onCopyText: (listener: (text: string) => void): void => {
      state.context.copy = listener;
    },
    onBranches: (
      checked: (reference: string) => boolean,
      toggle: (reference: string) => void,
    ): void => {
      state.context.checked = checked;
      state.context.toggle = toggle;
    },
    onTagDetails: (listener: (name: string) => void): void => {
      state.context.tagDetails = listener;
    },
    onCreateArchive: (listener: (reference: string, name: string) => void): void => {
      state.context.createArchive = listener;
    },
  };
}

/** The pool slot whose element is `row`, or `-1`. */
function slotOf(state: Pick<ContextState, 'pool'>, row: Element | null): number {
  return state.pool.findIndex((made) => made.root === row);
}

/**
 * A click on the table: on a row, outside a reference label and outside the
 * area, toggles that row's details, or, on the open row with a diff shown, closes
 * the diff alone (`toggleDetails`). A label does nothing (item 8 of the slice),
 * and what is inside the area does its own work (the close control, a parent link).
 */
function clicked(
  parts: PanelParts,
  state: PanelState & Pick<ContextState, 'pool' | 'slotRows'>,
  event: MouseEvent,
): void {
  const target = event.target;
  if (!(target instanceof Element) || target.closest('.ref, .details') !== null) {
    return;
  }
  const slot = slotOf(state, target.closest('.row'));
  if (slot >= 0) toggleDetails(parts, state, entryAt(state.slotRows, slot));
}

/** The label under the pointer, read back from its element, or `null` when it is on none. */
function labelAt(target: Element): PointedLabel | null {
  const label = target.closest('.ref');
  const kind = label === null ? null : labelKindOf(label);
  const name = label?.querySelector('.ref__name')?.textContent ?? null;
  if (kind === null || name === null) {
    return null;
  }
  return { kind, name, remote: target.closest('.ref__remote')?.textContent ?? null };
}

/** Do what choosing `action` of `target`'s menu does: an archive, a copy, a press of the branch's entry, or a tag's details. */
function chosen(hooks: ContextHooks, target: MenuTarget, action: MenuAction): void {
  if (action === 'create-archive') {
    const archived = archiveReferenceOf(target);
    if (archived !== null && 'name' in target) hooks.createArchive(archived, target.name);
    return;
  }
  const text = copiedTextOf(target, action);
  const reference = referenceOf(target);
  if (text !== null) {
    hooks.copy(text);
  } else if (reference !== null) {
    hooks.toggle(reference);
  } else if (action === 'view-tag-details' && target.kind === 'tag') {
    hooks.tagDetails(target.name);
  }
}

/** A right-click on the table: open the menu of what is under the pointer, when it has one. */
function menuOpened(parts: ContextParts, state: ContextState, event: MouseEvent): void {
  const { target } = event;
  if (!(target instanceof Element) || state.page === null || target.closest('.details') !== null) {
    return;
  }
  const slot = slotOf(state, target.closest('.row'));
  const named =
    slot < 0 ? null : menuTargetAt(state.page, entryAt(state.slotRows, slot), labelAt(target));
  if (named === null) {
    return;
  }
  const shown = visibleGroupsOf(
    named,
    menuGroupsOf(named, state.context.checked),
    state.options.hiddenMenuActions,
  );
  const groups = shown.map((group) =>
    group.map(({ label, action }) => ({
      label,
      run: (): void => {
        chosen(state.context, named, action);
      },
    })),
  );
  if (groups.length > 0) {
    event.preventDefault();
    parts.contextMenu.open(groups, event.clientX, event.clientY);
  }
}

/** Register the table's two pointer listeners: the click of a row, and the right-click that opens a menu. */
export function listenRows(
  parts: PanelParts & ContextParts,
  state: PanelState & ContextState,
): void {
  parts.spacer.addEventListener('click', (event) => {
    clicked(parts, state, event);
  });
  parts.spacer.addEventListener('contextmenu', (event) => {
    menuOpened(parts, state, event);
  });
}
