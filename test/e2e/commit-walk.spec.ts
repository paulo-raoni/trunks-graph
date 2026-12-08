import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { RowFlag } from '../../src/contracts/index';
import { ROW_HEIGHT } from '../../src/ui/geometry';

import { ended, fixture, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';
import { removeProfile } from './support/profile';

/**
 * The order, first parent only, reflog commits and `.mailmap` of a repository's
 * selection (E01-M02-S05), in the built application: the list Commit Order and the
 * boxes Only Follow First Parent, Include Commits Mentioned by Reflogs and Use
 * Mailmap of the Graph Options panel.
 *
 * Each case builds the shape it asserts on on a copy of `linear`, every date in
 * git's raw form with its offset, and asks git itself for the order first. Every
 * case but the relaunch one has a profile of its own through `withOwnProfile`.
 * The layout of a reply of the bridge is read by a script run in the page, which
 * is a string because `tsconfig.node.json` has no DOM library.
 */

test.describe.configure({ timeout: 240_000 });

const ROWS = '.row:not([hidden])';
const TIP = 'commit 5';
const DATE = ['merge feature', 'feature two', 'main four', 'feature one', TIP];
const AUTHOR = ['merge feature', 'main four', 'feature two', 'feature one', TIP];
const TOPO = ['merge feature', 'feature two', 'feature one', 'main four', TIP];
const BOXES = ['Only Follow First Parent', 'Include Commits Mentioned by Reflogs', 'Use Mailmap'];
const FIRST_PARENT = { branches: null, showRemoteBranches: true, onlyFollowFirstParent: true };
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IDENTITY =
  '-c commit.gpgsign=false -c user.name=Fixture -c user.email=fixture@fixture.invalid';

/** Run git in `repository`, unsigned, the dates in raw form when `at` is given. */
function git(repository: string, args: string[], at?: [number, number?]): string {
  const raw = (seconds: number | undefined): string => `${String(seconds)} +0000`;
  const dates = at && { GIT_AUTHOR_DATE: raw(at[0]), GIT_COMMITTER_DATE: raw(at[1] ?? at[0]) };
  const options = { encoding: 'utf8', env: { ...process.env, ...dates } } as const;
  return execFileSync('git', ['-C', repository, ...IDENTITY.split(' '), ...args], options).trim();
}

const empty = (repository: string, subject: string, at: [number, number?], more: string[] = []) =>
  git(repository, ['commit', '--quiet', '--allow-empty', '-m', subject, ...more], at);

/** A copy of `linear` with a branch merged back, `feature` kept or not; `extras` adds an alias, a mailmap and a dropped commit. */
function prepared(feature = true, extras = false): string {
  const repository = ownFixture('linear', 'linear', 5);
  git(repository, ['switch', '--quiet', '-c', 'feature']);
  empty(repository, 'feature one', [1704362400]);
  empty(repository, 'feature two', [1704448800, 1704794400]);
  git(repository, ['switch', '--quiet', 'main']);
  empty(repository, 'main four', [1704535200]);
  merge(repository, [1704880800]);
  if (extras) {
    empty(repository, 'by an alias', [1704967200], ['--author=ana <ana@old.invalid>']);
    writeFileSync(
      join(repository, '.mailmap'),
      'Ana Lima <ana@new.invalid> ana <ana@old.invalid>\n',
    );
    git(repository, ['add', '--', '.mailmap']);
    empty(repository, 'add the mailmap', [1705053600]);
    empty(repository, 'dropped, only in reflog', [1705140000]);
    git(repository, ['reset', '--quiet', '--hard', 'HEAD~1']);
  }
  if (!feature) git(repository, ['branch', '-D', 'feature']);
  return repository;
}

/** Merge `feature` into the branch checked out, with a commit of its own. */
function merge(repository: string, at: [number]): void {
  git(
    repository,
    ['merge', '--quiet', '--no-ff', '--no-edit', '-m', 'merge feature', 'feature'],
    at,
  );
}

/** What git itself lists of the shape's five, in `option`'s order. */
const gitOrder = (repository: string, option: string): string[] =>
  git(repository, ['log', option, '--format=%s', '--branches', 'HEAD'])
    .split('\n')
    .filter((text) => DATE.includes(text));

/** Launch on `repository`, wait for a row, run `body`, close. */
async function withWindow(repository: string, body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  });
}

