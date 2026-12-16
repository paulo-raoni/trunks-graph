import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import {
  HEADS_COMMIT,
  labelOf,
  linesOf,
  MENU,
  ORDINARY,
  prepared,
  rowOf,
  withWindow,
} from './context-menus-support';
import { removeOwnFixtures } from './support/fixtures';

/**
 * Which entries of the graph's context menus the Graph Options panel hides
 * (E05-M01-S05), in the built application: the thirteen boxes, what unchecking
 * one does to the menu of its own and to no other, a menu left with nothing, and a
 * box checked again. What the contract decides without a window is
 * `src/contracts/menu-visibility.test.ts`'s; what is kept across a restart, and what
 * the page may send, is `menu-visibility-kept.spec.ts`'s.
 */

const SLOW_TEST_MS = 240_000;
const COPY_BRANCH = 'Copy Branch Name to Clipboard';
const COPY_TAG = 'Copy Tag Name to Clipboard';
const ARCHIVE = 'Create Archive';
const SELECT = 'Select in Branches Dropdown';
const DETAILS = 'View Details';

/** Every box of the panel: its group, then its words, in the order the panel holds them. */
const BOXES: readonly (readonly [string, string])[] = [
  ['Commit Menu', 'Copy Commit Hash to Clipboard'],
  ['Commit Menu', 'Copy Commit Subject to Clipboard'],
  ['Branch Menu', SELECT],
  ['Branch Menu', ARCHIVE],
  ['Branch Menu', COPY_BRANCH],
  ['Remote Branch Menu', SELECT],
  ['Remote Branch Menu', ARCHIVE],
  ['Remote Branch Menu', COPY_BRANCH],
  ['Tag Menu', DETAILS],
  ['Tag Menu', ARCHIVE],
  ['Tag Menu', COPY_TAG],
  ['Stash Menu', 'Copy Stash Name to Clipboard'],
  ['Stash Menu', 'Copy Stash Hash to Clipboard'],
];

/** What each menu reads with nothing hidden, as `context-menus.spec.ts` reads them. */
const FULL = {
  commit: ['Copy Commit Hash to Clipboard', 'Copy Commit Subject to Clipboard'],
  branch: [SELECT, '—', `${ARCHIVE}...`, '—', COPY_BRANCH],
  remote: [SELECT, '—', `${ARCHIVE}...`, '—', COPY_BRANCH],
  tag: [`${DETAILS}...`, `${ARCHIVE}...`, '—', COPY_TAG],
  stash: ['Copy Stash Name to Clipboard', 'Copy Stash Hash to Clipboard'],
};

/** The box of `text` in the group of `menu`; `exact`, because a name is otherwise matched as a substring. */
const box = (page: Page, menu: string, text: string): Locator =>
  page
    .getByRole('group', { name: menu, exact: true })
    .getByRole('checkbox', { name: text, exact: true });

/** Open the Graph Options panel, unless it is open. */
async function openPanel(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Graph Options' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(box(page, 'Commit Menu', BOXES[0]?.[1] ?? '')).toBeVisible();
}

/** Check or uncheck the box, leaving the panel open. */
async function setBox(
  page: Page,
  [menu, text]: readonly [string, string],
  on: boolean,
): Promise<void> {
  await openPanel(page);
  await box(page, menu, text).setChecked(on);
}

/** What the menu opened by a right-click on `target` lists, closed again. */
async function menuOf(page: Page, target: Locator): Promise<string[]> {
  await target.click({ button: 'right' });
  await expect(page.locator(MENU)).toBeVisible();
  const lines = await linesOf(page);
  await page.keyboard.press('Escape');
  await expect(page.locator(MENU)).toBeHidden();
  return lines;
}

const commitRow = (page: Page): Locator => rowOf(page, ORDINARY).locator('.row__subject');
const nameOf = (page: Page, name: string): Locator => labelOf(page, name).locator('.ref__name');
const stashRow = (page: Page): Locator => rowOf(page, 'On main: wip').locator('.row__subject');

test.afterEach(removeOwnFixtures);

