import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import {
  choose,
  copiedOf,
  hashOf,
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
 * The context menus of the graph in the built application (E05-M01-S01): which
 * thing a right-click names, which entries its menu lists, what each copy hands
 * the clipboard, and what Select in Branches Dropdown does.
 *
 * What the contract decides without a window is held by
 * `src/contracts/context-menus.test.ts`; this holds what only the window shows.
 * How the menu closes, its keys and its place are `context-menus-closing.spec.ts`'s.
 * The repository is `prepared()` in `context-menus-support.ts`.
 */

const SLOW_TEST_MS = 240_000;
const ALIGNMENTS = [
  'Normal',
  'Branches (aligned to the graph) & Tags (on the right)',
  'Branches (on the left) & Tags (on the right)',
];

const COPY_HASH = 'Copy Commit Hash to Clipboard';
const COPY_SUBJECT = 'Copy Commit Subject to Clipboard';
const COPY_BRANCH = 'Copy Branch Name to Clipboard';
const COPY_TAG = 'Copy Tag Name to Clipboard';
const COPY_STASH = 'Copy Stash Name to Clipboard';
const COPY_STASH_HASH = 'Copy Stash Hash to Clipboard';
const COMMIT = [COPY_HASH, COPY_SUBJECT];
const ARCHIVE = 'Create Archive...';
const BRANCH = ['Select in Branches Dropdown', '—', ARCHIVE, '—', COPY_BRANCH];
const TAG = [ARCHIVE, '—', COPY_TAG];
const ANNOTATED_TAG = ['View Details...', ARCHIVE, '—', COPY_TAG];
const STASH = [COPY_STASH, COPY_STASH_HASH];

type Target = (page: Page) => Locator;
const subjectOf =
  (subject: string): Target =>
  (page) =>
    rowOf(page, subject).locator('.row__subject');
const labelNamed =
  (name: string): Target =>
  (page) =>
    labelOf(page, name).locator('.ref__name');

/** Every target, how to point at it, and the menu it opens. */
const MENUS: readonly (readonly [string, Target, readonly string[]])[] = [
  ['an ordinary commit', subjectOf(ORDINARY), COMMIT],
  ["HEAD's commit", subjectOf(HEADS_COMMIT), COMMIT],
  ['the checked-out branch', labelNamed('main'), BRANCH],
  ['another local branch', labelNamed('topic'), BRANCH],
  ['a remote branch', labelNamed('origin/main'), BRANCH],
  ["a remote's HEAD", labelNamed('origin/HEAD'), BRANCH],
  ['an annotated tag', labelNamed('v1-annotated'), ANNOTATED_TAG],
  ['a lightweight tag', labelNamed('light'), TAG],
  ['a stash row', subjectOf('On main: wip'), STASH],
  ['a stash label', labelNamed('stash@{0}'), STASH],
];

test.afterEach(removeOwnFixtures);

test('each target opens its own menu, its entries in order with the dividers where they belong', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    for (const [what, target, lines] of MENUS) {
      await target(page).click({ button: 'right' });
      await expect(page.locator(MENU), what).toBeVisible();
      expect(await linesOf(page), what).toEqual(lines);
      await page.keyboard.press('Escape');
      await expect(page.locator(MENU), what).toBeHidden();
    }
    await expect(page.locator(`${MENU} > *`)).toHaveCount(0);
  });
});

test('each copy entry hands the clipboard the full hash, the subject, the name as the label shows it', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = prepared();
  const copies: readonly (readonly [Target, string, string])[] = [
    [subjectOf(ORDINARY), COPY_HASH, hashOf(repository, 'main~3')],
    [subjectOf(ORDINARY), COPY_SUBJECT, ORDINARY],
    [subjectOf(HEADS_COMMIT), COPY_HASH, hashOf(repository, 'main')],
    [labelNamed('main'), COPY_BRANCH, 'main'],
    [labelNamed('topic'), COPY_BRANCH, 'topic'],
    [labelNamed('origin/main'), COPY_BRANCH, 'origin/main'],
    [labelNamed('origin/HEAD'), COPY_BRANCH, 'origin/HEAD'],
    [labelNamed('v1-annotated'), COPY_TAG, 'v1-annotated'],
    [labelNamed('light'), COPY_TAG, 'light'],
    [subjectOf('On main: wip'), COPY_STASH, 'stash@{0}'],
    [subjectOf('On main: wip'), COPY_STASH_HASH, hashOf(repository, 'stash@{0}')],
    [labelNamed('stash@{0}'), COPY_STASH_HASH, hashOf(repository, 'stash@{0}')],
  ];
  await withWindow(repository, async (page, application) => {
    for (const [target, entry] of copies) {
      await target(page).click({ button: 'right' });
      await choose(page, entry);
      await expect(page.locator(MENU)).toBeHidden();
    }
    await expect.poll(() => copiedOf(application)).toEqual(copies.map(([, , text]) => text));
    for (const text of await copiedOf(application)) {
      expect(text).not.toBe('');
    }
  });
});