/** A control of the Graph Options panel, which is opened unless it is open. */
async function control(page: Page, name: string): Promise<Locator> {
  const button = page.getByRole('button', { name: 'Graph Options' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  return name === 'Commit Order'
    ? page.getByRole('combobox', { name })
    : page.getByRole('checkbox', { name, exact: true });
}

const subject = (page: Page, text: string | RegExp): Locator =>
  page.locator('.row__subject', { hasText: text });

/** The shape's five subjects, in the order the table shows them, top to bottom. */
async function order(page: Page): Promise<string[]> {
  const found: [number, string][] = [];
  for (const row of await page.locator(ROWS).all()) {
    const text = (await row.locator('.row__subject').textContent()) ?? '';
    if (DATE.includes(text)) found.push([(await row.boundingBox())?.y ?? -1, text]);
  }
  return found.sort(([a], [b]) => a - b).map(([, text]) => text);
}

/** Ask the bridge for a page and read the layout of the rows named by `subjects`, `''` being the last. */
async function replied(
  page: Page,
  call: string,
  argument: object,
  subjects: string[],
): Promise<{ own: boolean; clipped: boolean }[]> {
  return page.evaluate<{ own: boolean; clipped: boolean }[]>(`(async () => {
    const { commits: c, layout: l } = (await gitGraphical.${call}(${JSON.stringify(argument)})).value;
    const texts = Array.from({ length: c.count }, (_, r) => c.subjects.slice(c.subjectOffsets[r], c.subjectOffsets[r + 1]));
    return ${JSON.stringify(subjects)}.map((each) => {
      const at = (each === '' ? c.count - 1 : texts.indexOf(each)) + l.rowCount - c.count;
      let own = true;
      for (let s = l.segmentOffsets[at]; s < l.segmentOffsets[at + 1]; s += 1) {
        own = own && l.segmentFromLane[s] === l.laneIndex[at] && l.segmentToLane[s] === l.laneIndex[at];
      }
      return { own, clipped: (l.flags[at] & ${String(RowFlag.ClipAboveVertex)}) !== 0 };
    });
  })()`);
}

test.afterEach(removeOwnFixtures);

test('Commit Order starts on Commit Date, the boxes unchecked, and reads each order', async () => {
  const repository = prepared();
  for (const [option, rows] of [
    ['--date-order', DATE],
    ['--author-date-order', AUTHOR],
    ['--topo-order', TOPO],
  ] as const) {
    expect(gitOrder(repository, option)).toEqual(rows);
  }
  await withWindow(repository, async (page) => {
    const list = await control(page, 'Commit Order');
    await expect(list).toHaveValue('Commit Date');
    for (const name of BOXES) await expect(await control(page, name)).not.toBeChecked();
    await page.getByRole('checkbox', { name: 'Show Remote HEADs', exact: true }).focus();
    for (const name of ['Commit Order', ...BOXES]) {
      await page.keyboard.press('Tab');
      await expect(await control(page, name)).toBeFocused();
    }
    const gear = page.getByRole('button', { name: 'Graph Options' });
    for (const [choice, rows] of [
      ['Commit Date', DATE],
      ['Author Date', AUTHOR],
      ['Topological', TOPO],
      ['Commit Date', DATE],
    ] as const) {
      await list.selectOption(choice);
      await expect.poll(() => order(page)).toEqual(rows);
      await expect(gear).toHaveAttribute('aria-expanded', 'true');
    }
  });
});

test('Only Follow First Parent drops a deleted branch, and draws the merge to a kept one', async () => {
  await withWindow(prepared(false), async (page) => {
    const box = await control(page, 'Only Follow First Parent');
    await box.check();
    await expect(subject(page, 'merge feature')).toBeVisible();
    await expect(subject(page, /^feature (one|two)$/)).toHaveCount(0);
    for (const reply of [{ selection: FIRST_PARENT }, {}]) {
      expect((await replied(page, 'refresh', reply, ['merge feature']))[0]?.own).toBe(true);
    }
    await box.uncheck();
    await expect(subject(page, 'feature two')).toBeVisible();
  });
  await withWindow(prepared(true), async (page) => {
    await (await control(page, 'Only Follow First Parent')).check();
    await expect(subject(page, 'feature one')).toBeVisible();
    for (const reply of [{ selection: FIRST_PARENT }, {}]) {
      const [row, two] = await replied(page, 'refresh', reply, ['merge feature', 'feature two']);
      expect([row?.own, two?.clipped]).toEqual([false, false]);
    }
  });
});

test('Only Follow First Parent starts over on a Load More once the merged branch is deleted', async () => {
  const repository = ownFixture('linear', 'linear', 5);
  git(repository, ['switch', '--quiet', '-c', 'feature']);
  empty(repository, 'feature tip', [1700001000]);
  git(repository, ['switch', '--quiet', 'main']);
  const tip = git(repository, ['rev-parse', 'main']);
  const commit = (at: number): string =>
    `commit refs/heads/main\ncommitter Fixture <fixture@fixture.invalid> ${String(1704000000 + 60 * at)} +0000\ndata 4\nrun\n${at === 0 ? `from ${tip}\n` : ''}\n`;
  const input = `${Array.from({ length: 320 }, (_, at) => commit(at)).join('')}done\n`;
  execFileSync('git', ['-C', repository, 'fast-import', '--done', '--quiet'], { input });
  git(repository, ['reset', '--quiet', '--hard', 'main']);
  merge(repository, [1705000000]);
  const listed = git(repository, [
    'log',
    '--first-parent',
    '--date-order',
    '--format=%s',
    '--branches',
    'HEAD',
  ]);
  expect(listed.split('\n').indexOf('feature tip')).toBeGreaterThanOrEqual(300);
  await withWindow(repository, async (page) => {
    await (await control(page, 'Only Follow First Parent')).check();
    const first = await replied(page, 'refresh', { selection: FIRST_PARENT }, ['merge feature']);
    expect(first[0]?.own).toBe(false);
    git(repository, ['branch', '-D', 'feature']);
    const more = await replied(page, 'loadMoreCommits', { count: 300 }, ['merge feature', '']);
    expect(more.map((row) => row.own)).toEqual([true, true]);
  });
});

test('reflog commits come in on every branch only, and the mailmap maps rows and details', async () => {
  const repository = prepared(true, true);
  expect(git(repository, ['log', '--reflog', '--format=%s'])).toContain('dropped, only in reflog');
  await withWindow(repository, async (page) => {
    const dropped = subject(page, 'dropped, only in reflog');
    await expect(dropped).toHaveCount(0);
    await (await control(page, 'Include Commits Mentioned by Reflogs')).check();
    await expect(dropped).toBeVisible();
    await page.getByRole('button', { name: /^Branches:/ }).click();
    const list = page.getByRole('listbox', { name: 'Branches' });
    await list.getByRole('option', { name: 'main', exact: true }).click();
    await expect(dropped).toHaveCount(0);
    const row = page.locator('.row', { hasText: 'by an alias' });
    await expect(row.locator('.row__cell').nth(2)).toHaveText('ana');
    await (await control(page, 'Use Mailmap')).check();
    await expect(row.locator('.row__cell').nth(2)).toHaveText('Ana Lima');
    await row.locator('.row__subject').click();
    const author = page.locator('.details__info > .details__line', { hasText: /^Author:/ });
    await expect(author).toHaveText('Author: Ana Lima <ana@new.invalid>');
  });
});

test('the order and first parent are kept for the repository they were chosen on, and no other', async () => {
  const [first, second] = [prepared(true), prepared(true)];
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-s05-profile-'));
  const onRepository = async (repository: string, body: (page: Page) => Promise<void>) => {
    const args = ['.', repository, `--user-data-dir=${home}`];
    const application = await electron.launch({ args, cwd: repositoryRoot });
    const child = application.process();
    try {
      const page = await application.firstWindow();
      await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
      await body(page);
    } finally {
      await application.close();
      await ended(child);
    }
  };
  const holds = async (page: Page, choice: string, checked: boolean, rows: string[]) => {
    await expect(await control(page, 'Commit Order')).toHaveValue(choice);
    await expect(await control(page, 'Only Follow First Parent')).toBeChecked({ checked });
    expect(await order(page)).toEqual(rows);
  };
  try {
    await onRepository(first, async (page) => {
      await (await control(page, 'Only Follow First Parent')).check();
      // Last, because it is the choice that moves the rows: the request it makes carries both, so
      // waiting for its rows waits for the record holding both.
      await (await control(page, 'Commit Order')).selectOption('Topological');
      await expect.poll(() => order(page)).toEqual(TOPO);
    });
    await onRepository(first, (page) => holds(page, 'Topological', true, TOPO));
    await onRepository(second, (page) => holds(page, 'Commit Date', false, DATE));
  } finally {
    await removeProfile(home);
  }
});

test('at the window minimum the open panel lies inside the window and Use Mailmap is reached', async () => {
  await withOwnProfile({ open: prepared() }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(720, 420);
    });
    const panel = page.locator('.graph-options__panel');
    const inside = async (): Promise<boolean> => {
      const [w, h, sideways] = await page.evaluate<[number, number, boolean]>(
        '[innerWidth, innerHeight, document.documentElement.scrollWidth > document.documentElement.clientWidth]',
      );
      const box = await panel.boundingBox();
      return (
        !sideways &&
        !!box &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= w &&
        box.y + box.height <= h
      );
    };
    await (await control(page, 'Include Commits Mentioned by Reflogs')).focus();
    await expect.poll(inside).toBe(true);
    await page.keyboard.press('Tab');
    await expect(await control(page, 'Use Mailmap')).toBeFocused();
    // Inside the panel's client area: its scrollbars and border are not visible room.
    const visible = await page.evaluate<boolean>(`(() => {
      const p = document.querySelector('.graph-options__panel'), q = p.getBoundingClientRect(), c = document.activeElement.getBoundingClientRect();
      return c.top >= q.top + p.clientTop && c.bottom <= q.top + p.clientTop + p.clientHeight && p.scrollWidth <= p.clientWidth;
    })()`);
    expect(visible).toBe(true);
  });
});

test('on chaos each order and first parent redraw the table, and everything is put back', async () => {
  await withWindow(fixture('chaos', 'chaos', 3000), async (page) => {
    const screens = async (): Promise<void> => {
      for (let offset = 0; offset < 300 * ROW_HEIGHT; offset += 20 * ROW_HEIGHT) {
        await page.evaluate(
          `document.querySelector('.graph__scroll').scrollTop = ${String(offset)}`,
        );
        await page.waitForTimeout(100);
        expect(await page.locator(ROWS).count()).toBeGreaterThan(0);
      }
      await expect(page.locator('.failure')).toBeHidden();
    };
    const list = await control(page, 'Commit Order');
    for (const choice of ['Author Date', 'Topological', 'Commit Date']) {
      await list.selectOption(choice);
      await screens();
    }
    for (const checked of [true, false]) {
      await (await control(page, 'Only Follow First Parent')).setChecked(checked);
      await screens();
    }
    await expect(list).toHaveValue('Commit Date');
  });
});
