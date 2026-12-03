import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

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
 * The diff view (E04-M02-S05), on the `details` fixture and with replies built by
 * hand: a click on a changed file shows its diff, one file at a time, with the
 * numbers of both sides, and Escape closes it. A reply is drawn from elements and
 * `textContent`, so no path and no line is ever read as markup, and the three kinds
 * of line differ in colour in both schemes.
 *
 * The rows are read from the document: every row element that is not hidden, in the
 * order they are drawn, each as its four cells joined by `|` (the old number, the new
 * number, the sign and the text).
 */

const TWO_PEOPLE = 'rename, delete, add and modify, by two people';
const OPEN = '.diff:not([hidden])';

/** The visible rows of the view, top to bottom, each as `old|new|sign|text`. */
function rowsOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: { querySelectorAll: (at: string) => Iterable<unknown> };
    };
    type Row = {
      children: Iterable<{ textContent: string }>;
      getBoundingClientRect: () => { top: number };
    };
    const rows = [...scope.document.querySelectorAll('.diff__row:not([hidden])')] as Row[];
    return rows
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map((row) => [...row.children].map((cell) => cell.textContent).join('|'));
  });
}

/** What the view says besides its rows: the head's title and each note. */
function wordsOf(page: Page): Promise<{ title: string; notes: string[]; message: string }> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: {
        querySelector: (at: string) => { textContent: string; hidden: boolean };
        querySelectorAll: (at: string) => Iterable<{ textContent: string }>;
      };
    };
    const message = scope.document.querySelector('.diff__message');
    return {
      title: scope.document.querySelector('.diff__title').textContent,
      notes: [...scope.document.querySelectorAll('.diff__note')].map((note) => note.textContent),
      message: message.hidden ? '' : message.textContent,
    };
  });
}

/** Open the commit by two people, in the list view of its files. */
async function openFiles(page: Page): Promise<void> {
  await page.locator('.row', { hasText: TWO_PEOPLE }).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await page.locator('.details:not([hidden]) button[title="File List View"]').click();
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
}

/** Click the file `path` in the files pane and wait until its diff is drawn. */
async function clickFile(page: Page, path: string): Promise<void> {
  await clickName(
    page,
    page.locator('.files__row:not([hidden]) .files__name', { hasText: path }).first(),
  );
  await expect(page.locator('.diff__title')).toContainText(path);
  await expect(page.locator('.diff__message')).toBeHidden();
}

/** The files pane's rows, so that a case can hold they are the same after a click. */
const paneOf = (page: Page): Promise<string[]> =>
  page.locator('.files__row:not([hidden])').allInnerTexts();

/** What each click of the commit by two people draws: the head, the notes and the rows. */
const CASES: [string, { title: string; notes: string[] }, string[]][] = [
  [
    'deep/er/still/leaf.txt',
    { title: 'deep/er/still/leaf.txt', notes: [] },
    ['|||@@ -1,1 +1,2 @@', '1|1||leaf', '|2|+|and a second line'],
  ],
  ['added.txt', { title: 'added.txt', notes: [] }, ['|||@@ -0,0 +1,1 @@', '|1|+|added']],
  [
    'delete-me.txt',
    { title: 'delete-me.txt', notes: [] },
    ['|||@@ -1,1 +0,0 @@', '1||-|to be deleted'],
  ],
  [
    'renamed.txt',
    { title: 'rename-me.txt → renamed.txt', notes: [] },
    [
      '|||@@ -1,5 +1,5 @@',
      '1|1||one',
      '2|2||two',
      '3||-|three',
      '|3|+|THREE',
      '4|4||four',
      '5|5||five',
    ],
  ],
  ['binary.dat', { title: 'binary.dat', notes: ['Binary file: its content is not shown.'] }, []],
];

test('a click on a changed file draws its diff, one file at a time, and the details stay open', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page);
    const files = await paneOf(page);
    const hash = await page.locator('.details__info').innerText();
    for (const [path, words, rows] of CASES) {
      await clickFile(page, path);
      await expect.poll(() => rowsOf(page), path).toEqual(rows);
      expect(await wordsOf(page), path).toEqual({ ...words, message: '' });
      await expect(page.locator('.row--open')).toHaveCount(1);
      expect(await paneOf(page), path).toEqual(files);
      expect(await page.locator('.details__info').innerText()).toBe(hash);
      await expect(page.locator(OPEN)).toHaveCount(1);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details:not([hidden])')).toHaveCount(1);
  });
});

