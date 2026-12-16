import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';

import { DEFAULT_GRAPH_OPTIONS } from '../../src/contracts/graph-options';

import { ended, fixture, withOwnProfile } from './support/fixtures';
import { removeProfile } from './support/profile';

/**
 * The graph options in the bar (E01-M02-S01), driven through the built
 * application: the control, the Date column's text for every value of both
 * options, what is kept across a restart, the keyboard, Escape, a choice made
 * before any repository is open, and a value the page did not offer.
 *
 * **The commit under test** is the `details` fixture's one made by two people,
 * whose author date and committer date differ and are in different offsets:
 * author `1699913660 +0130` and committer `1700000060 -0700`, read from
 * `test/fixtures/specification.json`. Spelt by hand: the author date is
 * 13 Nov 2023 23:44 in its own offset and the committer date 14 Nov 2023 15:14
 * in its own. Nothing is compared with the code under test.
 *
 * **Every launch has a user-data directory of its own**, so what is chosen here is
 * never left behind for another suite or for the person who runs this one.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SLOW_TEST_MS = 240_000;
const TWO_PEOPLE = 'rename, delete, add and modify, by two people';

/** Every text of the commit's Date column: `[type, format, text]`. */
const SPELLINGS: readonly (readonly [string, string, string])[] = [
  ['Author Date', 'Date & Time', '13 Nov 2023 23:44'],
  ['Author Date', 'Date Only', '13 Nov 2023'],
  ['Author Date', 'ISO Date & Time', '2023-11-13 23:44'],
  ['Author Date', 'ISO Date Only', '2023-11-13'],
  ['Commit Date', 'Date & Time', '14 Nov 2023 15:14'],
  ['Commit Date', 'Date Only', '14 Nov 2023'],
  ['Commit Date', 'ISO Date & Time', '2023-11-14 15:14'],
  ['Commit Date', 'ISO Date Only', '2023-11-14'],
];

/** What the relative spelling looks like, whatever today is: the fixture's dates are in the past. */
const RELATIVE = /^\d+ (second|minute|hour|day|week|month|year)s? ago$/;

const homes: string[] = [];
const children: ChildProcess[] = [];

/** A user-data directory nobody has used. */
function freshHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-graph-options-'));
  homes.push(home);
  return home;
}

/** A process is waited for before the profile it wrote into is removed. */
test.afterEach(async () => {
  for (const child of children.splice(0)) await ended(child);
  for (const home of homes.splice(0)) await removeProfile(home);
});

/** Launch the built application on `home`, opening `open` when given one. */
async function launch(home: string, open?: string): Promise<ElectronApplication> {
  const application = await electron.launch({
    args: ['.', ...(open === undefined ? [] : [open]), `--user-data-dir=${home}`],
    cwd: repositoryRoot,
  });
  children.push(application.process());
  return application;
}

/** Run `body` on a launched application, close it, and require its process gone. */
async function withApplication<T>(
  home: string,
  open: string | undefined,
  body: (application: ElectronApplication, page: Page) => Promise<T>,
): Promise<T> {
  const application = await launch(home, open);
  const child = application.process();
  try {
    return await body(application, await application.firstWindow());
  } finally {
    await application.close();
    expect(child.exitCode === null && !child.killed).toBe(false);
  }
}

const button = (page: Page): Locator => page.getByRole('button', { name: 'Graph Options' });
const dateType = (page: Page): Locator => page.getByRole('combobox', { name: 'Date Type' });
const dateFormat = (page: Page): Locator => page.getByRole('combobox', { name: 'Date Format' });
const remotes = (page: Page): Locator =>
  page.getByRole('checkbox', { name: 'Show Remote Branches' });
const dateOf = (page: Page): Locator =>
  page.locator('.row', { hasText: TWO_PEOPLE }).locator('.row__date');

/** Open the panel, unless it is open. */
async function openPanel(page: Page): Promise<void> {
  if ((await button(page).getAttribute('aria-expanded')) !== 'true') {
    await button(page).click();
  }
  await expect(dateType(page)).toBeVisible();
}

/** Choose `type` and `format` by their words, in the open panel, leaving it open. */
async function choose(page: Page, type: string, format: string): Promise<void> {
  await openPanel(page);
  await dateType(page).selectOption({ label: type });
  await dateFormat(page).selectOption({ label: format });
}

