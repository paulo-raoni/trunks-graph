import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { COPY_REFUSED } from '../../src/web/snapshot-bridge';

import { FIRST, ROWS, served, withDemo } from './support/web-demo';
import { hashAt } from './support/web-snapshot';

/**
 * A commit's details in the browser build, and copying from it (E08-M01-S03).
 */

test.describe.configure({ timeout: 240_000 });

const demo = served();

const INFO = '.details__info';
const LINES = `${INFO} .details__line`;

async function openRow(page: Page, row: number): Promise<void> {
  await page.locator(ROWS).nth(row).click();
  await expect(page.locator(LINES).first()).toHaveText(`Commit: ${hashAt(row)}`);
}

/** Open the merge's details, follow a parent twice, read a parent outside the window, and close. */
async function followAndClose(page: Page): Promise<void> {
  await openRow(page, 0);
  await expect(page.locator(LINES)).toHaveText([
    `Commit: ${hashAt(0)}`,
    `Parents: ${hashAt(1)}, ${hashAt(2)}`,
    'Author: Ada',
    'Date: Tue Nov 14 2023 19:13:20 GMT-0300',
    `Address: https://example.invalid/commit/${hashAt(0)}`,
  ]);
  await expect(page.locator('.details__message')).toHaveText('merge the side line');
  await expect(page.locator(INFO)).not.toContainText(/[<>]|Committer/);

  await page.locator(`${INFO} a.details__link`, { hasText: hashAt(2) }).click();
  await expect(page.locator(LINES).first()).toHaveText(`Commit: ${hashAt(2)}`);
  await page.locator(`${INFO} a.details__link`, { hasText: hashAt(3) }).click();
  await expect(page.locator(LINES).first()).toHaveText(`Commit: ${hashAt(3)}`);
  await page.locator('.details__close').click();
  await expect(page.locator('.details')).toBeHidden();

  await openRow(page, 4);
  await expect(page.locator(LINES).nth(1)).toHaveText('Parents: not in this snapshot');
  await openRow(page, 5);
  await expect(page.locator(LINES).nth(1)).toHaveText('Parents: None');
  await page.keyboard.press('Escape');
  await expect(page.locator('.details')).toBeHidden();
}

test('details show what the snapshot holds, and a parent is followed', async () => {
  await withDemo(demo(), async ({ page }) => {
    await page.goto(demo().address());
    await followAndClose(page);
    await openRow(page, 0);
    const address = page.locator(`${INFO} a[target="_blank"]`);
    await expect(address).toHaveAttribute('href', `https://example.invalid/commit/${hashAt(0)}`);
    await expect(address).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.locator('.details__files')).toBeHidden();
    await expect(page.locator('.details__divider')).toBeHidden();
    await expect(page.locator('.details__tool:visible')).toHaveCount(0);
    // The area's columns: the graph, the fields and the close control, no empty one.
    const info = await page.locator(INFO).boundingBox();
    const controls = await page.locator('.details__controls').boundingBox();
    expect(Math.abs((info?.x ?? 0) + (info?.width ?? 0) - (controls?.x ?? 0))).toBeLessThan(1);
  });
});

test('details open, follow and close in a browser with no moveBefore', async () => {
  await withDemo(demo(), async ({ page }) => {
    await page.addInitScript(() => {
      const scope = globalThis as unknown as { Element: { prototype: { moveBefore?: unknown } } };
      delete scope.Element.prototype.moveBefore;
    });
    await page.goto(demo().address(`?open=${FIRST}`));
    expect(await page.evaluate("'moveBefore' in document.body")).toBe(false);
    await followAndClose(page);
  });
});

/** Choose `Copy Commit Hash to Clipboard` on the second row. */
async function copyHash(page: Page): Promise<void> {
  await page.locator(ROWS).nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy Commit Hash to Clipboard' }).click();
}

test('a copy reaches the clipboard, and a refused one is said with the graph still shown', async () => {
  await withDemo(demo(), async ({ application, page }) => {
    await page.goto(demo().address());
    const status = page.locator('.web-header__status');
    await copyHash(page);
    await expect
      .poll(() => application.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe(hashAt(1));
    await expect(status).toHaveText('');

    // A clipboard that refuses.
    await page.evaluate(() => {
      const { clipboard } = (globalThis as unknown as { navigator: { clipboard: object } })
        .navigator;
      Object.assign(clipboard, {
        writeText: (): Promise<never> => Promise.reject(new Error('refused')),
      });
    });
    await copyHash(page);
    await expect(status).toHaveText(COPY_REFUSED);
    await expect(page.locator(ROWS)).toHaveCount(6);
    await expect(page.locator('.failure')).toBeHidden();

    // A browser that gives the page no clipboard.
    await page.addInitScript(() => {
      const { navigator } = globalThis as unknown as { navigator: object };
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
    });
    await page.reload();
    await expect(status).toHaveText('');
    await copyHash(page);
    await expect(status).toHaveText(COPY_REFUSED);
    await expect(page.locator(ROWS)).toHaveCount(6);
  });
});
