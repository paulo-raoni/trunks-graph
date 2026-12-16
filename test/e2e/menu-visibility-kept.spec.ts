import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';

import { labelOf, linesOf, MENU, prepared, ROWS } from './context-menus-support';
import { ended, removeOwnFixtures } from './support/fixtures';
import { removeProfile } from './support/profile';

/**
 * What is kept of the hidden menu entries (E05-M01-S05), in the built application: a choice
 * made, the application closed and launched again on the same user-data directory, and what
 * the page may send through the bridge: a key this build does not know is dropped and the rest
 * kept, and a value that is not a list of strings changes nothing.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SLOW_TEST_MS = 240_000;
const ARCHIVE = 'Create Archive';

const homes: string[] = [];
const children: ChildProcess[] = [];

/** The part of the page the case reads. */
interface PageScope {
  readonly gitGraphical: {
    readonly chooseGraphOptions: (options: unknown) => Promise<unknown>;
    readonly graphOptions: () => Promise<unknown>;
  };
}

/** A user-data directory nobody has used. */
function freshHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-menu-visibility-'));
  homes.push(home);
  return home;
}

/** A process is waited for before the profile it wrote into is removed. */
test.afterEach(async () => {
  for (const child of children.splice(0)) await ended(child);
  for (const home of homes.splice(0)) await removeProfile(home);
  removeOwnFixtures();
});

/** Launch on `home` and `repository`, run `body`, close, and require the process gone. */
async function withApplication(
  home: string,
  repository: string,
  body: (page: Page) => Promise<void>,
): Promise<void> {
  const application: ElectronApplication = await electron.launch({
    args: ['.', repository, `--user-data-dir=${home}`],
    cwd: repositoryRoot,
  });
  const child = application.process();
  children.push(child);
  try {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  } finally {
    await application.close();
    expect(child.exitCode === null && !child.killed).toBe(false);
  }
}

const box = (page: Page, menu: string, text: string): Locator =>
  page
    .getByRole('group', { name: menu, exact: true })
    .getByRole('checkbox', { name: text, exact: true });

/** The text of the file the main process keeps the options in. */
const fileOf = (home: string): string => readFileSync(join(home, 'graph-options'), 'utf8');

/** The hidden entries the file holds. */
const hiddenIn = (home: string): unknown =>
  (JSON.parse(fileOf(home)) as { hiddenMenuActions: unknown }).hiddenMenuActions;

test('a choice is kept: the boxes show it after a restart and the menu reads without the entry', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const home = freshHome();
  const repository = prepared();
  await withApplication(home, repository, async (page) => {
    await page.getByRole('button', { name: 'Graph Options' }).click();
    await box(page, 'Branch Menu', ARCHIVE).uncheck();
    const file = join(home, 'graph-options');
    await expect
      .poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : ''))
      .toContain('branch:create-archive');
  });
  expect(hiddenIn(home)).toEqual(['branch:create-archive']);
  await withApplication(home, repository, async (page) => {
    await page.getByRole('button', { name: 'Graph Options' }).click();
    await expect(box(page, 'Branch Menu', ARCHIVE)).not.toBeChecked();
    await expect(box(page, 'Remote Branch Menu', ARCHIVE)).toBeChecked();
    await labelOf(page, 'topic').locator('.ref__name').click({ button: 'right' });
    await expect(page.locator(MENU)).toBeVisible();
    expect(await linesOf(page)).toEqual([
      'Select in Branches Dropdown',
      '—',
      'Copy Branch Name to Clipboard',
    ]);
  });
});

test('an unknown key is dropped and the rest kept, and a value of the wrong kind changes nothing', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const home = freshHome();
  await withApplication(home, prepared(), async (page) => {
    const accepted = await page.evaluate(() =>
      (globalThis as unknown as PageScope).gitGraphical.chooseGraphOptions({
        hiddenMenuActions: ['branch:delete-branch', 'branch:create-archive'],
      }),
    );
    expect(accepted).toMatchObject({
      ok: true,
      value: { hiddenMenuActions: ['branch:create-archive'] },
    });
    expect(hiddenIn(home)).toEqual(['branch:create-archive']);
    const kept = fileOf(home);
    const refused = await page.evaluate(async () => {
      const bridge = (globalThis as unknown as PageScope).gitGraphical;
      const sent: unknown[] = [
        { hiddenMenuActions: 'branch:create-archive' },
        { hiddenMenuActions: ['tag:copy-tag-name', 7] },
      ];
      const replies: unknown[] = [];
      for (const value of sent) replies.push(await bridge.chooseGraphOptions(value));
      replies.push(await bridge.graphOptions());
      return replies;
    });
    expect(refused).toEqual(Array.from({ length: 3 }, () => accepted));
    expect(fileOf(home)).toBe(kept);
  });
});
