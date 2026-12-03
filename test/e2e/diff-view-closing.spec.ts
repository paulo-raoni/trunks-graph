import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * The diff view does not outlive its details (E04-M02-S05, item 7), and the refusal
 * of an edited move is shown. One case for each way the details close or stop being
 * of the same target: Escape, the view's own button, the area's button, another row
 * opened from a parent link, a page that no longer holds the row, another repository
 * opened, a Refresh's re-read of the uncommitted changes, and, in a second view fed
 * by hand, a cancelled reply and another row opened. Each holds the view hidden, the
 * area where the place in force puts it or hidden, and that opening the area again
 * shows no diff.
 */

/** Two frames: when a change of the pane's rows has been drawn (as `changed-files.spec.ts` waits). */
const FRAMES = 'new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))';

const TWO_PEOPLE = 'rename, delete, add and modify, by two people';
const MOVE_ON = 'move main on';
const OPEN = '.diff:not([hidden])';
const AREA = '.details:not([hidden])';

async function withWindow(
  body: (page: Page, application: ElectronApplication) => Promise<void>,
  open = fixture('details', 'script', 6),
): Promise<void> {
  await withOwnProfile({ open }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await body(page, application);
  });
}

/** Open the row whose subject holds `subject`, in the list view of its files. */
async function openFiles(page: Page, subject: string): Promise<void> {
  await page.locator('.row', { hasText: subject }).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await page.locator(`${AREA} button[title="File List View"]`).click();
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
}

/** Click the first file of the pane and wait until the view is drawn. */
async function showDiff(page: Page, file = ''): Promise<void> {
  // Two frames first, as `clickFile` of `diff-view.spec.ts` says why.
  await page.evaluate(FRAMES);
  await page.locator('.files__row:not([hidden]) .files__name', { hasText: file }).first().click();
  await expect(page.locator(OPEN)).toHaveCount(1);
  await expect(page.locator('.details--docked')).toHaveCount(1);
}

/** The view is hidden, and the area is where the place in force puts it: inline, under its row. */
async function backInline(page: Page): Promise<void> {
  await expect(page.locator(OPEN)).toHaveCount(0);
  await expect(page.locator(AREA)).toHaveCount(1);
  await expect(page.locator('.details--docked')).toHaveCount(0);
  await expect(page.locator('.graph__spacer > .details')).toHaveCount(1);
}

/** The view is hidden, the area is hidden, and opening the row again draws no diff. */
async function closedFor(page: Page, subject: string): Promise<void> {
  await expect(page.locator(OPEN)).toHaveCount(0);
  await expect(page.locator(AREA)).toHaveCount(0);
  await page.locator('.row', { hasText: subject }).locator('.row__subject').click();
  await expect(page.locator(AREA)).toHaveCount(1);
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await expect(page.locator(OPEN)).toHaveCount(0);
  await expect(page.locator('.details--docked')).toHaveCount(0);
}

test('Escape and the view’s own button close the view and leave the details open', async () => {
  test.setTimeout(240_000);
  await withWindow(async (page) => {
    await openFiles(page, TWO_PEOPLE);
    await showDiff(page);
    await page.keyboard.press('Escape');
    await backInline(page);
    await showDiff(page);
    await page.locator('.diff__close').click();
    await backInline(page);
  });
});

test('the area’s own close button closes the view with the details', async () => {
  test.setTimeout(240_000);
  await withWindow(async (page) => {
    await openFiles(page, TWO_PEOPLE);
    await showDiff(page);
    await page.locator(`${AREA} .details__close`).click();
    await closedFor(page, TWO_PEOPLE);
  });
});

test('a parent link opens another row and closes the view', async () => {
  test.setTimeout(240_000);
  await withWindow(async (page) => {
    await openFiles(page, TWO_PEOPLE);
    const before = await page.locator('.details__info').innerText();
    await showDiff(page);
    await page.locator('.details__link').first().click();
    await expect(page.locator('.details__info')).not.toHaveText(before);
    await expect(page.locator('.details__info')).not.toHaveText('Loading…');
    await backInline(page);
    await expect(page.locator('.row--open .row__subject')).toHaveText('begin the details history');
  });
});

