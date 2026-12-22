import { diffNotesOf, diffRowsOf, FILE_ENCODINGS } from '../contracts/index';
import type {
  DiffRow,
  FileCompare,
  FileDiff,
  FileDiffRequest,
  FileDiffResponse,
  FileEncoding,
} from '../contracts/index';

import { LOADING_NOTE } from './details-area';

/**
 * The diff view's element (E04-M02-S05): a head, the notes a reply carries, and a
 * body that draws the rows of one file's diff.
 *
 * **One element for the whole view** (`docs/ADR-0002-architecture-and-performance.md`
 * decision 5), built when the graph view is mounted and rewritten at each opening.
 * It holds no rule: which rows a reply gives, which sentences it carries and what
 * the head says are `diffRowsOf`, `diffNotesOf` and `diffTitleOf` of
 * `src/contracts/diff-rows.ts`; where the view sits and when it opens and closes is
 * `./diff-open`. This module draws what it is handed.
 *
 * The body draws the rows inside its own height alone: a fixed pool of row
 * elements, moved and rewritten in place on the body's own scroll, as the files
 * pane does, so a diff of five thousand lines costs the elements twenty do. A burst
 * of scroll events costs one frame, a frame reads the body before it writes any
 * row, and nothing runs by timer. Like every row of this window it is built from
 * elements and `textContent`, so no path and no line is ever read as markup.
 *
 * **How the body knows its width without an element for each line:** the spacer
 * holds one empty-height element, the sizer, that carries the text of the line the
 * estimate below finds widest, in the rows' own font. The spacer is as wide as that
 * element, and every row is as wide as the spacer, so the body scrolls sideways as
 * far as the widest line reaches.
 */

/**
 * The head starts with the button that goes back to the graph (E01-M05-S02), then the
 * title, and then a select of the encoding the file's text is read in
 * (E04-M02-S07). The select only shows the
 * encoding of the opening and says when a person chose another: which one is kept for
 * the repository, and the file read again, are `./diff-open`'s.
 */

/** What the view calls to read a file's diff, and is handed the reply of. */
export type DiffListener = (request: FileDiffRequest) => Promise<FileDiffResponse>;

/** One row's height, in pixels: every row of the body is this high. */
export const DIFF_ROW_HEIGHT = 18;

/** Rows kept above and below the body's own height, written before they are revealed. */
export const DIFF_OVERSCAN = 6;

/** What the select's option says of each encoding: this project's own wording. */
const ENCODING_NAMES: Readonly<Record<FileEncoding, string>> = {
  'utf-8': 'UTF-8',
  'windows-1252': 'Western (Windows 1252)',
  'windows-1250': 'Central European (Windows 1250)',
  'windows-1251': 'Cyrillic (Windows 1251)',
  shift_jis: 'Japanese (Shift JIS)',
  gb18030: 'Chinese Simplified (GB 18030)',
  big5: 'Chinese Traditional (Big5)',
  'euc-kr': 'Korean (EUC-KR)',
};

/** The width of a tab, in characters: the stylesheet's `tab-size`. */
const TAB_SIZE = 4;

/** What a slot holds before it has been written: not a row, and not the hidden mark either. */
const UNSET = -2;

interface Slot {
  readonly root: HTMLElement;
  readonly old: HTMLElement;
  readonly added: HTMLElement;
  readonly sign: HTMLElement;
  readonly text: HTMLElement;
}

/** The view, as `./details-panel` and `./diff-open` hold and drive it. */
export interface DiffView {
  readonly root: HTMLElement;
  readonly close: HTMLButtonElement;
  /** The select of the encoding the file is read in; a change event says a person chose another. */
  readonly encoding: HTMLSelectElement;
  /** What the view is told by, set by the caller that reads a diff. */
  readonly on: { diff: DiffListener | null };
  /** Open the view on `title` and `encoding` saying that it is loading; the number says which opening this is. */
  readonly begin: (title: string, encoding: FileEncoding) => number;
  /** Whether opening `token` is the one the view is on: a reply to any other is stale. */
  readonly current: (token: number) => boolean;
  /** Draw a reply's notes and rows, as the request's `compare` says they are read. */
  readonly draw: (diff: FileDiff, compare: FileCompare) => void;
  /** Say `message` in place of the body. */
  readonly fail: (message: string) => void;
  /** Hide the view and make a reply still on its way stale. */
  readonly end: () => void;
}

