import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { FIRST, ROWS, SECOND, served, withDemo } from './support/web-demo';
import { COMMITS } from './support/web-snapshot';

/**
 * The browser build draws the snapshot its address names (E08-M01-S03), and says
 * what it could not open. The folder is built by `scripts/web.js` and served under
 * a path by the case's own server (`./support/web-demo.ts`).
 */

test.describe.configure({ timeout: 240_000 });

const demo = served();

const FAILURE = '.failure__message';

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

test('with no name in the address the default is named there and its page is drawn', async () => {
  await withDemo(demo(), async ({ page }) => {
    await page.goto(demo().address());
    await expect(page.locator(`${ROWS} .row__subject`)).toHaveText(
      COMMITS.map(({ subject }) => subject),
    );
    expect(page.url()).toBe(demo().address(`?open=${FIRST}`));
    await expect(page.locator(`${ROWS} .ref__name`)).toHaveText(
      ['main', 'origin/HEAD', 'origin/main', 'side', 'v1'],
      {
        useInnerText: false,
      },
    );
    await expect(page.locator('.bar__path')).toHaveText(FIRST);
    await expect.poll(() => drawn(page)).toBe(true);
    // Older commits exist, and nothing can load them.
    await expect(page.locator('.graph__more')).toBeHidden();
    await expect(page.locator('.web-header__snapshots a')).toHaveText([FIRST, SECOND]);
    await expect(page.locator('.web-header__snapshots [aria-current="page"]')).toHaveText(FIRST);

    await page.locator('.web-header__snapshots a', { hasText: SECOND }).click();
    await expect(page.locator(`${ROWS} .row__subject`)).toHaveText([
      'the only commit of the second',
    ]);
    await expect(page.locator('.web-header__snapshots [aria-current="page"]')).toHaveText(SECOND);
  });
});

test('the snapshot the address names is drawn', async () => {
  await withDemo(demo(), async ({ page }) => {
    await page.goto(demo().address(`?open=${SECOND}`));
    await expect(page.locator(`${ROWS} .row__subject`)).toHaveText([
      'the only commit of the second',
    ]);
    expect(demo().requests.at(-1)).toContain(`snapshots/${SECOND}.json`);
  });
});

test('a name the build does not ship is said and never asked for', async () => {
  await withDemo(demo(), async ({ page }) => {
    for (const name of ['gamma', '../alpha']) {
      await page.goto(demo().address(`?open=${encodeURIComponent(name)}`));
      await expect(page.locator(FAILURE)).toHaveText(`This demo has no snapshot named "${name}".`);
    }
    expect(demo().requests.filter((path) => /gamma|\.\.|%2/.test(path))).toEqual([]);
  });
});

test('a broken file and a missing one are said', async () => {
  const file = join(demo().folder, 'snapshots', `${SECOND}.json`);
  const whole = readFileSync(file);
  try {
    await withDemo(demo(), async ({ page, expected }) => {
      writeFileSync(file, '{"schemaVersion":1');
      await page.goto(demo().address(`?open=${SECOND}`));
      await expect(page.locator(FAILURE)).toHaveText(`The snapshot "${SECOND}" is not JSON.`);
      await expect(page.locator(ROWS)).toHaveCount(0);

      rmSync(file);
      expected.push(/status of 404/);
      await page.reload();
      await expect(page.locator(FAILURE)).toHaveText(
        `The snapshot "${SECOND}" could not be fetched: the server answered 404.`,
      );
    });
  } finally {
    writeFileSync(file, whole);
  }
});

test('Cancel and Escape end the wait for a slow snapshot, and nothing is drawn', async () => {
  let release = (): void => undefined;
  demo().held.set(
    `${FIRST}.json`,
    new Promise<void>((settle) => {
      release = settle;
    }),
  );
  try {
    await withDemo(demo(), async ({ page }) => {
      const notice = page.locator('.opening');
      for (const cancel of [
        () => page.locator('.opening__cancel').click(),
        () => page.keyboard.press('Escape'),
      ]) {
        await page.goto(demo().address(`?open=${FIRST}`));
        await expect(notice).toBeVisible();
        await cancel();
        await expect(notice).toBeHidden();
        await expect(page.locator('.empty-state')).toBeVisible();
        await expect(page.locator('.failure')).toBeHidden();
      }
      release();
      await expect(page.locator(ROWS)).toHaveCount(0);
    });
  } finally {
    release();
    demo().held.clear();
  }
});