test('a page that no longer holds the row closes the view and the details', async () => {
  test.setTimeout(240_000);
  await withWindow(async (page) => {
    await openFiles(page, MOVE_ON);
    await showDiff(page);
    await page.locator('.branches__box').click();
    await page.locator('.branches__popup [role=option]', { hasText: /^side$|^\W*side$/ }).click();
    await expect(page.locator('.row', { hasText: MOVE_ON })).toHaveCount(0);
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator(AREA)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.locator('.branches__box').click();
    await page.locator('.branches__popup [role=option]', { hasText: 'Show All' }).click();
    await closedFor(page, MOVE_ON);
  });
});

test('another repository opened closes the view and the details', async () => {
  test.setTimeout(240_000);
  await withWindow(async (page, application) => {
    await openFiles(page, TWO_PEOPLE);
    await showDiff(page);
    const other = fixture('stashes', 'script', 3);
    await application.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = (): Promise<{ canceled: boolean; filePaths: string[] }> =>
        Promise.resolve({ canceled: false, filePaths: [chosen] });
    }, other);
    await page.getByRole('button', { name: 'Open Repository' }).click();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toHaveCount(0, {
      timeout: 90_000,
    });
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator(AREA)).toHaveCount(0);
    await page.locator('.row:not([hidden]) .row__subject').first().click();
    await expect(page.locator(AREA)).toHaveCount(1);
    await expect(page.locator(OPEN)).toHaveCount(0);
  });
});

test('a Refresh’s re-read of the uncommitted changes closes the view and keeps the details', async () => {
  test.setTimeout(240_000);
  await withWindow(async (page) => {
    await openFiles(page, 'Uncommitted Changes');
    await showDiff(page, 'untracked');
    await page.getByRole('button', { name: 'Refresh' }).click();
    await backInline(page);
    await expect(page.locator('.details__info')).toHaveText('Displaying all uncommitted changes.');
    await page.locator(`${AREA} .details__close`).click();
    await closedFor(page, 'Uncommitted Changes');
  });
});

interface Hooks {
  details: ((reply: unknown) => void)[];
  diffs: { resolve: (reply: unknown) => void }[];
  second: { toggleDetails: (row: number) => void; rereadUncommitted: () => void };
}

/** Mount the second view, fed by hand, and open its merge row with two files. */
async function withSecondView(body: (page: Page) => Promise<void>): Promise<void> {
  await withWindow(async (page) => {
    await page.evaluate(async () => {
      const scope = globalThis as unknown as {
        document: { querySelector: (at: string) => unknown };
        gitGraphical: { refresh: (request: object) => Promise<{ value: unknown }> };
        gitGraphicalView: {
          mount: (root: unknown) => {
            showPage: (page: unknown) => void;
            onDetails: (l: (target: unknown, answer: (reply: unknown) => void) => void) => void;
            onFileDiff: (l: (request: unknown) => Promise<unknown>) => void;
            toggleDetails: (row: number) => void;
            rereadUncommitted: () => void;
          };
        };
        hooks: Hooks;
      };
      const view = scope.gitGraphicalView.mount(scope.document.querySelector('.stage'));
      view.showPage((await scope.gitGraphical.refresh({})).value);
      scope.hooks = { details: [], diffs: [], second: view };
      view.onDetails((_target, answer) => scope.hooks.details.push(answer));
      view.onFileDiff(
        () =>
          new Promise((resolve) => {
            scope.hooks.diffs.push({ resolve });
          }),
      );
    });
    await body(page);
  });
}

/** Hand the `nth` details request of the second view a reply of two files. */
function handDetails(page: Page, nth: number, reply?: unknown): Promise<void> {
  return page.evaluate(
    ([at, given]) => {
      const scope = globalThis as unknown as { hooks: Hooks };
      const person = { name: 'A', email: 'a@x.invalid', time: 1, offsetMinutes: 0 };
      const files = ['a.txt', 'b.txt'].map((path) => ({
        path,
        oldPath: null,
        status: 'modified',
        additions: 1,
        deletions: 0,
      }));
      scope.hooks.details[at]?.(
        given ?? {
          ok: true,
          value: {
            hash: 'c'.repeat(40),
            parents: [],
            author: person,
            committer: person,
            message: 'm',
            files,
          },
        },
      );
    },
    [nth, reply ?? null] as const,
  );
}

