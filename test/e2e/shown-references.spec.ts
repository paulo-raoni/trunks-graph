import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { ROW_HEIGHT } from '../../src/ui/geometry';

import { ended, fixture, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';
import { removeProfile } from './support/profile';

/**
 * The four switches that decide which references are shown (E01-M02-S04), in the
 * built application: Show Tags, Show Commits Only Referenced by Tags, Show
 * Stashes and Show Remote HEADs, each a checkbox of the Graph Options panel, and
 * the label `origin/HEAD` gets beside `origin/main`.
 *
 * What the switches do to the page read is held without a window by
 * `src/adapters/git-shown-references.spec.ts` and `src/contracts/`; this holds
 * what only the window shows. The copies of `details` each get a tag a branch
 * reaches and a commit only a new tag reaches, which no committed fixture has.
 * Every case but the relaunch one has a profile of its own through
 * `withOwnProfile`; the relaunch one passes its own `--user-data-dir`.
 */

const SLOW_TEST_MS = 240_000;
const ROWS = '.row:not([hidden])';
const ON_MAIN = 'on-main';
const ORPHAN = 'orphan-tag';
const NAMES = ['Show Tags', 'Show Commits Only Referenced by Tags', 'Show Stashes'];
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Every `git commit` and `git commit-tree` of this file is made unsigned, as a fixture's author. */
const IDENTITY = [
  '-c',
  'commit.gpgsign=false',
  '-c',
  'user.name=Fixture',
  '-c',
  'user.email=fixture@fixture.invalid',
];

const git = (repository: string, ...args: string[]): string =>
  execFileSync('git', ['-C', repository, ...IDENTITY, ...args], { encoding: 'utf8' }).trim();

/** The abbreviated object name the table shows for `revision`. */
const shortOf = (repository: string, revision: string): string =>
  git(repository, 'rev-parse', '--short=8', revision);

/** A copy of `details` with a tag a branch reaches and a commit only a tag reaches. */
function prepared(withOrphan = true): string {
  const repository = ownFixture('details', 'script', 6);
  git(repository, 'tag', ON_MAIN, 'main~1');
  if (withOrphan) {
    const orphan = git(repository, 'commit-tree', 'main^{tree}', '-p', 'main', '-m', 'only tagged');
    git(repository, 'tag', ORPHAN, orphan);
  }
  return repository;
}

/** The row holding a label whose name is exactly `name`. */
const rowOf = (page: Page, name: string): Locator =>
  page.locator(ROWS, { has: page.locator('.ref__name', { hasText: new RegExp(`^${name}$`) }) });

/** The row showing the object name `hash`. */
const rowOfHash = (page: Page, hash: string): Locator =>
  page.locator(ROWS, { has: page.locator('.row__hash', { hasText: hash }) });

/** A checkbox of the Graph Options panel, which is opened unless it is open. */
async function box(page: Page, name: string): Promise<Locator> {
  const button = page.getByRole('button', { name: 'Graph Options' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  return page.getByRole('checkbox', { name, exact: true });
}

/** Launch on `repository`, wait for a row, run `body`, close. */
async function withWindow(repository: string, body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  });
}

/** Set the table's scroll offset, without a DOM library in this file. */
async function scrollTo(page: Page, offset: number): Promise<void> {
  await page.locator('.graph__scroll').evaluate((each, top) => {
    (each as unknown as { scrollTop: number }).scrollTop = top;
  }, offset);
}

test.afterEach(removeOwnFixtures);

test('by default the tag-only commit, the tags and four checked boxes are shown', async () => {
  const repository = prepared();
  await withWindow(repository, async (page) => {
    await expect(rowOf(page, ORPHAN).locator('.ref--tag')).toBeVisible();
    await expect(rowOf(page, ON_MAIN).locator('.ref--tag')).toBeVisible();
    const order = [...NAMES, 'Show Remote HEADs'];
    for (const name of ['Show Remote Branches', ...order]) {
      await expect(await box(page, name)).toBeChecked();
    }
    await (await box(page, 'Show Remote Branches')).focus();
    for (const name of order) {
      await page.keyboard.press('Tab');
      await expect(page.getByRole('checkbox', { name, exact: true })).toBeFocused();
    }
  });
});

test('Show Commits Only Referenced by Tags removes the tag-only row and keeps the other tag', async () => {
  const repository = prepared();
  await withWindow(repository, async (page) => {
    const only = await box(page, 'Show Commits Only Referenced by Tags');
    await only.uncheck();
    await expect(rowOf(page, ORPHAN)).toHaveCount(0);
    await expect(rowOf(page, ON_MAIN).locator('.ref--tag')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Graph Options' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await only.check();
    await expect(rowOf(page, ORPHAN).locator('.ref--tag')).toBeVisible();
  });
});

test('Show Tags removes every tag label and the tag-only row, and keeps the commits of branches', async () => {
  const repository = prepared();
  const tagged = shortOf(repository, 'main~1');
  await withWindow(repository, async (page) => {
    const tags = await box(page, 'Show Tags');
    await tags.uncheck();
    await expect(page.locator(`${ROWS} .ref--tag`)).toHaveCount(0);
    await expect(rowOf(page, ORPHAN)).toHaveCount(0);
    await expect(rowOfHash(page, tagged)).toBeVisible();
    await tags.check();
    await expect(rowOf(page, ORPHAN).locator('.ref--tag')).toBeVisible();
    await expect(rowOf(page, ON_MAIN).locator('.ref--tag')).toBeVisible();
  });
});

test('Show Stashes removes the stash rows and the commit only a stash reaches', async () => {
  const repository = fixture('stashes', 'script', 3);
  const [stash, gone] = ['stash@{0}', 'stash@{1}^1'].map((name) => shortOf(repository, name));
  await withWindow(repository, async (page) => {
    await expect(page.locator(`${ROWS} .ref--stash`)).toHaveCount(2);
    const stashes = await box(page, 'Show Stashes');
    await stashes.uncheck();
    await expect(page.locator(`${ROWS} .ref--stash`)).toHaveCount(0);
    await expect(rowOfHash(page, stash ?? '')).toHaveCount(0);
    await expect(rowOfHash(page, gone ?? '')).toHaveCount(0);
    await stashes.check();
    await expect(page.locator(`${ROWS} .ref--stash`)).toHaveCount(2);
    await expect(rowOfHash(page, gone ?? '')).toBeVisible();
  });
});

test('Show Remote HEADs puts origin/HEAD before origin/main, and Show Remote Branches hides it', async () => {
  await withWindow(fixture('remotes', 'remotes', 5000), async (page) => {
    const row = rowOf(page, 'origin/main');
    await expect(row.locator('.ref .ref__name')).toHaveText(['origin/HEAD', 'origin/main']);
    const head = row.locator('.ref--remote-head');
    await expect(head.locator('.ref__name')).toHaveText('origin/HEAD');
    await expect(head.locator('.ref__icon svg')).toHaveCount(1);
    await expect(head.locator('.ref__name')).toHaveCSS('font-style', 'normal');
    const heads = await box(page, 'Show Remote HEADs');
    await heads.uncheck();
    await expect(page.locator(`${ROWS} .ref--remote-head`)).toHaveCount(0);
    await expect(row.locator('.ref__name')).toHaveText('origin/main');
    await heads.check();
    await expect(page.locator(`${ROWS} .ref--remote-head`)).toHaveCount(1);
    const remotes = await box(page, 'Show Remote Branches');
    await remotes.uncheck();
    await expect(page.locator(`${ROWS} .ref--remote-head`)).toHaveCount(0);
    await heads.uncheck();
    await expect(page.locator(`${ROWS} .ref--remote-head`)).toHaveCount(0);
    await expect(page.locator(`${ROWS} .ref--remote`)).toHaveCount(0);
  });
});

test('Show Tags is kept for the repository it was chosen on, and for no other', async () => {
  const [first, second] = [prepared(false), prepared(false)];
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-s04-profile-'));
  const onRepository = async (repository: string, body: (page: Page) => Promise<void>) => {
    const application = await electron.launch({
      args: ['.', repository, `--user-data-dir=${home}`],
      cwd: repositoryRoot,
    });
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
  try {
    await onRepository(first, async (page) => {
      await expect(rowOf(page, ON_MAIN).locator('.ref--tag')).toBeVisible();
      await (await box(page, 'Show Tags')).uncheck();
      await expect(page.locator(`${ROWS} .ref--tag`)).toHaveCount(0);
    });
    await onRepository(first, async (page) => {
      await expect(await box(page, 'Show Tags')).not.toBeChecked();
      await expect(page.locator(`${ROWS} .ref--tag`)).toHaveCount(0);
    });
    await onRepository(second, async (page) => {
      await expect(await box(page, 'Show Tags')).toBeChecked();
      await expect(rowOf(page, ON_MAIN).locator('.ref--tag')).toBeVisible();
    });
  } finally {
    await removeProfile(home);
  }
});

/** How many rows of `chaos` there are, and the rows one screen of the scan moves by. */
const [CHAOS_ROWS, SCREEN] = [3000, 20];

const [STASH, TAG] = [`${ROWS} .ref--stash`, `${ROWS} .ref--tag`];

/** The offsets, a screen apart, at which a stash label and a tag label were on screen. */
async function scanned(page: Page): Promise<{ stash: number[]; tag: number[] }> {
  const hits: { stash: number[]; tag: number[] } = { stash: [], tag: [] };
  for (let offset = 0; offset < CHAOS_ROWS * ROW_HEIGHT; offset += SCREEN * ROW_HEIGHT) {
    await scrollTo(page, offset);
    await page.waitForTimeout(100);
    if ((await page.locator(STASH).count()) > 0) hits.stash.push(offset);
    if ((await page.locator(TAG).count()) > 0) hits.tag.push(offset);
  }
  return hits;
}

/**
 * Scroll to `offset`, wait until the row drawn there is the one at that offset, and
 * then until no label of `selector` is on screen. A scroll is drawn a frame later, so
 * a count taken at once could be of the screen the scroll left, which holds no label.
 */
async function goneAt(page: Page, offset: number | undefined, selector: string): Promise<void> {
  const at = offset ?? 0;
  await scrollTo(page, at);
  await expect(page.locator(`${ROWS}[style*="translateY(${String(at)}px)"]`)).toBeVisible();
  await expect(page.locator(selector)).toHaveCount(0);
}

test('on chaos origin/HEAD sits by origin/main, and stashes and tags go and come back', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(fixture('chaos', 'chaos', 3000), async (page) => {
    // Scrolled a screen at a time from the top until a row labelled origin/main is on screen.
    const main = page.locator(ROWS, {
      has: page.locator('.ref__name', { hasText: /^origin\/main$/ }),
    });
    for (let offset = 0; offset < CHAOS_ROWS * ROW_HEIGHT && (await main.count()) === 0;) {
      await scrollTo(page, offset);
      await page.waitForTimeout(100);
      offset += SCREEN * ROW_HEIGHT;
    }
    await expect(main.locator('.ref .ref__name')).toHaveText(['origin/HEAD', 'origin/main']);
    const before = await scanned(page);
    expect(before.stash.length).toBeGreaterThan(0);
    expect(before.tag.length).toBeGreaterThan(0);
    // The old page still shows its labels until the new one arrives, so each is waited for gone first.
    await (await box(page, 'Show Stashes')).uncheck();
    await goneAt(page, before.stash[0], STASH);
    expect((await scanned(page)).stash).toEqual([]);
    await (await box(page, 'Show Tags')).uncheck();
    await goneAt(page, before.tag[0], TAG);
    expect(await scanned(page)).toEqual({ stash: [], tag: [] });
    await (await box(page, 'Show Stashes')).check();
    await (await box(page, 'Show Tags')).check();
    const again = await scanned(page);
    expect(again.stash.length).toBeGreaterThan(0);
    expect(again.tag.length).toBeGreaterThan(0);
  });
});
