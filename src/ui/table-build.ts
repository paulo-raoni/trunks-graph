/**
 * The static pieces of the graph table (moved out of `./graph-table` unchanged
 * by E01-M02-S07, which needed that module's lines): the empty state, the column
 * headings and the element builder they share.
 */

/** The product's display name, as the window shows it. */
const APPLICATION_NAME = 'Trunks Graph';

/** What the window says when it has nothing to draw. */
const EMPTY_STATE_MESSAGE = 'No repository is open.';

/** The five column headings, left to right. */
const HEADINGS = ['Graph', 'Description', 'Date', 'Author', 'Commit'];

/** A new element of `tag` with class `className`. */
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  return made;
}

/**
 * The empty state, unchanged from the window S01 landed.
 *
 * Built from elements and `textContent` for the same reason every row is: no
 * path in the renderer may interpret data as markup.
 */
export function buildEmptyState(): HTMLElement {
  const container = element('section', 'empty-state');
  const title = element('h1', 'empty-state__title');
  title.textContent = APPLICATION_NAME;
  const message = element('p', 'empty-state__message');
  message.textContent = EMPTY_STATE_MESSAGE;
  container.append(title, message);
  return container;
}

/** The column headings, sharing the rows' grid so that the two line up exactly. */
export function buildHead(): HTMLElement {
  const head = element('div', 'graph__head');
  for (const heading of HEADINGS) {
    const cell = element('div', 'row__cell');
    cell.textContent = heading;
    head.append(cell);
  }
  return head;
}
