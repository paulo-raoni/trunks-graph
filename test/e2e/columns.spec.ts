import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChildProcess } from 'node:child_process';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { Boxes, Column } from './columns-support';
import {
  boxes,
  choose,
  COLUMNS,
  drag,
  entry,
  frames,
  installCounters,
  counted,
  menu,
  openMenu,
  ROWS,
  rowsMatchHead,
  widths,
} from './columns-support';
import { ended, fixture, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';
import { removeProfile } from './support/profile';

/**
 * The columns (E01-M02-S09), in the built application on small fixtures: the
 * defaults, the head's menu, the commit order chosen from it, a drag, and what is
 * kept for the person. The chaos repository's cases are `columns-chaos.spec.ts`.
 */

test.describe.configure({ timeout: 240_000 });
test.afterEach(removeOwnFixtures);

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const small = (): string => fixture('details', 'script', 6);
const TEXT = ['date', 'author', 'commit'] as const;
const SHOWN = { date: 132, author: 148, commit: 84 };
const LABELS = { date: 'Date', author: 'Author', commit: 'Commit' };

const IDENTITY = [
  '-c',
  'commit.gpgsign=false',
  '-c',
  'user.name=Fixture',
  '-c',
  'user.email=f@f.invalid',
];
const DATE = ['merge feature', 'feature two', 'main four', 'feature one', 'commit 5'];
const TOPO = ['merge feature', 'feature two', 'feature one', 'main four', 'commit 5'];

/** Run git in `repository`, with raw dates when `at` is given. */
function git(repository: string, args: string[], at?: [number, number?]): void {
  const raw = (seconds: number): string => `${String(seconds)} +0000`;
  const dates = at && { GIT_AUTHOR_DATE: raw(at[0]), GIT_COMMITTER_DATE: raw(at[1] ?? at[0]) };
  const env = { ...process.env, ...dates };
  execFileSync('git', ['-C', repository, ...IDENTITY, ...args], { env });
}

/** A copy of `linear` with a branch merged back, whose order changes under *Topological*. */
function walked(): string {
  const repository = ownFixture('linear', 'linear', 5);
  const empty = (subject: string, at: [number, number?]): void => {
    git(repository, ['commit', '--quiet', '--allow-empty', '-m', subject], at);
  };
  git(repository, ['switch', '--quiet', '-c', 'feature']);
  empty('feature one', [1704362400]);
  empty('feature two', [1704448800, 1704794400]);
  git(repository, ['switch', '--quiet', 'main']);
  empty('main four', [1704535200]);
  git(
    repository,
    ['merge', '--quiet', '--no-ff', '--no-edit', '-m', 'merge feature', 'feature'],
    [1704880800],
  );
  return repository;
}

/** Launch on `repository`, wait for a row, run `body`, close. */
async function withWindow(repository: string, body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  });
}

test('at the default size the head and every row agree, and Date, Author and Commit are 132, 148 and 84', async () => {
  await withWindow(small(), async (page) => {
    await frames(page);
    expect(await rowsMatchHead(page)).toBe(true);
    const found = await widths(page);
    expect([found.date, found.author, found.commit]).toEqual([132, 148, 84]);
    await expect(page.locator('.graph__head')).toHaveCSS('cursor', 'auto');
    await expect(page.locator('.graph__divider--graph')).toHaveCSS('cursor', 'col-resize');
  });
});

test('a right-click on any heading opens the menu at the pointer, listing the columns and the orders', async () => {
  await withWindow(small(), async (page) => {
    for (const column of COLUMNS) {
      const point = await openMenu(page, column);
      const box = await menu(page).boundingBox();
      const window = await page.evaluate<number>('innerWidth');
      const wanted = Math.min(point.x, window - (box?.width ?? 0) - 4);
      expect(Math.abs((box?.x ?? -100) - wanted)).toBeLessThan(2);
      expect(Math.abs((box?.y ?? -100) - point.y)).toBeLessThan(2);
      await expect(menu(page).getByRole('menuitem')).toHaveText([
        '●Date',
        '●Author',
        '●Commit',
        '●Automatic Graph Width',
        '●Commit Date',
        'Author Date',
        'Topological',
      ]);
      await expect(menu(page).locator('.files__menu-heading')).toHaveText(['Commit Order']);
      await page.keyboard.press('Escape');
      await expect(menu(page)).toBeHidden();
    }
    await expect(page.locator('.files__menu')).toHaveCount(1);
  });
});