test('the untracked file of the uncommitted changes is drawn as added', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await page.locator('.row', { hasText: 'Uncommitted Changes' }).locator('.row__subject').click();
    await expect(page.locator('.details__info')).toHaveText('Displaying all uncommitted changes.');
    await page.locator('.details:not([hidden]) button[title="File List View"]').click();
    await clickFile(page, 'untracked ünï.txt');
    await expect.poll(() => rowsOf(page)).toEqual(['|||@@ -0,0 +1,1 @@', '|1|+|untracked']);
    expect((await wordsOf(page)).title).toBe('untracked ünï.txt');
    await expect(page.locator('.details__info')).toHaveText('Displaying all uncommitted changes.');
  });
});

/** The resolved background and text colour of the first visible row of `kind`. */
function coloursOf(page: Page, kind: string): Promise<string> {
  return page.evaluate((one) => {
    const scope = globalThis as unknown as {
      document: { querySelector: (at: string) => unknown };
      getComputedStyle: (element: unknown) => { backgroundColor: string; color: string };
    };
    const row = scope.document.querySelector(`.diff__row--${one}:not([hidden])`);
    const style = scope.getComputedStyle(row);
    return `${style.backgroundColor} on ${style.color}`;
  }, kind);
}

test('an added, a removed and a context row differ in colour in the light and the dark scheme', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page);
    await clickFile(page, 'renamed.txt');
    await expect.poll(async () => (await rowsOf(page)).length).toBe(7);
    const seen = new Map<string, string[]>();
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const kinds = await Promise.all(
        ['added', 'removed', 'context'].map((k) => coloursOf(page, k)),
      );
      expect(new Set(kinds).size, `${scheme}: ${kinds.join(' / ')}`).toBe(3);
      seen.set(scheme, kinds);
    }
    for (const [index] of [0, 1, 2].entries()) {
      expect(seen.get('light')?.[index]).not.toBe(seen.get('dark')?.[index]);
    }
  });
});

test('Escape closes the diff view and then the details, and an arrow moves no row while it is shown', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page);
    const row = await page.locator('.row--open .row__subject').innerText();
    await clickFile(page, 'added.txt');
    for (const key of ['ArrowDown', 'ArrowUp', 'Control+ArrowDown', 'Shift+ArrowUp']) {
      await page.keyboard.press(key);
      await expect(page.locator('.row--open .row__subject')).toHaveText(row);
    }
    await expect(page.locator(OPEN)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details:not([hidden])')).toHaveCount(1);
    await expect(page.locator('.row--open .row__subject')).toHaveText(row);
    await page.keyboard.press('Escape');
    await expect(page.locator('.details:not([hidden])')).toHaveCount(0);
  });
});

test('Escape closes the files menu before the diff view, and the arrows move the menu first', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page);
    await clickFile(page, 'added.txt');
    await page
      .locator('.files__row:not([hidden]) .files__name', { hasText: 'binary.dat' })
      .click({ button: 'right' });
    await expect(page.locator('.files__menu')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(page.locator('.files__menu')).toBeHidden();
    await expect(page.locator(OPEN)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details:not([hidden])')).toHaveCount(1);
  });
});

test('a click on an action button or on a folder opens no view, and leaves a shown one alone', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    // No case writes the machine's clipboard: the call is replaced in the main process.
    await application.evaluate(({ clipboard }) => {
      const scope = globalThis as unknown as { copied: string[] };
      scope.copied = [];
      clipboard.writeText = (text: string): Promise<void> => {
        scope.copied.push(text);
        return Promise.resolve();
      };
    });
    await page.locator('.row', { hasText: TWO_PEOPLE }).locator('.row__subject').click();
    await expect(page.locator('.details__info')).not.toHaveText('Loading…');
    const copy = page.locator('.files__row:not([hidden])', { hasText: 'added.txt' });
    const copied = (): Promise<number> =>
      application.evaluate(() => (globalThis as unknown as { copied: string[] }).copied.length);
    await copy.hover();
    await copy.locator('.files__act[data-action="copy-absolute-path"]').click();
    await expect.poll(copied).toBe(1);
    await expect(page.locator(OPEN)).toHaveCount(0);
    const folder = page.locator('.files__row--folder:not([hidden])').first();
    const before = await page.locator('.files__row:not([hidden])').count();
    await folder.click();
    await expect(page.locator('.files__row:not([hidden])')).not.toHaveCount(before);
    await expect(page.locator(OPEN)).toHaveCount(0);
    await folder.click();
    await expect(page.locator('.files__row:not([hidden])')).toHaveCount(before);
    await clickFile(page, 'added.txt');
    await folder.click();
    await expect(page.locator('.files__row:not([hidden])')).not.toHaveCount(before);
    await copy.hover();
    await copy.locator('.files__act[data-action="copy-absolute-path"]').click();
    await expect.poll(copied).toBe(2);
    await expect(page.locator(OPEN)).toHaveCount(1);
    await expect(page.locator('.diff__title')).toHaveText('added.txt');
  });
});
