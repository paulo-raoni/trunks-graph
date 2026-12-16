/**
 * The window's one dialog (E05-M01-S03): a modal box with a title, lines that are each
 * a label and a value, a text, and one button, Close.
 *
 * **One element for the whole window**, built once and rewritten at each showing, and
 * holding nothing while closed. It is built from elements and `textContent`, so no name
 * or message is ever read as markup, and it holds no rule about which dialog shows what:
 * `./menu-dialogs` says, this shows. Its classes begin `dialog`, so that nothing that
 * finds another element of the window finds this one.
 *
 * **A native `<dialog>` opened with `showModal()`**, because the platform then makes
 * everything behind it inert (no pointer, no focus, no key reaches a row or the open
 * Commit Details View), puts it above everything and gives it a backdrop, which are
 * the four things the frame needs that a hand-made box would have to rebuild. Escape
 * is the one thing the platform does that is not wanted as it does it: its `keydown`
 * still reaches `./keys` on the document, which would close the Commit Details View in
 * the same press. So one `keydown` listener on the document, in the capture phase and
 * acting only while the dialog is open, takes Escape and Enter (each closes it, as
 * `Close` does) and the arrows (withheld, so that the open details do not move), and
 * withholds the default action of each, which is what makes `./keys` leave the event
 * alone and what stops the platform closing the dialog a second time. The same pattern
 * as `./context-menu`'s.
 *
 * A click outside the box does nothing: it lands on the dialog's own backdrop, which
 * has no listener. A dialog asked for while one is open replaces its content.
 *
 * **A running showing** (E05-M01-S04) names an action while it lasts and has no button:
 * the content says `running`, the button row is hidden, and Escape and Enter are taken
 * the same way but close nothing, so the person cannot dismiss what is still working.
 * The arrows stay withheld. Whoever showed it closes it from code (`close`), and the
 * next showing without `running` has its button again. Nothing else of the frame differs.
 */

/** One line of a dialog: a bold label, then its value. */
export interface DialogLine {
  readonly label: string;
  readonly value: string;
}

/** What one showing of the dialog holds. */
export interface DialogContent {
  readonly title: string;
  readonly lines: readonly DialogLine[];
  /** A text shown after the lines, its line breaks and spaces kept; none when empty. */
  readonly text: string;
  /** Show the action as running: no button, and Escape and Enter close nothing. */
  readonly running?: true;
}

/** What the window drives the dialog with. */
export interface Dialog {
  readonly root: HTMLDialogElement;
  /** Show `content`, replacing what an open dialog holds, and move the focus into it. */
  readonly show: (content: DialogContent) => void;
  /** Close the dialog, whichever showing it holds. */
  readonly close: () => void;
}

/** The class of the dialog's element, and the beginning of every class inside it. */
const DIALOG_CLASS = 'dialog';

function part(tag: string, name: string, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = `${DIALOG_CLASS}__${name}`;
  element.textContent = text;
  return element;
}

function lineOf({ label, value }: DialogLine): HTMLElement {
  const line = part('div', 'line');
  line.append(part('span', 'label', label), ` ${value}`);
  return line;
}

/** What the dialog takes of a key: a plain Escape or Enter, which close it, an arrow, or nothing. */
function takenBy(event: KeyboardEvent): 'close' | 'arrow' | null {
  const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  if (plain && (event.key === 'Escape' || event.key === 'Enter')) {
    return 'close';
  }
  return event.key === 'ArrowUp' || event.key === 'ArrowDown' ? 'arrow' : null;
}

/**
 * Register the keys that are the dialog's own, while it is open: Escape and Enter close
 * it unless it is running, and are taken either way, and the arrows are withheld.
 */
function takeKeys(root: HTMLDialogElement, state: { readonly running: boolean }): void {
  document.addEventListener(
    'keydown',
    (event) => {
      const taken = root.open ? takenBy(event) : null;
      if (taken === null) {
        return;
      }
      if (taken === 'close' && !state.running) {
        root.close();
      }
      event.preventDefault();
    },
    true,
  );
}

/** Build the dialog, closed, and register the keys that are its own. */
export function createDialog(): Dialog {
  const root = document.createElement('dialog');
  root.className = DIALOG_CLASS;
  const title = part('h2', 'title');
  title.id = `${DIALOG_CLASS}-title`;
  root.setAttribute('aria-labelledby', title.id);
  const body = part('div', 'body');
  const close = part('button', 'close', 'Close') as HTMLButtonElement;
  close.type = 'button';
  const buttons = part('div', 'buttons');
  buttons.append(close);
  root.append(title, body, buttons);
  close.addEventListener('click', () => {
    root.close();
  });
  // The dialog holds nothing while it is closed, whichever way it was closed.
  // The event is queued, so a showing made right after a close is open again by then and is kept.
  root.addEventListener('close', () => {
    if (!root.open) {
      title.textContent = '';
      body.replaceChildren();
    }
  });
  const state = { running: false };
  takeKeys(root, state);
  return {
    root,
    close: (): void => {
      root.close();
    },
    show: (content): void => {
      state.running = content.running === true;
      buttons.hidden = state.running;
      title.textContent = content.title;
      body.replaceChildren(...content.lines.map(lineOf));
      if (content.text !== '') {
        body.append(part('div', 'text', content.text));
      }
      if (!root.open) {
        root.showModal();
      }
      if (!state.running) close.focus();
    },
  };
}