/**
 * Every column but the hidden one and Description keeps its width; a column between Description
 * and the hidden one moves right by the hidden column's width, as Description takes it, and one
 * after the hidden column does not move.
 */
function expectOthers(before: Boxes, hidden: Boxes, column: Column): void {
  const index = COLUMNS.indexOf(column);
  for (const other of COLUMNS.filter((name) => name !== column && name !== 'description')) {
    const at = COLUMNS.indexOf(other);
    const shifted = at > 1 && at < index ? SHOWN[column as 'date'] : 0;
    expect(hidden.head[at]?.[0]).toBeCloseTo((before.head[at]?.[0] ?? 0) + shifted, 1);
    expect(hidden.head[at]?.[1]).toBe(before.head[at]?.[1]);
  }
}

for (const column of TEXT) {
  test(`hiding ${column} from the menu draws it at 0 with Description wider, and showing it restores every box`, async () => {
    await withWindow(small(), async (page) => {
      const before = await boxes(page);
      const index = COLUMNS.indexOf(column);
      await choose(page, 'description', LABELS[column]);
      const hidden = await boxes(page);
      expect(hidden.head[index]?.[1]).toBe(0);
      expect(hidden.head[1]?.[1]).toBeCloseTo((before.head[1]?.[1] ?? 0) + SHOWN[column], 1);
      expectOthers(before, hidden, column);
      expect(await rowsMatchHead(page)).toBe(true);
      expect(hidden.rows.every((row) => row[index]?.[1] === 0)).toBe(true);
      await expect(page.locator(`.graph__heading--${column}`)).toHaveCSS('visibility', 'hidden');
      await expect(page.locator(`${ROWS} .row__cell`).nth(2)).toHaveClass(/row__author/);
      await expect(page.locator(`.graph__divider--${column}`)).toBeHidden();
      await choose(page, 'description', LABELS[column]);
      const again = await boxes(page);
      expect(again.head).toEqual(before.head);
      expect(await rowsMatchHead(page)).toBe(true);
    });
  });
}

test('choosing Topological from the menu reorders the rows and the panel reads it', async () => {
  await withWindow(walked(), async (page) => {
    const order = async (): Promise<string[]> => {
      const found: [number, string][] = [];
      for (const row of await page.locator(ROWS).all()) {
        const text = (await row.locator('.row__subject').textContent()) ?? '';
        if (DATE.includes(text)) found.push([(await row.boundingBox())?.y ?? -1, text]);
      }
      return found.sort(([a], [b]) => a - b).map(([, text]) => text);
    };
    expect(await order()).toEqual(DATE);
    await choose(page, 'author', 'Topological');
    await expect.poll(order).toEqual(TOPO);
    await page.getByRole('button', { name: 'Graph Options' }).click();
    await expect(page.getByRole('combobox', { name: 'Commit Order' })).toHaveValue('Topological');
    await page.keyboard.press('Escape');
    await openMenu(page, 'graph');
    await expect(entry(page, 'Topological')).toHaveText('●Topological');
  });
});