test('with nothing chosen all thirteen boxes are checked and the five menus list every entry', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await openPanel(page);
    for (const [menu, text] of BOXES)
      await expect(box(page, menu, text), `${menu}: ${text}`).toBeChecked();
    await expect(page.locator('.graph-options__menu')).toHaveCount(5);
    await page.keyboard.press('Escape');
    expect(await menuOf(page, commitRow(page))).toEqual(FULL.commit);
    expect(await menuOf(page, nameOf(page, 'topic'))).toEqual(FULL.branch);
    expect(await menuOf(page, nameOf(page, 'origin/main'))).toEqual(FULL.remote);
    expect(await menuOf(page, nameOf(page, 'v1-annotated'))).toEqual(FULL.tag);
    expect(await menuOf(page, stashRow(page))).toEqual(FULL.stash);
  });
});

test('Create Archive unchecked in the Tag Menu leaves the tag menus and no other menu changed', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await setBox(page, ['Tag Menu', ARCHIVE], false);
    expect(await menuOf(page, nameOf(page, 'v1-annotated'))).toEqual([
      `${DETAILS}...`,
      '—',
      COPY_TAG,
    ]);
    expect(await menuOf(page, nameOf(page, 'light'))).toEqual([COPY_TAG]);
    expect(await menuOf(page, nameOf(page, 'topic'))).toEqual(FULL.branch);
  });
});

test('two entries unchecked in the Branch Menu leave the copy entry, and the remote branch menu is unchanged', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await setBox(page, ['Branch Menu', SELECT], false);
    await setBox(page, ['Branch Menu', ARCHIVE], false);
    expect(await menuOf(page, nameOf(page, 'topic'))).toEqual([COPY_BRANCH]);
    expect(await menuOf(page, nameOf(page, 'origin/main'))).toEqual(FULL.remote);
  });
});

test('Select in Branches Dropdown is hidden whether it reads Select or Unselect', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await nameOf(page, 'topic').click({ button: 'right' });
    await page.locator(MENU).getByRole('menuitem', { name: SELECT, exact: true }).click();
    expect(await menuOf(page, nameOf(page, 'topic'))).toEqual([
      'Unselect in Branches Dropdown',
      ...FULL.branch.slice(1),
    ]);
    await setBox(page, ['Branch Menu', SELECT], false);
    expect(await menuOf(page, nameOf(page, 'topic'))).toEqual(FULL.branch.slice(2));
  });
});

test('both entries of the Stash Menu unchecked: a right-click on the stash opens no menu and the default stays', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await setBox(page, ['Stash Menu', 'Copy Stash Name to Clipboard'], false);
    await setBox(page, ['Stash Menu', 'Copy Stash Hash to Clipboard'], false);
    await page.evaluate(() => {
      const scope = globalThis as unknown as {
        document: { addEventListener: (type: string, listener: (event: Event) => void) => void };
        seen: boolean[];
      };
      scope.seen = [];
      scope.document.addEventListener('contextmenu', (event) =>
        scope.seen.push(event.defaultPrevented),
      );
    });
    await stashRow(page).click({ button: 'right' });
    await expect
      .poll(() => page.evaluate(() => (globalThis as unknown as { seen: boolean[] }).seen))
      .toEqual([false]);
    await expect(page.locator(MENU)).toBeHidden();
    await expect(page.locator(`${MENU} > *`)).toHaveCount(0);
    expect(await menuOf(page, rowOf(page, HEADS_COMMIT).locator('.row__subject'))).toEqual(
      FULL.commit,
    );
  });
});

test('a hidden entry checked again comes back in its place', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await setBox(page, ['Tag Menu', ARCHIVE], false);
    expect(await menuOf(page, nameOf(page, 'light'))).toEqual([COPY_TAG]);
    await setBox(page, ['Tag Menu', ARCHIVE], true);
    expect(await menuOf(page, nameOf(page, 'light'))).toEqual([`${ARCHIVE}...`, '—', COPY_TAG]);
    expect(await menuOf(page, nameOf(page, 'v1-annotated'))).toEqual(FULL.tag);
  });
});
