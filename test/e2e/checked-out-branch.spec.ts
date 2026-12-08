import { execFileSync } from 'node:child_process';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { ROW_HEIGHT } from '../../src/ui/geometry';
import { laneColour } from '../../src/ui/palette';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * The checked-out branch and HEAD's row in the built application
 * (E01-M02-S02): the checked-out branch's name in bold, and one small hollow
 * circle before the labels of HEAD's commit's row, in that row's lane colour,
 * outside every label.
 *
 * **Three repositories, three shapes of HEAD.** `details` has a branch checked
 * out and a dirty working tree, so the uncommitted row sits above HEAD's row.
 * `detached-head` has HEAD on no branch and a clean tree, so no label is bold
 * and the mark is on HEAD's commit alone. `chaos` has HEAD's commit well below
 * the first screen, so the case has to scroll to it, which also shows that a
 * pool element that moved away from HEAD's row no longer carries the mark.
 *
 * What the row model decides from the page is held without a window by
 * `graph-table.spec.ts`; this holds what only the window shows.
 */

const MARK = '.row__head-mark:not([hidden])';
const ROWS = '.row:not([hidden])';

/** Long enough for the chaos repository to be built on the first use. */
const SLOW_TEST_MS = 240_000;

/** The chaos row where HEAD stands is the 113th commit; this scrolls to just above it. */
const CHAOS_SCROLL_ROWS = 90;

const git = (repository: string, ...args: string[]): string =>
  execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8' }).trim();

/** The exit status of `git symbolic-ref -q HEAD`, which is 1 when HEAD is detached. */
function symbolicRefStatus(repository: string): number {
  try {
    git(repository, 'symbolic-ref', '-q', 'HEAD');
    return 0;
  } catch (failure) {
    return (failure as { status?: number }).status ?? -1;
  }
}

/** `#rrggbb` as the `rgb(r, g, b)` the browser reports a colour in. */
function cssRgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => String(Number.parseInt(hex.slice(at, at + 2), 16)));
  return `rgb(${r ?? ''}, ${g ?? ''}, ${b ?? ''})`;
}

/** Launch on `repository`, wait for a row, run `body`, close. */
async function withWindow(repository: string, body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  });
}

/** Set the table's scroll offset, as `chaos.spec.ts` does, without a DOM library in this file. */
async function scrollTo(page: Page, offset: number): Promise<void> {
  await page.locator('.graph__scroll').evaluate((each, top) => {
    (each as unknown as { scrollTop: number }).scrollTop = top;
  }, offset);
}

test('the checked-out branch is bold, and HEAD alone shows the mark, below the uncommitted row', async () => {
  const repository = fixture('details', 'script', 6);
  expect(git(repository, 'symbolic-ref', '-q', 'HEAD')).toBe('refs/heads/main');
  await withWindow(repository, async (page) => {
    const main = page.locator('.ref', { hasText: 'main' });
    await expect(main).toHaveText('main');
    await expect(main).toHaveCSS('font-weight', '700');
    await expect(page.locator('.ref', { hasText: 'side' })).toHaveCSS('font-weight', '400');
    await expect(page.locator(MARK)).toHaveCount(1);
    const marked = page.locator(`${ROWS}:has(${MARK})`);
    await expect(marked.locator('.ref--checked-out')).toHaveText('main');
    await expect(page.locator('.row--uncommitted .row__head-mark')).toBeHidden();
    await expect(page.locator('.row--uncommitted')).toHaveCount(1);
    const colour = cssRgb(laneColour(0));
    await expect(page.locator(MARK)).toHaveCSS('border-top-color', colour);
    await expect(main.locator('.ref__icon')).toHaveCSS('background-color', colour);
    await expect(page.locator(MARK)).toHaveCSS('border-top-style', 'solid');
    await expect(page.locator(MARK)).toHaveText('');
    await expect(page.locator(MARK)).toHaveAttribute('aria-hidden', 'true');
    const [mark, label] = [await page.locator(MARK).boundingBox(), await main.boundingBox()];
    expect((mark?.x ?? 1e9) + (mark?.width ?? 0)).toBeLessThanOrEqual(label?.x ?? 0);
    await expect(page.locator('.ref .row__head-mark')).toHaveCount(0);
  });
});

test('a detached HEAD has no bold label and the mark on its commit', async () => {
  const repository = fixture('detached-head', 'detached-head', 3);
  expect(symbolicRefStatus(repository)).toBe(1);
  const head = git(repository, 'rev-parse', 'HEAD').slice(0, 8);
  await withWindow(repository, async (page) => {
    await expect(page.locator('.row--uncommitted')).toHaveCount(0);
    await expect(page.locator(MARK)).toHaveCount(1);
    await expect(page.locator(`${ROWS}:has(${MARK}) .row__hash`)).toHaveText(head);
    const labels = page.locator('.ref');
    for (const label of await labels.all()) {
      await expect(label).toHaveCSS('font-weight', '400');
    }
    await expect(page.locator('.ref--checked-out')).toHaveCount(0);
  });
});

test('HEAD far below the first screen: one mark, on its row, wherever the pool holds it', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = fixture('chaos', 'chaos', 3000);
  expect(git(repository, 'symbolic-ref', '-q', 'HEAD')).toBe('refs/heads/wip/current');
  const head = git(repository, 'rev-parse', 'HEAD').slice(0, 8);
  await withWindow(repository, async (page) => {
    await expect(page.locator(MARK)).toHaveCount(0);
    await scrollTo(page, CHAOS_SCROLL_ROWS * ROW_HEIGHT);
    await expect(page.locator('.ref--checked-out')).toHaveText('wip/current');
    await expect(page.locator('.ref--checked-out')).toHaveCSS('font-weight', '700');
    await expect(page.locator(MARK)).toHaveCount(1);
    await expect(page.locator(`${ROWS}:has(${MARK}) .row__hash`)).toHaveText(head);
    await expect(page.locator(`${ROWS}:has(${MARK}) .ref--checked-out`)).toHaveText('wip/current');
    await scrollTo(page, 0);
    await expect(page.locator(MARK)).toHaveCount(0);
    await scrollTo(page, CHAOS_SCROLL_ROWS * ROW_HEIGHT);
    await expect(page.locator(MARK)).toHaveCount(1);
  });
});

test('a press on the mark toggles the row details as a press on the description does', async () => {
  const repository = fixture('details', 'script', 6);
  await withWindow(repository, async (page) => {
    await expect(page.locator('.details')).toBeHidden();
    await page.locator(MARK).click();
    await expect(page.locator('.details')).toBeVisible();
    await expect(page.locator('.row--open .row__head-mark')).toBeVisible();
    await page.locator(MARK).click();
    await expect(page.locator('.details')).toBeHidden();
  });
});
