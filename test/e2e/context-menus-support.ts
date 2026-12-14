import { execFileSync } from 'node:child_process';

import { expect } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';

import { ownFixture, withOwnProfile } from './support/fixtures';

/**
 * What the two cases of the graph's context menus share (E05-M01-S01): the
 * repository they prepare, the window launched on it with `clipboard.writeText`
 * replaced, and how the menu is read.
 *
 * **No case writes the machine's clipboard.** `intercept` replaces
 * `clipboard.writeText` in the built application's main process, as
 * `file-actions.spec.ts` does, and `copiedOf` reads what the replacement was
 * handed. The handler looks the function up on Electron's module at each call
 * (`copyText` of `src/app/handlers.ts`), which is why a property assigned from
 * here is what it reaches.
 */

export const ROWS = '.row:not([hidden])';
export const MENU = '.context-menu';
export const ORDINARY = 'rename, delete, add and modify, by two people';
export const HEADS_COMMIT = 'merge the side';

const IDENTITY = {
  GIT_AUTHOR_NAME: 'Menu Author',
  GIT_AUTHOR_EMAIL: 'menu-author@fixture.invalid',
  GIT_COMMITTER_NAME: 'Menu Committer',
  GIT_COMMITTER_EMAIL: 'menu-committer@fixture.invalid',
};

/** What git printed, for `args` run in `repository`, with an identity of this file's own. */
export const git = (repository: string, ...args: string[]): string =>
  execFileSync('git', ['-C', repository, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...IDENTITY },
  }).trim();

/**
 * A copy of `details`, which holds an ordinary commit, HEAD's commit on `main` (checked
 * out), `side` with `origin/side` level with it (a combined label), a stash, and
 * uncommitted changes, with what a menu needs besides: `origin/main` and a remote's `HEAD`
 * one commit down, another local branch `topic` and a lightweight tag `light` two down, and
 * an annotated tag `v1-annotated` on the root.
 */
export function prepared(): string {
  const repository = ownFixture('details', 'script', 6);
  git(repository, 'update-ref', 'refs/remotes/origin/side', git(repository, 'rev-parse', 'side'));
  git(repository, 'update-ref', 'refs/remotes/origin/main', git(repository, 'rev-parse', 'main~1'));
  git(repository, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  git(repository, 'branch', 'topic', 'main~2');
  git(repository, 'tag', 'light', 'main~2');
  git(repository, 'tag', '-a', 'v1-annotated', '-m', 'the first', 'main~4');
  git(repository, 'stash', 'push', '--message', 'wip');
  return repository;
}

/** Replace `clipboard.writeText` in the main process; every call is recorded, none reaches the machine. */
async function intercept(application: ElectronApplication): Promise<void> {
  await application.evaluate(({ clipboard }) => {
    const scope = globalThis as unknown as { copied: string[] };
    scope.copied = [];
    clipboard.writeText = (text: string): Promise<void> => {
      scope.copied.push(text);
      return Promise.resolve();
    };
  });
}

/** What the replacement was handed, in order. */
export function copiedOf(application: ElectronApplication): Promise<string[]> {
  return application.evaluate(() => (globalThis as unknown as { copied: string[] }).copied);
}

/** Launch on `repository`, wait for a row, replace the clipboard, run `body`, close. */
export async function withWindow(
  repository: string,
  body: (page: Page, application: ElectronApplication) => Promise<void>,
): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await intercept(application);
    await body(page, application);
  });
}

const exactly = (text: string): RegExp =>
  new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/** The row whose subject is `subject`. */
export const rowOf = (page: Page, subject: string): Locator =>
  page.locator(ROWS).filter({ has: page.locator('.row__subject', { hasText: exactly(subject) }) });

/** The label whose name part is `name`. */
export const labelOf = (page: Page, name: string): Locator =>
  page
    .locator(`${ROWS} .ref`)
    .filter({ has: page.locator('.ref__name', { hasText: exactly(name) }) });

/** What the open menu lists, top to bottom, a divider as a dash. */
export async function linesOf(page: Page): Promise<string[]> {
  const texts = await page.locator(`${MENU} > *`).allInnerTexts();
  return texts.map((text) => (text === '' ? '—' : text.trim()));
}

/** Choose the entry `text` of the open menu. */
export async function choose(page: Page, text: string): Promise<void> {
  await page.locator(MENU).getByRole('menuitem', { name: text, exact: true }).click();
}

/** The full object name `name` stands for in `repository`. */
export const hashOf = (repository: string, name: string): string =>
  git(repository, 'rev-parse', name);
