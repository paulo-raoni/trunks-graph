/**
 * The one menu of the graph's right-click (E05-M01-S01): the context menu of a
 * commit, a branch, a remote branch, a tag and a stash.
 *
 * **One element for the whole window**, built when the view is mounted and
 * rewritten at each opening, never one per row
 * (`docs/ADR-0002-architecture-and-performance.md` decision 5), and **holding no
 * entry while closed**. It is built from elements and `textContent`, so no name is
 * ever read as markup, and it holds no rule about which entries a target has or what
 * one does: `src/contracts/context-menus.ts` says, `./graph-context` hands the
 * answer in, this module shows it. Its classes begin `context-menu`, so that nothing
 * that finds the files menu (`.files__menu`) or the column headings' menu
 * (`.graph__menu`) finds this one.
 *
 * It closes when an entry is chosen (the menu closes, then the entry runs), on a
 * click anywhere else (which then does what that click does anyway), on a
 * right-click anywhere (in the capture phase, so that a target with a menu of its
 * own opens it again at once), when anything scrolls, when the window loses focus,
 * and on Escape.
 *
 * **Its keys are its own.** One `keydown` listener on the document, in the capture
 * phase, acts only while the menu is open and withholds the default action of each
 * key it takes (Escape and the arrows), which is what makes `./keys` leave the
 * event alone: Escape closes this menu and nothing else, and an open Commit Details
 * View stays open. Enter and Space are the focused entry's own button's, as in the
 * files menu.
 */

/** One line of the menu: what it says, and what choosing it does. */
export interface ContextItem {
  readonly label: string;
  readonly run: () => void;
}

/** What the graph drives the menu with. */
export interface ContextMenu {
  readonly root: HTMLElement;
  /** Show `groups`, a divider between two, with the corner at `x`, `y` (window coordinates), moved to stay inside the window. */
  readonly open: (groups: readonly (readonly ContextItem[])[], x: number, y: number) => void;
}

/** Keep this far from the window's edge. */
const MARGIN = 4;

/** The class of the menu's element, and the beginning of every class inside it. */
const MENU_CLASS = 'context-menu';

function lineOf(item: ContextItem, close: () => void): HTMLElement {
  const line = document.createElement('button');
  line.type = 'button';
  line.className = `${MENU_CLASS}__item`;
  line.setAttribute('role', 'menuitem');
  line.textContent = item.label;
  line.addEventListener('click', () => {
    close();
    item.run();
  });
  return line;
}

/** The lines of `groups`, a divider between two groups. */
function linesOf(groups: readonly (readonly ContextItem[])[], close: () => void): HTMLElement[] {
  return groups.flatMap((group, at) => {
    const lines = group.map((item) => lineOf(item, close));
    if (at === 0) {
      return lines;
    }
    const divider = document.createElement('div');
    divider.className = `${MENU_CLASS}__divider`;
    divider.setAttribute('role', 'separator');
    return [divider, ...lines];
  });
}

/** Move the focus `delta` entries down (positive) or up, stopping at the first and the last. */
function step(root: HTMLElement, delta: number): void {
  const items = Array.from(root.querySelectorAll<HTMLElement>(`.${MENU_CLASS}__item`));
  const at = items.findIndex((item) => item === document.activeElement);
  items[Math.min(items.length - 1, Math.max(0, at + delta))]?.focus({ preventScroll: true });
}

/** Build the menu, hidden, and register the listeners that close it and its keys. */
export function createContextMenu(): ContextMenu {
  const root = document.createElement('div');
  root.className = MENU_CLASS;
  root.setAttribute('role', 'menu');
  root.hidden = true;
  const close = (): void => {
    root.hidden = true;
    root.replaceChildren();
  };
  document.addEventListener('click', (event) => {
    if (!root.contains(event.target as Node | null)) {
      close();
    }
  });
  // In the capture phase, so that a right-click elsewhere closes this menu
  // before the graph's own handler opens it again.
  document.addEventListener('contextmenu', close, true);
  document.addEventListener('scroll', close, true);
  window.addEventListener('blur', close);
  document.addEventListener(
    'keydown',
    (event) => {
      const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
      if (root.hidden || !plain) {
        return;
      }
      if (event.key === 'Escape') {
        close();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        step(root, event.key === 'ArrowDown' ? 1 : -1);
      } else {
        return;
      }
      event.preventDefault();
    },
    true,
  );
  return {
    root,
    open: (groups, x, y): void => {
      root.replaceChildren(...linesOf(groups, close));
      // Measured from the corner, so that where it was last opened does not narrow it.
      root.style.left = '0px';
      root.style.top = '0px';
      root.hidden = false;
      // The box, not `offsetWidth`, which rounds: a width of 140.4 would lie 0.4 pixel past the margin.
      const box = root.getBoundingClientRect();
      const left = Math.min(x, window.innerWidth - box.width - MARGIN);
      const top = Math.min(y, window.innerHeight - box.height - MARGIN);
      root.style.left = `${String(Math.max(MARGIN, left))}px`;
      root.style.top = `${String(Math.max(MARGIN, top))}px`;
    },
  };
}