test('a combined label is two targets: its remote section copies origin/side, the rest of it side', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    const label = labelOf(page, 'side');
    await expect(label.locator('.ref__remote')).toHaveText(['origin']);
    const parts = [
      label.locator('.ref__remote'),
      label.locator('.ref__name'),
      label.locator('.ref__icon'),
    ];
    for (const part of parts) {
      await part.click({ button: 'right' });
      await choose(page, COPY_BRANCH);
    }
    await expect.poll(() => copiedOf(application)).toEqual(['origin/side', 'side', 'side']);
  });
});

test('Select in Branches Dropdown checks the branch, then reads Unselect and undoes it', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    const box = page.getByRole('button', { name: /^Branches:/ });
    await expect(rowOf(page, HEADS_COMMIT)).toHaveCount(1);
    await labelOf(page, 'side').locator('.ref__name').click({ button: 'right' });
    await choose(page, 'Select in Branches Dropdown');
    await expect(box).toHaveText('side');
    await expect(rowOf(page, 'add a file on the side')).toHaveCount(1);
    await expect(rowOf(page, HEADS_COMMIT)).toHaveCount(0);
    await labelOf(page, 'side').locator('.ref__name').click({ button: 'right' });
    expect(await linesOf(page)).toEqual([
      'Unselect in Branches Dropdown',
      '—',
      ARCHIVE,
      '—',
      COPY_BRANCH,
    ]);
    await choose(page, 'Unselect in Branches Dropdown');
    await expect(box).toHaveText('Show All');
    await expect(rowOf(page, HEADS_COMMIT)).toHaveCount(1);
    await labelOf(page, 'side').locator('.ref__remote').click({ button: 'right' });
    await choose(page, 'Select in Branches Dropdown');
    await expect(box).toHaveText('origin/side');
  });
});

test('no menu opens on the uncommitted row, inside the Commit Details View or on the headings', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await page.locator('.row--uncommitted .row__subject').click({ button: 'right' });
    await expect(page.locator(MENU)).toBeHidden();
    await rowOf(page, ORDINARY).locator('.row__subject').click();
    await expect(page.locator('.details__info')).not.toHaveText('Loading…');
    await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
    await page.locator('.details__info').click({ button: 'right' });
    await expect(page.locator(MENU)).toBeHidden();
    await page
      .locator('.files__row:not([hidden])')
      .filter({ has: page.locator('.files__name', { hasText: /^leaf\.txt$/ }) })
      .click({ button: 'right' });
    await expect(page.locator('.files__menu')).toBeVisible();
    await expect(page.locator(MENU)).toBeHidden();
    await page.locator('.graph__head').click({ button: 'right' });
    await expect(page.locator('.graph__menu')).toBeVisible();
    await expect(page.locator(MENU)).toBeHidden();
  });
});

test('a label is read in each alignment of the Graph Options: the right menu, the right text', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    const expected: string[] = [];
    for (const alignment of ALIGNMENTS) {
      const select = page.getByRole('combobox', { name: 'Reference Label Alignment' });
      if (!(await select.isVisible())) {
        await page.getByRole('button', { name: 'Graph Options' }).click();
      }
      await select.selectOption({ label: alignment });
      for (const [name, entry] of [
        ['topic', COPY_BRANCH],
        ['light', COPY_TAG],
        ['stash@{0}', COPY_STASH],
      ] as const) {
        await labelOf(page, name).locator('.ref__name').click({ button: 'right' });
        await choose(page, entry);
        expected.push(name);
      }
    }
    await expect.poll(() => copiedOf(application)).toEqual(expected);
  });
});