interface Parts {
  readonly root: HTMLElement;
  readonly close: HTMLButtonElement;
  readonly encoding: HTMLSelectElement;
  readonly title: HTMLElement;
  readonly notes: HTMLElement;
  readonly body: HTMLElement;
  readonly message: HTMLElement;
  readonly spacer: HTMLElement;
  readonly sizer: HTMLElement;
}

interface State {
  token: number;
  rows: readonly DiffRow[];
  pool: Slot[];
  slotRows: Int32Array;
  frame: number | null;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  return made;
}

function createSlot(): Slot {
  const root = make('div', 'diff__row');
  const [old, added] = [make('span', 'diff__num'), make('span', 'diff__num')];
  const [sign, text] = [make('span', 'diff__sign'), make('span', 'diff__text')];
  root.append(old, added, sign, text);
  return { root, old, added, sign, text };
}

function buildParts(): Parts {
  const root = make('div', 'diff');
  const head = make('div', 'diff__head');
  const title = make('span', 'diff__title');
  const notes = make('div', 'diff__notes');
  const body = make('div', 'diff__body');
  const message = make('div', 'diff__message');
  const spacer = make('div', 'diff__spacer');
  const sizer = make('div', 'diff__sizer');
  const encoding = make('select', 'diff__encoding');
  encoding.title = 'Encoding';
  encoding.ariaLabel = 'Encoding';
  encoding.append(
    ...FILE_ENCODINGS.map((name) => {
      const option = make('option', 'diff__option');
      [option.value, option.textContent] = [name, ENCODING_NAMES[name]];
      return option;
    }),
  );
  const close = make('button', 'diff__close');
  close.type = 'button';
  const key = make('kbd', 'diff__key');
  key.textContent = 'Esc';
  close.append('← Back to graph', key);
  close.title = 'Back to graph (Esc)';
  close.ariaLabel = 'Back to graph';
  head.append(close, title, encoding);
  spacer.append(sizer);
  body.tabIndex = 0;
  body.append(message, spacer);
  root.append(head, notes, body);
  root.hidden = true;
  root.style.setProperty('--diff-row-height', `${String(DIFF_ROW_HEIGHT)}px`);
  return { root, close, encoding, title, notes, body, message, spacer, sizer };
}

/** The characters a monospace font draws two columns wide: East Asian text, wide forms, emoji. */
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦🌀-🫿𠀀-𿿽]/u;

/** How many characters wide `text` is drawn: a tab to the next stop, a wide character twice. */
function columnsOf(text: string): number {
  let columns = 0;
  for (const character of text) {
    if (character === '	') {
      columns += TAB_SIZE - (columns % TAB_SIZE);
    } else {
      columns += WIDE.test(character) ? 2 : 1;
    }
  }
  return columns;
}

/** The text of the widest row by {@link columnsOf}, or an empty string. */
function widest(rows: readonly DiffRow[]): string {
  let [best, width] = ['', -1];
  for (const row of rows) {
    const columns = columnsOf(row.text);
    if (columns > width) {
      [best, width] = [row.text, columns];
    }
  }
  return best;
}

function resizePool(parts: Parts, state: State, size: number): void {
  while (state.pool.length > size) {
    state.pool.pop()?.root.remove();
  }
  while (state.pool.length < size) {
    const made = createSlot();
    state.pool.push(made);
    parts.spacer.append(made.root);
  }
  state.slotRows = new Int32Array(size).fill(UNSET);
}

function writeSlot(made: Slot, row: DiffRow, index: number): void {
  made.root.className = `diff__row diff__row--${row.kind}`;
  made.root.style.transform = `translateY(${String(index * DIFF_ROW_HEIGHT)}px)`;
  made.old.textContent = row.oldNumber === null ? '' : String(row.oldNumber);
  made.added.textContent = row.newNumber === null ? '' : String(row.newNumber);
  made.sign.textContent = { hunk: '', context: '', added: '+', removed: '-' }[row.kind];
  made.text.textContent = row.text;
}

