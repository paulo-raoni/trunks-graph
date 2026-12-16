import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  choose,
  copiedOf,
  HEADS_COMMIT,
  labelOf,
  linesOf,
  MENU,
  ORDINARY,
  prepared,
  ROWS,
  rowOf,
  withWindow,
} from './context-menus-support';
import { ownFixture, removeOwnFixtures } from './support/fixtures';

/**
 * How the graph's context menu closes, its keys, and where it appears
 * (E05-M01-S01). What it lists and copies is `context-menus.spec.ts`'s.
 *
 * Window focus is lost by a `blur` event dispatched on the window, because the
 * suite's window is not guaranteed the focus a real loss would take away; the
 * listener is the one a real loss reaches. A scroll is a real wheel over a
 * repository of sixty commits, which scrolls.
 */

const SLOW_TEST_MS = 240_000;
/** What a box edge may differ from its exact place by, in pixels: the page reports sizes in binary fractions. */
const ROUNDING = 0.01;
const COMMIT_ENTRY = 'Copy Commit Hash to Clipboard';

test.afterEach(removeOwnFixtures);

/** Open the menu of the commit row of `subject`. */
async function openOn(page: Page, subject: string): Promise<void> {
  await rowOf(page, subject).locator('.row__subject').click({ button: 'right' });
  await expect(page.locator(MENU)).toBeVisible();
}

/** Open the details of the row of `subject` and wait until its files are listed. */
async function showDetails(page: Page, subject: string): Promise<void> {
  await rowOf(page, subject).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
}

test('Escape closes the menu and nothing else: an open Commit Details View stays open', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await showDetails(page, ORDINARY);
    await openOn(page, HEADS_COMMIT);
    await page.keyboard.press('Escape');
    await expect(page.locator(MENU)).toBeHidden();
    await expect(page.locator('.details')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.details')).toBeHidden();
  });
});

test('the menu closes on an entry, a click elsewhere, a right-click elsewhere and a lost focus', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    await openOn(page, ORDINARY);
    await choose(page, COMMIT_ENTRY);
    await expect(page.locator(MENU)).toBeHidden();
    await expect.poll(() => copiedOf(application)).toHaveLength(1);

    await openOn(page, ORDINARY);
    await rowOf(page, HEADS_COMMIT).locator('.row__subject').click();
    await expect(page.locator(MENU)).toBeHidden();
    await expect(page.locator('.details')).toBeVisible();

    await openOn(page, ORDINARY);
    await labelOf(page, 'topic').locator('.ref__name').click({ button: 'right' });
    expect(await linesOf(page)).toEqual([
      'Select in Branches Dropdown',
      '—',
      'Create Archive...',
      '—',
      'Copy Branch Name to Clipboard',
    ]);

    await page.locator('.row--uncommitted .row__subject').click({ button: 'right' });
    await expect(page.locator(MENU)).toBeHidden();
    await openOn(page, ORDINARY);
    await page.locator('.graph__head').click({ button: 'right' });
    await expect(page.locator(MENU)).toBeHidden();
    await expect(page.locator('.graph__menu')).toBeVisible();

    await openOn(page, ORDINARY);
    await page.evaluate(() => {
      (globalThis as unknown as { dispatchEvent(event: unknown): void }).dispatchEvent(
        new (globalThis as unknown as { Event: new (type: string) => unknown }).Event('blur'),
      );
    });
    await expect(page.locator(MENU)).toBeHidden();
    await expect(page.locator(`${MENU} > *`)).toHaveCount(0);
  });
});

test('a scroll of the graph closes the menu', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(ownFixture('linear', 'linear', 60), async (page) => {
    await page.locator(ROWS).nth(3).locator('.row__subject').click({ button: 'right' });
    await expect(page.locator(MENU)).toBeVisible();
    await page.locator('.graph__scroll').hover();
    await page.mouse.wheel(0, 200);
    await expect(page.locator(MENU)).toBeHidden();
  });
});

test('the arrows move the focus and stop at the ends; Enter and Space each choose once', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    await showDetails(page, ORDINARY);
    await openOn(page, HEADS_COMMIT);
    const items = page.locator(`${MENU} [role="menuitem"]`);
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(items.nth(0)).toBeFocused();
    // The open details did not move to another row.
    await expect(page.locator('.row--open .row__subject')).toHaveText(ORDINARY);
    await page.keyboard.press('Enter');
    await expect(page.locator(MENU)).toBeHidden();
    await expect.poll(() => copiedOf(application)).toHaveLength(1);

    await openOn(page, HEADS_COMMIT);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect(page.locator(MENU)).toBeHidden();
    await expect.poll(() => copiedOf(application)).toHaveLength(2);
    expect((await copiedOf(application))[1]).toBe(HEADS_COMMIT);
  });
});

/** A rectangle: where the menu is, or how large the window is. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The window's size from the origin, measured in the page. */
async function windowOf(page: Page): Promise<Box> {
  const size = await page.evaluate(() => {
    const scope = globalThis as unknown as { innerWidth: number; innerHeight: number };
    return { width: scope.innerWidth, height: scope.innerHeight };
  });
  return { x: 0, y: 0, ...size };
}

/** Right-click at `x`, `y`, which a row covers, and require the menu to lie inside the window with 4 pixels to spare. */
async function openAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.locator(MENU)).toBeVisible();
  const menu = await page.locator(MENU).boundingBox();
  const window = await windowOf(page);
  if (menu === null) throw new Error('the menu has no box');
  expect(menu.x).toBeGreaterThanOrEqual(4);
  expect(menu.y).toBeGreaterThanOrEqual(4);
  expect(menu.x + menu.width).toBeLessThanOrEqual(window.width - 4 + ROUNDING);
  expect(menu.y + menu.height).toBeLessThanOrEqual(window.height - 4 + ROUNDING);
  await page.keyboard.press('Escape');
  await expect(page.locator(MENU)).toBeHidden();
}

async function shrink(
  application: ElectronApplication,
  width: number,
  height: number,
): Promise<void> {
  await application.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size[0] ?? 0, size[1] ?? 0);
    },
    [width, height],
  );
}

test('a menu opened near the right, the bottom and the left edges lies wholly inside the window', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(ownFixture('linear', 'linear', 60), async (page, application) => {
    for (const [width, height] of [
      [1280, 800],
      [720, 420],
    ] as const) {
      await shrink(application, width, height);
      await expect.poll(async () => (await windowOf(page)).width).toBeLessThanOrEqual(width);
      const window = await windowOf(page);
      const right = window.width - 24;
      const bottom = window.height - 6;
      await openAt(page, right, bottom);
      await openAt(page, right, 200);
      await openAt(page, 2, bottom);
      await openAt(page, 2, 200);
    }
  });
});
