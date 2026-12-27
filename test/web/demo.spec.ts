import { expect, test as base } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { serve } from './server';
import type { Site } from './server';
import { commitAt, folder, shipped } from './snapshot';
import type { Commit, Snapshot } from './snapshot';

/**
 * The built demo in a browser, under the path its Pages address has
 * (E08-M01-S04). Every expected value is read from the snapshot in the folder.
 *
 * After every case no request went to another host, none was answered with an
 * error and the console holds none.
 */

const test = base.extend<{ sound: undefined }, { site: Site }>({
  site: [
    // eslint-disable-next-line no-empty-pattern -- Playwright asks a fixture for a pattern.
    async ({}, use) => {
      const site = await serve(folder);
      await use(site);
      await site.close();
    },
    { scope: 'worker' },
  ],
  sound: [
    async ({ context, site }, use) => {
      const elsewhere: string[] = [];
      const failed: string[] = [];
      const errors: string[] = [];
      await context.route('**/*', async (route) => {
        const { protocol, origin, href } = new URL(route.request().url());
        if (protocol.startsWith('http') && origin !== site.origin) {
          elsewhere.push(href);
          await route.abort();
        } else {
          await route.continue();
        }
      });
      context.on('response', (response) => {
        if (response.status() >= 400) failed.push(`${String(response.status())} ${response.url()}`);
      });
      context.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      context.on('weberror', (error) => errors.push(String(error.error())));
      await use(undefined);
      expect(elsewhere, 'requests to another host').toEqual([]);
      expect(failed, 'requests answered with an error').toEqual([]);
      expect(errors, 'errors in the console').toEqual([]);
    },
    { auto: true },
  ],
});

const ROWS = '.row:not([hidden])';
const LINES = '.details__info .details__line';

/** The row of `commit`, told by the abbreviated hash of its last column. */
function rowOf(page: Page, commit: Commit): Locator {
  return page
    .locator(ROWS)
    .filter({ has: page.locator('.row__hash', { hasText: commit.h.slice(0, 8) }) });
}

/** Whether the graph's canvas holds any drawn pixel. */
async function drawn(page: Page): Promise<boolean> {
  return page.locator('.graph__canvas').evaluate((element) => {
    const canvas = element as unknown as {
      readonly width: number;
      readonly height: number;
      readonly getContext: (kind: string) => {
        getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray };
      };
    };
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return data.some((value, at) => at % 4 === 3 && value > 0);
  });
}

/** How many rows the table makes room for: its spacer's height in rows. */
async function roomFor(page: Page): Promise<number> {
  const row = await page.locator(ROWS).first().boundingBox();
  const spacer = await page.locator('.graph__spacer').boundingBox();
  return Math.round((spacer?.height ?? 0) / (row?.height ?? 1));
}

test('the page draws the snapshot it ships', async ({ page, site }) => {
  const snapshot = shipped();
  const first = commitAt(snapshot, 0);
  await page.goto(site.address);
  await expect(rowOf(page, first).locator('.row__subject')).toHaveText(first.s);
  await expect(page.locator(ROWS).first().locator('.row__hash')).toHaveText(first.h.slice(0, 8));
  expect(await roomFor(page)).toBe(snapshot.commits.length);
  await expect.poll(() => drawn(page)).toBe(true);
});

test("scrolling to the end reaches the file's last commit", async ({ page, site }) => {
  const last = commitAt(shipped(), -1);
  await page.goto(site.address);
  await expect(page.locator(ROWS).first()).toBeVisible();
  await page.locator('.graph__scroll').evaluate((element) => {
    const scroller = element as unknown as { scrollTop: number; readonly scrollHeight: number };
    scroller.scrollTop = scroller.scrollHeight;
  });
  await expect(rowOf(page, last)).toBeInViewport();
  await expect(rowOf(page, last).locator('.row__subject')).toHaveText(last.s);
});

/** Hold the open details to `commit` as the snapshot says it. */
async function detailsAre(page: Page, snapshot: Snapshot, commit: Commit): Promise<void> {
  await expect(page.locator(LINES).first()).toHaveText(`Commit: ${commit.h}`);
  await expect(page.locator(LINES).filter({ hasText: 'Author:' })).toHaveText(
    `Author: ${snapshot.authors[commit.a] ?? ''}`,
  );
  // The page spells the date in the author's own offset; read back, it is the file's moment.
  const date = await page.locator(LINES).filter({ hasText: 'Date:' }).innerText();
  const spelt = date.replace(/^Date:\s*/, '');
  expect(Date.parse(spelt)).toBe(commit.t * 1000);
  const offset = /GMT([+-])(\d\d)(\d\d)$/.exec(spelt);
  const sign = offset?.[1] === '-' ? -1 : 1;
  expect(sign * (Number(offset?.[2]) * 60 + Number(offset?.[3]))).toBe(commit.z ?? 0);
  await expect(page.locator('.details__message')).toHaveText(commit.s);
}

