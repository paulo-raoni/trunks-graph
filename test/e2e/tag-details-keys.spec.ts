import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  choose,
  git,
  labelOf,
  ORDINARY,
  prepared,
  rowOf,
  withWindow,
} from './context-menus-support';
import { removeOwnFixtures } from './support/fixtures';

/**
 * How the window's dialog closes, what it takes from the keyboard and the pointer, and
 * where it lies (E05-M01-S03), shown with the annotated tag's details. What it holds is
 * `tag-details.spec.ts`'s.
 */

const SLOW_TEST_MS = 240_000;
const DIALOG = '.dialog';
const DETAILS = '.details';

test.afterEach(removeOwnFixtures);

/** Open the details of the row of `subject` and wait until its files are listed. */
async function showDetails(page: Page, subject: string): Promise<void> {
  await rowOf(page, subject).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
}

/** Open the dialog of the annotated tag `v1-annotated` from its menu. */
async function openDialog(page: Page): Promise<void> {
  await labelOf(page, 'v1-annotated').locator('.ref__name').click({ button: 'right' });
  await choose(page, 'View Details...');
  await expect(page.locator(DIALOG)).toBeVisible();
}

/** Open the dialog with the details of `ORDINARY` open behind it. */
async function openOverDetails(page: Page): Promise<void> {
  await showDetails(page, ORDINARY);
  await openDialog(page);
}

test('Escape closes the dialog and nothing else, and a second Escape closes the details', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await openOverDetails(page);
    await page.keyboard.press('Escape');
    await expect(page.locator(DIALOG)).toBeHidden();
    await expect(page.locator(DETAILS)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(DETAILS)).toBeHidden();
  });
});

test('Enter and Close each close the dialog and leave the details open', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await openOverDetails(page);
    await page.keyboard.press('Enter');
    await expect(page.locator(DIALOG)).toBeHidden();
    await expect(page.locator(DETAILS)).toBeVisible();
    await openDialog(page);
    await page.locator('.dialog__close').click();
    await expect(page.locator(DIALOG)).toBeHidden();
    await expect(page.locator(DETAILS)).toBeVisible();
    await expect(page.locator('.dialog__body > *')).toHaveCount(0);
    await expect(page.locator('.dialog__title')).toHaveText('');
  });
});

test('an arrow and a click behind the open dialog leave the open details and the dialog where they were', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await openOverDetails(page);
    const before = await page.locator(DETAILS).innerText();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    expect(await page.locator(DETAILS).innerText()).toBe(before);
    // A point of the table the dialog does not cover: the row's own subject cell, at the left edge.
    const box = await rowOf(page, 'merge the side').locator('.row__subject').boundingBox();
    await page.mouse.click((box?.x ?? 0) + 2, (box?.y ?? 0) + 2);
    await expect(page.locator(DIALOG)).toBeVisible();
    expect(await page.locator(DETAILS).innerText()).toBe(before);
    // A click on the backdrop does nothing either: the corner of the window.
    await page.mouse.click(2, 2);
    await expect(page.locator(DIALOG)).toBeVisible();
  });
});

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

/** The window's size in pixels, as the page measures it. */
function windowOf(page: Page): Promise<{ width: number; height: number }> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as { innerWidth: number; innerHeight: number };
    return { width: scope.innerWidth, height: scope.innerHeight };
  });
}

/** Require the dialog's box to lie wholly inside the window. */
async function expectInside(page: Page): Promise<void> {
  const box = await page.locator(DIALOG).boundingBox();
  const window = await windowOf(page);
  if (box === null) throw new Error('the dialog has no box');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(window.width);
  expect(box.y + box.height).toBeLessThanOrEqual(window.height);
}

/** What the dialog's body shows of its text and how much of it there is, in pixels. */
function scrollOf(page: Page): Promise<{ shown: number; whole: number }> {
  return page.locator('.dialog__body').evaluate((element) => {
    const box = element as unknown as { clientHeight: number; scrollHeight: number };
    return { shown: box.clientHeight, whole: box.scrollHeight };
  });
}

test('the dialog lies wholly inside the window at its minimum size, a long message scrolling inside it', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = prepared();
  const lines = Array.from({ length: 80 }, (_, at) => `line ${String(at)} of a long message`);
  git(
    repository,
    'tag',
    '-a',
    'long-message',
    '-m',
    'Subject line',
    '-m',
    lines.join('\n'),
    'main~1',
  );
  await withWindow(repository, async (page, application) => {
    await shrink(application, 720, 420);
    await expect.poll(async () => (await windowOf(page)).width).toBeLessThanOrEqual(720);
    await labelOf(page, 'long-message').locator('.ref__name').click({ button: 'right' });
    await choose(page, 'View Details...');
    await expect(page.locator(DIALOG)).toBeVisible();
    await expectInside(page);
    const body = await scrollOf(page);
    expect(body.whole).toBeGreaterThan(body.shown);
    await expect(page.locator('.dialog__close')).toBeInViewport();
  });
});

const LOOK = [
  'backgroundColor',
  'borderTopColor',
  'borderTopStyle',
  'borderTopLeftRadius',
  'color',
  'fontSize',
] as const;

/** The properties of `LOOK` that `selector` and the Open Repository button are drawn with. */
function looksOf(page: Page, selector: string): Promise<{ close: string[]; open: string[] }> {
  return page.evaluate(
    ({ selector: closeSelector, names }) => {
      const scope = globalThis as unknown as {
        document: { querySelector: (query: string) => object | null };
        getComputedStyle: (element: object) => Record<string, string>;
      };
      const read = (element: object | null): string[] => {
        if (element === null) throw new Error('a button is missing');
        const style = scope.getComputedStyle(element);
        return names.map((name) => style[name] ?? '');
      };
      const open = Array.from(
        (
          scope.document as unknown as { querySelectorAll: (q: string) => object[] }
        ).querySelectorAll('.bar__button'),
      ).find((element) => (element as { textContent: string }).textContent === 'Open Repository');
      return { close: read(scope.document.querySelector(closeSelector)), open: read(open ?? null) };
    },
    { selector, names: [...LOOK] },
  );
}

test('the dialog Close button is drawn as the window buttons are, in both colour schemes', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    for (const scheme of ['light', 'dark']) {
      await page.getByRole('combobox', { name: 'Theme' }).selectOption(scheme);
      await openDialog(page);
      const looks = await looksOf(page, '.dialog__close');
      expect(looks.close, scheme).toEqual(looks.open);
      expect(looks.close[LOOK.indexOf('borderTopStyle')], scheme).toBe('solid');
      await page.keyboard.press('Escape');
      await expect(page.locator(DIALOG)).toBeHidden();
    }
  });
});
