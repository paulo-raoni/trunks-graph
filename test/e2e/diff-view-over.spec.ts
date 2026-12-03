import { expect, test } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';

import { CHANNELS } from '../../src/contracts/index';
import { fixture, withOwnProfile } from './support/fixtures';

/**
 * Click the middle of a row's name with the real pointer. Playwright's own click
 * waited thirty seconds in the continuous-integration runner for a name it called
 * not visible (a row below the first, the first click after the list view was
 * chosen), though the name had a box, was `visible` to the style and
 * `checkVisibility()`, and was in the pane: measured from the page there, five
 * runs on 2026-12-03. The pointer goes to the box, so the click is held to land
 * on the row by what the case asserts after it.
 */
async function clickName(page: Page, name: Locator): Promise<void> {
  await expect.poll(async () => (await name.boundingBox())?.width ?? 0).toBeGreaterThan(0);
  const box = await name.boundingBox();
  if (box === null) throw new Error('the name has no box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * What lies over the diff view (E04-M02-S05): the notice of a repository opening, a veil at
 * `z-index: 3` over the whole stage, and the files menu, at `z-index: 10`. The view is at 1,
 * so both are over it: a hit at a point of the view that the notice or the menu covers lands
 * in the notice or the menu, never in the view.
 *
 * Only the options menu, which is that menu, reaches the view: in a window of the least
 * height (the case asks for 250, and the window keeps 355 pixels of page) it is taller than
 * the room below the view, and the window keeps it inside itself. A menu of a file's row is
 * 73 pixels tall and the panel and its pane are never shorter than 120 below the view, so
 * that one was measured never to reach it (the lane's slice document).
 *
 * The open is held by the main process as `opening-notice.spec.ts` holds it, by the table of
 * handlers `ipcMain` keeps, which is not a public part of Electron.
 */

const TWO_PEOPLE = 'rename, delete, add and modify, by two people';

/** Open the commit by two people in the list view of its files, and show a diff. */
async function showDiff(page: Page, subject = TWO_PEOPLE, file = 'renamed.txt'): Promise<void> {
  await page.locator('.row', { hasText: subject }).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await page.locator('.details:not([hidden]) button[title="File List View"]').click();
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
  await clickName(
    page,
    page.locator('.files__row:not([hidden]) .files__name', { hasText: file }).first(),
  );
  await expect(page.locator('.diff__title')).toContainText(file);
  await expect(page.locator('.diff__row:not([hidden])').first()).toBeVisible();
}

/** Runs in the page: the selector of what `closest` finds from the element at `[x, y]`, or `''`. */
function hitAt(point: { x: number; y: number; among: string[] }): string {
  const scope = globalThis as unknown as {
    document: {
      elementFromPoint: (x: number, y: number) => { closest: (at: string) => unknown } | null;
    };
  };
  const found = scope.document.elementFromPoint(point.x, point.y);
  return (
    point.among.find((at) => found?.closest(at) !== null && found?.closest(at) !== undefined) ?? ''
  );
}

/** Runs in the main process: hold the open's reply until `releaseOpens` is called. */
function holdOpens(electronModule: { ipcMain: unknown }, channel: string): void {
  type Handler = (...args: unknown[]) => Promise<unknown>;
  const handlers = (electronModule.ipcMain as { _invokeHandlers?: unknown })._invokeHandlers;
  const original =
    handlers instanceof Map ? (handlers.get(channel) as Handler | undefined) : undefined;
  if (!(handlers instanceof Map) || original === undefined) {
    throw new Error(
      'ipcMain no longer keeps its handlers in _invokeHandlers: this case cannot hold a reply',
    );
  }
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  Object.assign(globalThis, { releaseOpens: release });
  handlers.set(channel, async (...args: unknown[]) => {
    const reply = await original(...args);
    await released;
    return reply;
  });
}

/** Answer the folder dialog with `chosen`, in the main process, where it runs. */
async function answerTheDialog(application: ElectronApplication, chosen: string): Promise<void> {
  await application.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, chosen);
}

test('the notice of an opening is over the view, and cancelling it leaves the view shown', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await showDiff(page);
    const box = await page.locator('.diff__body').boundingBox();
    if (box === null) throw new Error('the view has no body');
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(await page.evaluate(hitAt, { ...point, among: ['.opening', '.diff'] })).toBe('.diff');
    await application.evaluate(holdOpens, CHANNELS.openRepository);
    await answerTheDialog(application, fixture('linear', 'linear', 5));
    await page.locator('.bar__open').click();
    await expect(page.locator('.opening')).toBeVisible();
    expect(await page.evaluate(hitAt, { ...point, among: ['.opening', '.diff'] })).toBe('.opening');
    const close = await page.locator('.diff__close').boundingBox();
    if (close === null) throw new Error('the view has no close button');
    const at = { x: close.x + close.width / 2, y: close.y + close.height / 2 };
    expect(await page.evaluate(hitAt, { ...at, among: ['.opening', '.diff'] })).toBe('.opening');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.opening')).toBeHidden();
    await expect(page.locator('.diff:not([hidden])')).toHaveCount(1);
    expect(await page.evaluate(hitAt, { ...point, among: ['.opening', '.diff'] })).toBe('.diff');
    await application.evaluate(() => {
      (globalThis as unknown as { releaseOpens: () => void }).releaseOpens();
    });
  });
});

test('the options menu is over the view where it reaches it, and each line is the one hit', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(1000, 250);
    });
    await showDiff(page);
    await page.locator('.details:not([hidden]) button[title="Options"]').click();
    const menu = page.locator('.files__menu');
    await expect(menu).toBeVisible();
    const view = await page.locator('.diff').boundingBox();
    const shown = await menu.boundingBox();
    if (view === null || shown === null) throw new Error('the view or the menu has no box');
    // The case holds something only where the menu reaches the view.
    expect(shown.y).toBeLessThan(view.y + view.height);
    const lines = menu.locator('> *');
    const count = await lines.count();
    expect(count).toBeGreaterThan(0);
    for (let at = 0; at < count; at += 1) {
      const line = await lines.nth(at).boundingBox();
      if (line === null) throw new Error('a line has no box');
      const point = { x: line.x + line.width / 2, y: line.y + line.height / 2 };
      expect(
        await page.evaluate(hitAt, { ...point, among: ['.files__menu', '.diff'] }),
        `line ${String(at)}`,
      ).toBe('.files__menu');
    }
  });
});
