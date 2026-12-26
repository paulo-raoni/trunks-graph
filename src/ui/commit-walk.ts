import { COMMIT_ORDERS } from '../contracts/index';
import type { CommitOrder, CommitWalk } from '../contracts/index';

import type { OptionGroup } from './file-menu';

/**
 * The four per-repository controls of the Graph Options panel that say how the log
 * is walked (E01-M02-S05): the list Commit Order, and the checkboxes Only Follow
 * First Parent, Include Commits Mentioned by Reflogs and Use Mailmap.
 *
 * **They decide nothing.** What each choice does to the page read is
 * `src/contracts/commit-walk.ts`'s; this module holds the words and their order,
 * shows the walk a repository's page was read under, and reports the one field a
 * person changed. The list is a `label.graph-options__label` and a
 * `select.graph-options__select`, as the panel's own lists are, and each box a
 * `label.bar__label` around an `input[type=checkbox]`, as `./shown-references.ts`
 * builds its boxes; the shell hands the elements to the panel, which holds them
 * after Show Remote HEADs.
 *
 * Like the Show Remote Branches checkbox, all four are disabled, and the boxes in
 * neither state, until the first page says what the repository keeps (`show`).
 */

/** The id of the list, which its label names. */
const ORDER_ID = 'bar-graph-commit-order';

/** What each order says. */
const ORDER_WORDS: Readonly<Record<CommitOrder, string>> = {
  date: 'Commit Date',
  'author-date': 'Author Date',
  topo: 'Topological',
};

/** The boxes, in the order the panel shows them, with the words each says. */
const BOXES = [
  ['onlyFollowFirstParent', 'Only Follow First Parent'],
  ['includeCommitsMentionedByReflogs', 'Include Commits Mentioned by Reflogs'],
  ['useMailmap', 'Use Mailmap'],
] as const;

/** What the shell places in the panel and `./renderer.ts` drives. */
export interface CommitWalkControl {
  /** The list's label and the list, then the three boxes, in the order the panel shows them. */
  readonly elements: readonly HTMLElement[];
  /** Put each control on `walk`, and make them usable. */
  readonly show: (walk: CommitWalk) => void;
  /** Register what is called with the one field a person changed. */
  readonly onChange: (listener: (change: Partial<CommitWalk>) => void) => void;
  /**
   * The order as the column header's menu lists it (E01-M02-S09): the three orders, the one
   * the list shows marked. Choosing one sets the list and reports it as the list's own change
   * does; before `show` has run, it chooses nothing.
   */
  readonly orderGroup: OptionGroup;
}

/** The list Commit Order, with its label, disabled. */
function orderList(): { label: HTMLLabelElement; select: HTMLSelectElement } {
  const label = document.createElement('label');
  label.className = 'graph-options__label graph-options__read';
  label.htmlFor = ORDER_ID;
  label.textContent = 'Commit Order';
  const select = document.createElement('select');
  select.className = 'graph-options__select graph-options__read';
  select.id = ORDER_ID;
  select.disabled = true;
  for (const order of COMMIT_ORDERS) {
    const entry = document.createElement('option');
    entry.textContent = ORDER_WORDS[order];
    select.append(entry);
  }
  return { label, select };
}

/** The orders as the column header's menu lists them, over the list `select`, which says what is chosen. */
function orderGroupOf(
  select: HTMLSelectElement,
  report: (change: Partial<CommitWalk>) => void,
): OptionGroup {
  return {
    title: 'Commit Order',
    choices: COMMIT_ORDERS.map((order) => ({
      label: ORDER_WORDS[order],
      selected: (): boolean =>
        !select.disabled && select.selectedIndex === COMMIT_ORDERS.indexOf(order),
      choose: (): void => {
        if (!select.disabled) {
          select.selectedIndex = COMMIT_ORDERS.indexOf(order);
          report({ commitOrder: order });
        }
      },
    })),
  };
}

/** Build the list and the three checkboxes, disabled and the boxes indeterminate. */
export function mountCommitWalk(): CommitWalkControl {
  let listener: (change: Partial<CommitWalk>) => void = () => undefined;
  const { label: orderLabel, select } = orderList();
  select.addEventListener('change', () => {
    const commitOrder = COMMIT_ORDERS[select.selectedIndex];
    if (commitOrder !== undefined) {
      listener({ commitOrder });
    }
  });
  const inputs = BOXES.map(([name, words]) => {
    const label = document.createElement('label');
    label.className = 'bar__label graph-options__read';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.indeterminate = true;
    input.disabled = true;
    input.addEventListener('change', () => {
      listener({ [name]: input.checked });
    });
    label.append(input, words);
    return { label, input, name };
  });
  return {
    orderGroup: orderGroupOf(select, (change) => {
      listener(change);
    }),
    elements: [orderLabel, select, ...inputs.map(({ label }) => label)],
    show: (walk: CommitWalk): void => {
      select.selectedIndex = COMMIT_ORDERS.indexOf(walk.commitOrder);
      select.disabled = false;
      for (const { input, name } of inputs) {
        input.indeterminate = false;
        input.checked = walk[name];
        input.disabled = false;
      }
    },
    onChange: (next: (change: Partial<CommitWalk>) => void): void => {
      listener = next;
    },
  };
}