test('a drag moves each divider of a small table, and nothing is asked for while the pointer is only over the head', async () => {
  await withWindow(small(), async (page) => {
    await installCounters(page);
    const head = await page.locator('.graph__head').boundingBox();
    for (let x = 10; x < 1200; x += 100) {
      await page.mouse.move(x, (head?.y ?? 0) + 10);
    }
    expect(await counted(page)).toEqual({ frames: 0, timers: 0 });
    await frames(page);
    const start = await widths(page);
    await drag(page, 'date', 30);
    expect((await widths(page)).date).toBe(start.date - 30);
    await drag(page, 'graph', 40);
    expect((await widths(page)).graph).toBe(start.graph + 40);
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('the Graph width goes back to automatic by a double-click or by the menu, and a press alone changes nothing', async () => {
  await withWindow(small(), async (page) => {
    await frames(page);
    const automatic = (await widths(page)).graph;
    const graph = async (): Promise<number> => (await widths(page)).graph;
    const marked = async (): Promise<boolean> => {
      await openMenu(page, 'graph');
      const text = await entry(page, 'Automatic Graph Width').textContent();
      await page.keyboard.press('Escape');
      return text?.startsWith('\u25cf') ?? false;
    };
    expect(await marked()).toBe(true);
    await drag(page, 'graph', 0);
    expect([await graph(), await marked()]).toEqual([automatic, true]);
    await drag(page, 'graph', 50);
    expect([await graph(), await marked()]).toEqual([automatic + 50, false]);
    await drag(page, 'graph', 0);
    expect([await graph(), await marked()]).toEqual([automatic + 50, false]);
    await page.locator('.graph__divider--date').dblclick();
    await frames(page);
    expect(await graph()).toBe(automatic + 50);
    await page.locator('.graph__divider--graph').dblclick();
    await expect.poll(graph).toBe(automatic);
    expect(await marked()).toBe(true);
    await drag(page, 'graph', 50);
    await openMenu(page, 'graph');
    await entry(page, 'Automatic Graph Width').click();
    await expect.poll(graph).toBe(automatic);
    expect(await marked()).toBe(true);
    await expect(page.locator('.graph')).not.toHaveClass(/graph--cut/);
    await expect(page.locator('.graph__heading--graph')).not.toHaveAttribute('title', /.*/);
  });
});

const homes: string[] = [];
const children: ChildProcess[] = [];

test.afterEach(async () => {
  for (const child of children.splice(0)) await ended(child);
  for (const home of homes.splice(0)) await removeProfile(home);
});

/** Launch on `home` opening `repository`, run `body`, close, and require the process gone. */
async function on(
  home: string,
  repository: string,
  body: (page: Page) => Promise<void>,
): Promise<void> {
  const application = await electron.launch({
    args: ['.', repository, `--user-data-dir=${home}`],
    cwd: repositoryRoot,
  });
  children.push(application.process());
  try {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  } finally {
    await application.close();
  }
}

test('hidden columns and dragged widths are kept for the person, whichever repository is open', async () => {
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-columns-'));
  homes.push(home);
  await on(home, small(), async (page) => {
    await choose(page, 'description', 'Date');
    await drag(page, 'commit', 20);
    expect((await widths(page)).commit).toBe(64);
    const file = join(home, 'graph-options');
    await expect
      .poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : ''))
      .toMatch(/"dateColumn":\s*false[\s\S]*"commitWidth":\s*64/);
  });
  await on(home, fixture('branch-and-merge', 'branch-and-merge', 3), async (page) => {
    await frames(page);
    const found = await widths(page);
    expect([found.date, found.author, found.commit]).toEqual([0, 148, 64]);
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('a Graph width over 600 is kept and found again after a restart in the same profile', async () => {
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-columns-'));
  homes.push(home);
  const file = join(home, 'graph-options');
  let drawn = 0;
  await on(home, small(), async (page) => {
    await drag(page, 'graph', 700);
    drawn = (await widths(page)).graph;
    await expect
      .poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : ''))
      .toMatch(/"graphWidth":\s*[6-9]\d\d\b/);
  });
  // The window may draw the kept width a few pixels narrower than it was kept at.
  expect(drawn).toBeGreaterThan(600);
  await on(home, small(), async (page) => {
    await frames(page);
    expect((await widths(page)).graph).toBe(drawn);
    expect(await rowsMatchHead(page)).toBe(true);
  });
});