async function showSecondDiff(page: Page): Promise<void> {
  await page.locator('.row', { hasText: 'merge the side' }).locator('.row__subject').click();
  await expect
    .poll(() =>
      page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.details.length),
    )
    .toBe(1);
  await handDetails(page, 0);
  await page.locator('.files__row:not([hidden]) .files__name', { hasText: 'a.txt' }).click();
  await expect
    .poll(() => page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.diffs.length))
    .toBe(1);
  await page.evaluate(() => {
    (globalThis as unknown as { hooks: Hooks }).hooks.diffs[0]?.resolve({
      ok: true,
      value: {
        path: 'a.txt',
        oldPath: null,
        binary: true,
        hunks: [],
        oldLacksFinalNewline: false,
        newLacksFinalNewline: false,
        truncated: false,
      },
    });
  });
  await expect(page.locator(OPEN)).toHaveCount(1);
}

test('another row opened through toggleDetails closes the view, and a cancelled reply closes both', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await showSecondDiff(page);
    await page.evaluate(() => {
      (globalThis as unknown as { hooks: Hooks }).hooks.second.toggleDetails(2);
    });
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details--docked')).toHaveCount(0);
    await expect(page.locator(AREA)).toHaveCount(1);
    // The uncommitted changes' re-read, answered with a cancellation, closes the details and the view.
    await page.evaluate(() => {
      (globalThis as unknown as { hooks: Hooks }).hooks.second.toggleDetails(0);
    });
    await expect
      .poll(() =>
        page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.details.length),
      )
      .toBe(3);
    await handDetails(page, 2, {
      ok: true,
      value: {
        files: [{ path: 'a.txt', oldPath: null, status: 'modified', additions: 1, deletions: 0 }],
      },
    });
    await page.locator('.files__row:not([hidden]) .files__name').first().click();
    await expect(page.locator(OPEN)).toHaveCount(1);
    await page.evaluate(() => {
      (globalThis as unknown as { hooks: Hooks }).hooks.second.rereadUncommitted();
    });
    await expect
      .poll(() =>
        page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.details.length),
      )
      .toBe(4);
    await handDetails(page, 3, { ok: false, kind: 'cancelled', message: 'cancelled' });
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator(AREA)).toHaveCount(0);
  });
});

test('the refusal of an edited move is shown in place of the body, with the pair in the head', async () => {
  test.setTimeout(240_000);
  const repository = mkdtempSync(join(tmpdir(), 'git-graphical-refusal-e2e-'));
  const git = (...args: string[]): void => {
    const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
    const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
    execFileSync('git', ['-C', repository, ...identity, ...options, ...args], { stdio: 'ignore' });
  };
  const lines = Array.from({ length: 20 }, (_, index) => `line number ${String(index + 1)} of x\n`);
  try {
    // `x` committed, replaced by `x/a.txt` with the same content and staged, then a line appended and not staged.
    git('init', '--quiet', '--initial-branch=main');
    writeFileSync(join(repository, 'x'), lines.join(''));
    git('add', '--all');
    git('commit', '--quiet', '-m', 'first');
    rmSync(join(repository, 'x'));
    mkdirSync(join(repository, 'x'));
    writeFileSync(join(repository, 'x', 'a.txt'), lines.join(''));
    git('add', '--all');
    appendFileSync(join(repository, 'x', 'a.txt'), 'an edit that is not staged\n');
    await withWindow(async (page) => {
      await openFiles(page, 'Uncommitted Changes');
      // The list pairs the two as a rename, so that a change of pairing fails here and not below.
      const row = page.locator('.files__row:not([hidden])', { hasText: 'x/a.txt' });
      await expect(row).toHaveAttribute('title', 'x/a.txt\nRenamed (x → x/a.txt)');
      await row.locator('.files__name').click();
      await expect(page.locator('.diff__title')).toHaveText('x → x/a.txt');
      await expect(page.locator('.diff__message')).toBeVisible();
      await expect(page.locator('.diff__message')).toHaveText(
        '`x/a.txt` has changes that are not staged, which a move is not read with.',
      );
      await expect(page.locator(OPEN)).toHaveCount(1);
      await expect(page.locator('.diff__row:not([hidden])')).toHaveCount(0);
    }, repository);
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
});
