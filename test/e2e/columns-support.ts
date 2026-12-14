import { expect } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';

/**
 * What the two column cases share (E01-M02-S09): reading the boxes of the head and
 * of the rows, setting the window's size, the head's menu and a drag of a divider.
 * Boxes are read in the page, by scripts run as strings, because
 * `tsconfig.node.json` has no DOM library.
 */

export const ROWS = '.row:not([hidden])';

/** The five columns, left to right, with the cell each is in a row. */
export const COLUMNS = ['graph', 'description', 'date', 'author', 'commit'] as const;
export type Column = (typeof COLUMNS)[number];
const ROW_CELLS = ['.row__graph', '.row__description', '.row__date', '.row__author', '.row__hash'];

/** `[left, width]` of a cell. */
export type Box = readonly [number, number];

/** Every heading's box, then every row on screen's five cell boxes. */
export interface Boxes {
  readonly head: Box[];
  readonly rows: Box[][];
}

/** Read the boxes of the head and of every row on screen. */
export function boxes(page: Page): Promise<Boxes> {
  return page.evaluate<Boxes>(`(() => {
    const box = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.width]; };
    const head = Array.from(document.querySelectorAll('.graph__head > .row__cell'), box);
    const rows = Array.from(document.querySelectorAll(${JSON.stringify(ROWS)}), (row) =>
      ${JSON.stringify(ROW_CELLS)}.map((s) => box(row.querySelector(s))));
    return { head, rows };
  })()`);
}

/** The width of each column's heading, by column. */
export async function widths(page: Page): Promise<Record<Column, number>> {
  const { head } = await boxes(page);
  const at = (index: number): number => head[index]?.[1] ?? Number.NaN;
  return { graph: at(0), description: at(1), date: at(2), author: at(3), commit: at(4) };
}

/** Whether every row on screen has the head's boxes, to a hundredth of a pixel. */
export async function rowsMatchHead(page: Page): Promise<boolean> {
  const { head, rows } = await boxes(page);
  const near = (a: number | undefined, b: number | undefined): boolean =>
    Math.abs((a ?? Number.NaN) - (b ?? Number.NaN)) < 0.01;
  return (
    rows.length > 0 &&
    rows.every((row) =>
      row.every((box, index) => near(box[0], head[index]?.[0]) && near(box[1], head[index]?.[1])),
    )
  );
}

/** Wait until two animation frames and a moment have gone by, so that a frame asked for has been drawn. */
export async function frames(page: Page): Promise<void> {
  await page.evaluate(
    `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(0))))`,
  );
  await page.waitForTimeout(120);
}

/** Set the window's size and wait until the scrolling element's width stops changing. */
export async function setWindow(
  application: ElectronApplication,
  page: Page,
  width: number,
  height: number,
): Promise<void> {
  await application.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setSize(size[0] ?? 0, size[1] ?? 0);
    },
    [width, height],
  );
  const read = (): Promise<number> =>
    page.evaluate<number>(`document.querySelector('.graph__scroll').clientWidth`);
  let last = -1;
  await expect
    .poll(async () => {
      const now = await read();
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  await frames(page);
}

/** The head's menu. */
export const menu = (page: Page): Locator => page.locator('.graph__menu');

/** The entry of the head's menu that says `label`. */
export const entry = (page: Page, label: string): Locator =>
  menu(page)
    .locator('.files__menu-item')
    .filter({ has: page.getByText(label, { exact: true }) });

/** Right-click `column`'s heading, and answer the point clicked. */
export async function openMenu(page: Page, column: Column): Promise<{ x: number; y: number }> {
  const heading = page.locator(`.graph__heading--${column}`);
  const box = await heading.boundingBox();
  if (box === null) throw new Error(`the ${column} heading has no box`);
  const point = { x: box.x + Math.min(box.width / 2, 20), y: box.y + box.height / 2 };
  await page.mouse.click(point.x, point.y, { button: 'right' });
  await expect(menu(page)).toBeVisible();
  return point;
}

/** Choose `label` in the head's menu, which closes it. */
export async function choose(page: Page, column: Column, label: string): Promise<void> {
  await openMenu(page, column);
  await entry(page, label).click();
  await expect(menu(page)).toBeHidden();
  await frames(page);
}

/** The centre of `column`'s divider. */
async function dividerCentre(page: Page, column: Column): Promise<{ x: number; y: number }> {
  const box = await page.locator(`.graph__divider--${column}`).boundingBox();
  if (box === null) throw new Error(`the ${column} divider is not displayed`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drag `column`'s divider by `delta` pixels to the right (negative to the left), in steps, and let go. */
export async function drag(page: Page, column: Column, delta: number): Promise<void> {
  const from = await dividerCentre(page, column);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 5; step += 1) {
    await page.mouse.move(from.x + (delta * step) / 5, from.y);
  }
  await page.mouse.up();
  await frames(page);
}

/** The number of timers and frames asked for since `install`, which counts them from the call on. */
export async function installCounters(page: Page): Promise<void> {
  await page.evaluate(`(() => {
    const scope = window;
    scope.__asked = { frames: 0, timers: 0 };
    const frame = scope.requestAnimationFrame.bind(scope);
    scope.requestAnimationFrame = (callback) => { scope.__asked.frames += 1; return frame(callback); };
    const timer = scope.setTimeout.bind(scope);
    scope.setTimeout = (...args) => { scope.__asked.timers += 1; return timer(...args); };
  })()`);
}

/** What `installCounters` counted. */
export function counted(page: Page): Promise<{ frames: number; timers: number }> {
  return page.evaluate<{ frames: number; timers: number }>(`window.__asked`);
}