/** The file the main process keeps the options in, once it holds `text`. */
async function keptWith(home: string, text: string): Promise<void> {
  const file = join(home, 'graph-options');
  await expect.poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : '')).toContain(text);
}

/** Answer the folder dialog with `chosen`, in the main process, which is the only place it can be. */
async function answerTheDialog(application: ElectronApplication, chosen: string): Promise<void> {
  await application.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, chosen);
}

test('the default is the author date as date and time, and the panel lists both options', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(dateOf(page)).toHaveText('13 Nov 2023 23:44', { timeout: 60_000 });
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(dateType(page)).toBeHidden();
    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(dateType(page)).toHaveValue('Author Date');
    expect(await dateType(page).locator('option').allTextContents()).toEqual([
      'Author Date',
      'Commit Date',
    ]);
    expect(await dateFormat(page).locator('option').allTextContents()).toEqual([
      'Date & Time',
      'Date Only',
      'ISO Date & Time',
      'ISO Date Only',
      'Relative',
    ]);
    await expect(dateFormat(page).locator('option:checked')).toHaveText('Date & Time');
    await expect(dateType(page).locator('option:checked')).toHaveText('Author Date');
    const labels = page.getByRole('combobox', { name: 'Branch Labels' });
    await expect(labels).toHaveValue('Combine Local and Remote');
    expect(await labels.locator('option').allTextContents()).toEqual([
      'Combine Local and Remote',
      'Separate',
    ]);
    // A second press of the button closes it.
    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(dateType(page)).toBeHidden();
  });
});

test('every value of both options changes the Date column at once', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(dateOf(page)).toBeVisible({ timeout: 60_000 });
    await openPanel(page);
    for (const [type, format, text] of SPELLINGS) {
      await choose(page, type, format);
      await expect(dateOf(page), `${type}, ${format}`).toHaveText(text);
    }
    // The panel stayed open through all sixteen changes.
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    for (const type of ['Author Date', 'Commit Date']) {
      await choose(page, type, 'Relative');
      await expect(dateOf(page), type).toHaveText(RELATIVE);
    }
  });
});

test('a change keeps the open details area and the selected row', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await dateOf(page).click({ timeout: 60_000 });
    await expect(page.locator('.details')).toBeVisible();
    await expect(page.locator('.row--open .row__subject')).toHaveText(TWO_PEOPLE);
    await choose(page, 'Commit Date', 'ISO Date Only');
    await expect(dateOf(page)).toHaveText('2023-11-14');
    await expect(page.locator('.details')).toBeVisible();
    await expect(page.locator('.row--open .row__subject')).toHaveText(TWO_PEOPLE);
  });
});

test('the choice survives a relaunch and is what the column shows before anything is touched', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const home = freshHome();
  const repository = fixture('details', 'script', 6);
  await withApplication(home, repository, async (_application, page) => {
    await expect(dateOf(page)).toHaveText('13 Nov 2023 23:44', { timeout: 60_000 });
    await choose(page, 'Commit Date', 'ISO Date Only');
    await expect(dateOf(page)).toHaveText('2023-11-14');
    // The file is the main process's. It is read here only so that closing cannot race the write.
    await keptWith(home, 'iso-date');
  });
  await withApplication(home, repository, async (_application, page) => {
    await expect(dateOf(page)).toHaveText('2023-11-14', { timeout: 60_000 });
    await openPanel(page);
    await expect(dateType(page).locator('option:checked')).toHaveText('Commit Date');
    await expect(dateFormat(page).locator('option:checked')).toHaveText('ISO Date Only');
  });
});

/** The part of the page the test reads, which `tsconfig.node.json` has no library for. */
interface PageScope {
  readonly document: { readonly activeElement: unknown };
  readonly gitGraphical: {
    readonly chooseGraphOptions: (options: unknown) => Promise<unknown>;
    readonly graphOptions: () => Promise<unknown>;
  };
}

/** Tab from the start of the window until `target` has the focus, in at most `presses` presses. */
async function tabTo(page: Page, target: Locator, presses: number): Promise<void> {
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press('Tab');
    if (
      await target.evaluate(
        (node) => node === (globalThis as unknown as PageScope).document.activeElement,
      )
    )
      return;
  }
  throw new Error(`no focus on the target in ${String(presses)} presses of Tab`);
}