/** One frame: read the body's height and offset, then write the rows inside them. */
function paint(parts: Parts, state: State): void {
  state.frame = null;
  const [top, height] = [parts.body.scrollTop, parts.body.clientHeight];
  const size = height === 0 ? 0 : Math.ceil(height / DIFF_ROW_HEIGHT) + 2 * DIFF_OVERSCAN;
  if (state.pool.length !== size) {
    resizePool(parts, state, size);
  }
  const room = Math.max(0, state.rows.length - size);
  const wanted = Math.floor(top / DIFF_ROW_HEIGHT) - DIFF_OVERSCAN;
  const first = Math.min(room, Math.max(0, wanted));
  for (const [slot, made] of state.pool.entries()) {
    const offset = (slot - (first % size) + size) % size;
    const row = first + offset < state.rows.length ? first + offset : -1;
    if (state.slotRows[slot] === row) {
      continue;
    }
    state.slotRows[slot] = row;
    made.root.hidden = row < 0;
    const shown = state.rows[row];
    if (shown !== undefined) {
      writeSlot(made, shown, row);
    }
  }
}

function schedule(parts: Parts, state: State): void {
  state.frame ??= requestAnimationFrame(() => {
    paint(parts, state);
  });
}

/** Say `text` in place of the body's rows. */
function say(parts: Parts, state: State, text: string): void {
  state.rows = [];
  state.slotRows.fill(UNSET);
  parts.message.textContent = text;
  parts.message.hidden = false;
  parts.spacer.hidden = true;
  parts.notes.replaceChildren();
  parts.notes.hidden = true;
  schedule(parts, state);
}

/** Open the view on `title` and `encoding`, saying that it is loading, with the body at its top-left corner. */
function begin(parts: Parts, state: State, title: string, encoding: FileEncoding): number {
  state.token += 1;
  parts.title.textContent = title;
  parts.encoding.value = encoding;
  parts.root.hidden = false;
  parts.body.scrollTop = 0;
  parts.body.scrollLeft = 0;
  say(parts, state, LOADING_NOTE);
  parts.body.focus({ preventScroll: true });
  return state.token;
}

/** Draw a reply: its notes, and its rows in the body. */
function draw(parts: Parts, state: State, diff: FileDiff, compare: FileCompare): void {
  const notes = diffNotesOf(diff, compare);
  state.rows = diffRowsOf(diff, compare);
  state.slotRows.fill(UNSET);
  parts.notes.replaceChildren(
    ...notes.map((note) => {
      const made = make('div', 'diff__note');
      made.textContent = note;
      return made;
    }),
  );
  parts.notes.hidden = notes.length === 0;
  parts.message.hidden = true;
  parts.spacer.hidden = false;
  parts.spacer.style.height = `${String(state.rows.length * DIFF_ROW_HEIGHT)}px`;
  parts.sizer.textContent = widest(state.rows);
  parts.body.scrollTop = 0;
  parts.body.scrollLeft = 0;
  schedule(parts, state);
}

/** Build the view, hidden, with no diff in it. */
export function createDiffView(): DiffView {
  const parts = buildParts();
  const state: State = {
    token: 0,
    rows: [],
    pool: [],
    slotRows: new Int32Array(0),
    frame: null,
  };
  const again = (): void => {
    schedule(parts, state);
  };
  parts.body.addEventListener('scroll', again, { passive: true });
  new ResizeObserver(again).observe(parts.body);
  return {
    root: parts.root,
    close: parts.close,
    encoding: parts.encoding,
    on: { diff: null },
    begin: (title: string, encoding: FileEncoding): number => begin(parts, state, title, encoding),
    current: (token: number): boolean => token === state.token && !parts.root.hidden,
    draw: (diff: FileDiff, compare: FileCompare): void => {
      draw(parts, state, diff, compare);
    },
    fail: (message: string): void => {
      say(parts, state, message);
    },
    end: (): void => {
      state.token += 1;
      parts.root.hidden = true;
    },
  };
}