/** The details' link is to the commit's address on GitHub. */
async function linksTo(page: Page, snapshot: Snapshot, commit: Commit): Promise<void> {
  const address = snapshot.repository.commitUrl.replace('{hash}', commit.h);
  expect(new URL(address).origin).toBe('https://github.com');
  await expect(page.locator('.details__info a[target="_blank"]')).toHaveAttribute('href', address);
}

test('a commit opens with a click and the arrows move on', async ({ page, site }) => {
  const snapshot = shipped();
  const [opened, next] = [commitAt(snapshot, 0), commitAt(snapshot, 1)];
  await page.goto(site.address);
  await rowOf(page, opened).locator('.row__date').click();
  await detailsAre(page, snapshot, opened);
  await linksTo(page, snapshot, opened);
  await page.keyboard.press('ArrowDown');
  await detailsAre(page, snapshot, next);
  await linksTo(page, snapshot, next);
  await page.keyboard.press('ArrowUp');
  await detailsAre(page, snapshot, opened);
});

test('a snapshot the folder does not hold is a failure and no graph', async ({ page, site }) => {
  await page.goto(`${site.address}?open=no-such-snapshot`);
  await expect(page.locator('.failure__message')).toContainText('no-such-snapshot');
  await expect(page.locator(ROWS)).toHaveCount(0);
  await expect(page.locator('.graph')).toBeHidden();
});

const HEAD = '.graph__head';

/** The headings of the table's five columns, by what each says. */
function headingOf(page: Page, column: string): Locator {
  return page.locator(`${HEAD} .graph__heading--${column}`);
}

/** Hold the head to the columns of `shown`, and none of `hidden`. */
async function headHolds(page: Page, shown: string[], hidden: string[]): Promise<void> {
  await expect(page.locator(ROWS).first()).toBeVisible();
  for (const column of shown) await expect(headingOf(page, column)).toBeVisible();
  for (const column of hidden) await expect(headingOf(page, column)).toBeHidden();
}

const EVERY_COLUMN = ['graph', 'description', 'date', 'author', 'commit'];

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the table leaves out Author and Commit, and the details say both', async ({
    page,
    site,
  }) => {
    const snapshot = shipped();
    const opened = commitAt(snapshot, 1);
    await page.goto(site.address);
    await headHolds(page, ['graph', 'description', 'date'], ['author', 'commit']);
    await rowOf(page, opened).locator('.row__date').tap();
    await detailsAre(page, snapshot, opened);
  });
});

/** The dates of the rows drawn whose text, with its padding, is wider than its cell. */
async function cutDates(page: Page): Promise<string[]> {
  return page.locator(`${ROWS} .row__date`).evaluateAll((elements) => {
    interface Cell {
      readonly textContent: string;
      readonly getBoundingClientRect: () => { readonly width: number };
    }
    interface Range {
      readonly selectNodeContents: (node: Cell) => void;
      readonly getBoundingClientRect: () => { readonly width: number };
    }
    const scope = globalThis as unknown as {
      readonly document: { readonly createRange: () => Range };
      readonly getComputedStyle: (element: Cell) => {
        readonly paddingLeft: string;
        readonly paddingRight: string;
      };
    };
    const cells = elements as unknown as Cell[];
    const cut: string[] = [];
    for (const cell of cells) {
      const range = scope.document.createRange();
      range.selectNodeContents(cell);
      const style = scope.getComputedStyle(cell);
      const needed =
        range.getBoundingClientRect().width +
        Number.parseFloat(style.paddingLeft) +
        Number.parseFloat(style.paddingRight);
      if (needed > cell.getBoundingClientRect().width) cut.push(cell.textContent);
    }
    return cut;
  });
}

test('a narrow page cuts no date', async ({ page, site }) => {
  await page.setViewportSize({ width: 600, height: 844 });
  await page.goto(site.address);
  await expect(page.locator(ROWS).first()).toBeVisible();
  expect(await cutDates(page)).toEqual([]);
});

test('Author and Commit are left out under 720 pixels wide and no wider', async ({
  page,
  site,
}) => {
  await page.setViewportSize({ width: 719, height: 844 });
  await page.goto(site.address);
  await headHolds(page, ['graph', 'description', 'date'], ['author', 'commit']);
  await page.setViewportSize({ width: 720, height: 844 });
  await page.reload();
  await headHolds(page, EVERY_COLUMN, []);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await headHolds(page, EVERY_COLUMN, []);
});