test('the panel is reached and both options are changed from the keyboard alone', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(dateOf(page)).toBeVisible({ timeout: 60_000 });
    await tabTo(page, button(page), 12);
    await page.keyboard.press('Enter');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(dateType(page)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(dateOf(page)).toHaveText('14 Nov 2023 15:14');
    await page.keyboard.press('Tab');
    await expect(dateFormat(page)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(dateOf(page)).toHaveText('2023-11-14 15:14');
    // The panel is still open: a change does not close it.
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'Branch Labels' })).toBeFocused();
    // The panel's first checkbox is Show Remote Branches, enabled by the open repository.
    await page.keyboard.press('Tab');
    await expect(remotes(page)).toBeFocused();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    // Tab on through the thirty-five controls after it to Theme: the focus leaving the control closes the panel.
    await tabTo(page, page.getByRole('combobox', { name: 'Theme' }), 36);
    await expect(page.getByRole('combobox', { name: 'Theme' })).toBeFocused();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
  });
});

test('Escape inside the panel closes the panel alone and leaves the details area open', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await dateOf(page).click({ timeout: 60_000 });
    await expect(page.locator('.details')).toBeVisible();
    for (const where of ['the button', 'a list', 'the checkbox']) {
      await openPanel(page);
      if (where === 'a list') await dateType(page).focus();
      else if (where === 'the checkbox') await remotes(page).focus();
      else await button(page).focus();
      await page.keyboard.press('Escape');
      await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(dateType(page)).toBeHidden();
      await expect(page.locator('.details'), where).toBeVisible();
    }
    // With the panel closed, Escape is the details area's again.
    await page.keyboard.press('Escape');
    await expect(page.locator('.details')).toBeHidden();
  });
});

test('changing the Show Remote Branches checkbox in the panel leaves the panel open', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(dateOf(page)).toBeVisible({ timeout: 60_000 });
    await openPanel(page);
    await expect(remotes(page)).toBeEnabled();
    await remotes(page).uncheck();
    await expect(remotes(page)).not.toBeChecked();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(remotes(page)).toBeVisible();
  });
});

test('a press outside the panel closes it', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(dateOf(page)).toBeVisible({ timeout: 60_000 });
    await openPanel(page);
    await page.locator('.bar__path').click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
  });
});

test('a choice made before any repository is open applies to the first one opened', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({}, async (application) => {
    const page = await application.firstWindow();
    await expect(button(page)).toBeVisible();
    await expect(page.locator('.row')).toHaveCount(0);
    await openPanel(page);
    await expect(dateType(page)).toBeEnabled();
    await choose(page, 'Commit Date', 'Date Only');
    await answerTheDialog(application, fixture('details', 'script', 6));
    await page.getByRole('button', { name: 'Open Repository' }).click();
    await expect(dateOf(page)).toHaveText('14 Nov 2023', { timeout: 60_000 });
  });
});

test('a value the page did not offer, sent through the bridge, is refused and changes nothing kept', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const home = freshHome();
  await withApplication(home, fixture('details', 'script', 6), async (_application, page) => {
    await expect(dateOf(page)).toBeVisible({ timeout: 60_000 });
    await choose(page, 'Commit Date', 'ISO Date Only');
    await keptWith(home, 'iso-date');
    const kept = readFileSync(join(home, 'graph-options'), 'utf8');
    const refused = await page.evaluate(async () => {
      const bridge = (globalThis as unknown as PageScope).gitGraphical;
      const sent: unknown[] = [
        { dateType: 'both', dateFormat: 'date' },
        { dateType: 'author', dateFormat: 'long' },
        { dateType: 1, dateFormat: 'date' },
        null,
        'author',
      ];
      const replies: unknown[] = [];
      for (const value of sent) {
        replies.push(await bridge.chooseGraphOptions(value));
      }
      replies.push(await bridge.graphOptions());
      return replies;
    });
    const chosen = { dateType: 'commit', dateFormat: 'iso-date', branchLabels: 'combined' };
    const inForce = { ok: true, value: { ...DEFAULT_GRAPH_OPTIONS, ...chosen } };
    expect(refused).toEqual(Array.from({ length: 6 }, () => inForce));
    expect(readFileSync(join(home, 'graph-options'), 'utf8')).toBe(kept);
    await expect(dateOf(page)).toHaveText('2023-11-14');
  });
});
