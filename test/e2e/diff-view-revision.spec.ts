import { execFileSync } from 'node:child_process';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * A file's menu and the three views it offers (E04-M02-S06): the file's changes, its
 * text as it was at the commit, and its diff with the working file, all drawn in the
 * diff view of `diff-view.spec.ts`. On the `details` and `stashes` fixtures the replies
 * are git's own and are held against literals; in a second view fed by hand, as
 * `diff-view-race.spec.ts` feeds one, the entries are held to go through the view's own
 * opening, so that the reply drawn is the last one asked for and nothing a reply holds is
 * read as markup.
 *
 * The rows are read from the document: every row element that is not hidden, top to
 * bottom, each as its four cells joined by `|` (the old number, the new number, the sign
 * and the text), and its kind.
 */

/** Two frames: when a change of the pane's rows has been drawn. */
const FRAMES = 'new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))';

const TWO_PEOPLE = 'rename, delete, add and modify, by two people';
const OPEN = '.diff:not([hidden])';
const LEAF = 'deep/er/still/leaf.txt';
const ALL = ['View Diff', 'View File at This Revision', 'View Diff with Working File'];
const COPIES = ['Copy Absolute File Path', 'Copy Relative File Path'];
/** A commit's menu ends with this entry (E04-M02-S11); the uncommitted changes' has none. */
const TOOL = 'Open External Directory Diff';

/** The first seven characters of the commit `name` of the repository at `repository`. */
function shortHash(repository: string, name: string): string {
  const full = execFileSync('git', ['-C', repository, 'rev-parse', name], { encoding: 'utf8' });
  return full.trim().slice(0, 7);
}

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

/** What the view says besides its rows: the head's title, each note and the body's message. */
async function wordsOf(page: Page): Promise<{ title: string; notes: string[]; message: string }> {
  const message = page.locator('.diff__message');
  return {
    title: await page.locator('.diff__title').innerText(),
    notes: await page.locator('.diff__note').allInnerTexts(),
    message: (await message.isVisible()) ? await message.innerText() : '',
  };
}

/** Open the row whose subject is `subject`, in the list view of its files. */
async function openFiles(page: Page, subject: string): Promise<void> {
  await page.locator('.row', { hasText: subject }).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await page.locator('.details:not([hidden]) button[title="File List View"]').click();
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
}

/** Right-click the file `path` of the pane, and answer the entries of the menu that opens. */
async function entriesOf(page: Page, path: string): Promise<string[]> {
  await page.evaluate(FRAMES);
  const name = page.locator('.files__row:not([hidden]) .files__name', { hasText: path }).first();
  await name.click({ button: 'right' });
  await expect(page.locator('.files__menu:not([hidden])')).toBeVisible();
  return page.locator('.files__menu:not([hidden]) > *').allTextContents();
}

/** Choose the entry `label` of the menu that is open. */
async function choose(page: Page, label: string): Promise<void> {
  await page
    .locator('.files__menu:not([hidden]) > *', { hasText: new RegExp('^' + label + '$') })
    .click();
  await expect(page.locator('.files__menu')).toBeHidden();
}

/** Wait until the view is on `title` and has drawn its reply. */
async function drawnFor(page: Page, title: string): Promise<void> {
  await expect(page.locator('.diff__title')).toHaveText(title);
  await expect(page.locator('.diff__message')).toBeHidden();
}

test('a file’s menu lists the views of the file, then its actions, by the kind of file', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page, TWO_PEOPLE);
    const whole = [...ALL, 'Open File', ...COPIES, TOOL];
    for (const path of [LEAF, 'renamed.txt', 'added.txt']) {
      expect(await entriesOf(page, path), path).toEqual(whole);
      await page.keyboard.press('Escape');
    }
    expect(await entriesOf(page, 'delete-me.txt')).toEqual(['View Diff', ...COPIES, TOOL]);
    await openFiles(page, 'Uncommitted Changes');
    expect(await entriesOf(page, 'untracked ünï.txt')).toEqual([
      'View Diff',
      'Open File',
      ...COPIES,
    ]);
  });
});

test('each entry shows what it names, with the view left open between them', async () => {
  test.setTimeout(240_000);
  const repository = fixture('details', 'script', 6);
  const short = shortHash(repository, 'main~3');
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page, TWO_PEOPLE);
    const cases: [string, string, string[]][] = [
      ['View Diff', LEAF, ['|||@@ -1,1 +1,2 @@', '1|1||leaf', '|2|+|and a second line']],
      ['View File at This Revision', `${LEAF} at ${short}`, ['|1||leaf', '|2||and a second line']],
      [
        'View Diff with Working File',
        `${LEAF}: ${short} against the working file`,
        [
          '|||@@ -1,2 +1,3 @@',
          '1|1||leaf',
          '2|2||and a second line',
          '|3|+|and an uncommitted third',
        ],
      ],
    ];
    const coloured =
      '.diff__row--added:not([hidden]), .diff__row--removed:not([hidden]), .diff__row--hunk:not([hidden])';
    for (const [entry, title, rows] of cases) {
      await entriesOf(page, LEAF);
      await choose(page, entry);
      await drawnFor(page, title);
      await expect.poll(() => rowsOf(page), entry).toEqual(rows);
      if (entry === 'View File at This Revision') {
        await expect(page.locator(coloured)).toHaveCount(0);
      }
      expect(await wordsOf(page), entry).toEqual({ title, notes: [], message: '' });
      await expect(page.locator(`${OPEN}, .row--open`)).toHaveCount(2);
    }
  });
});

test('a stash’s untracked file is shown at its revision', async () => {
  test.setTimeout(240_000);
  const repository = fixture('stashes', 'script', 3);
  const short = shortHash(repository, 'stash@{0}');
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    const stash = 'On main: stash with an untracked file';
    await expect(page.locator('.row', { hasText: stash })).toBeVisible({ timeout: 60_000 });
    await openFiles(page, stash);
    expect(await entriesOf(page, 'untracked.txt')).toEqual([...ALL, 'Open File', ...COPIES, TOOL]);
    await choose(page, 'View File at This Revision');
    await drawnFor(page, `untracked.txt at ${short}`);
    await expect.poll(() => rowsOf(page)).toEqual(['|1||stashed and never added']);
  });
});

test('with a file’s text shown, a click on another file replaces it, and Escape closes the view alone', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
    await openFiles(page, TWO_PEOPLE);
    await entriesOf(page, 'added.txt');
    await choose(page, 'View File at This Revision');
    await expect.poll(() => rowsOf(page)).toEqual(['|1||added']);
    await page
      .locator('.files__row:not([hidden]) .files__name', { hasText: 'delete-me.txt' })
      .click();
    await drawnFor(page, 'delete-me.txt');
    await expect.poll(() => rowsOf(page)).toEqual(['|||@@ -1,1 +0,0 @@', '1||-|to be deleted']);
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details:not([hidden])')).toHaveCount(1);
  });
});

interface Hooks {
  details: ((reply: unknown) => void)[];
  diffs: { request: { path: string; compare: string }; resolve: (reply: unknown) => void }[];
}

/** Mount a second view over the stage, fed the open repository's page, its diffs answered by the case. */
async function mount(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const scope = globalThis as unknown as {
      document: { querySelector: (at: string) => unknown };
      gitGraphical: { refresh: (request: object) => Promise<{ value: unknown }> };
      gitGraphicalView: {
        mount: (root: unknown) => {
          showPage: (page: unknown) => void;
          onDetails: (l: (target: unknown, answer: (reply: unknown) => void) => void) => void;
          onFileDiff: (l: (request: unknown) => Promise<unknown>) => void;
        };
      };
      hooks: Hooks;
    };
    const view = scope.gitGraphicalView.mount(scope.document.querySelector('.stage'));
    view.showPage((await scope.gitGraphical.refresh({})).value);
    scope.hooks = { details: [], diffs: [] };
    view.onDetails((_target, answer) => scope.hooks.details.push(answer));
    view.onFileDiff(
      (request) =>
        new Promise((resolve) => {
          scope.hooks.diffs.push({
            request: request as Hooks['diffs'][number]['request'],
            resolve,
          });
        }),
    );
  });
}

/** Mount it, open the merge in it and hand it a reply holding `paths` as its files. */
async function prepare(page: Page, paths: string[]): Promise<void> {
  await mount(page);
  await page.locator('.row', { hasText: 'merge the side' }).locator('.row__subject').click();
  await expect
    .poll(() =>
      page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.details.length),
    )
    .toBe(1);
  await page.evaluate((names) => {
    const person = { name: 'A', email: 'a@x.invalid', time: 1, offsetMinutes: 0 };
    const files = names.map((path) => ({
      path,
      oldPath: null,
      status: 'modified',
      additions: 1,
      deletions: 0,
    }));
    const message = { hash: 'c'.repeat(40), parents: [], author: person, committer: person };
    (globalThis as unknown as { hooks: Hooks }).hooks.details[0]?.({
      ok: true,
      value: { ...message, message: 'm', files },
    });
  }, paths);
  await expect(page.locator('.files__row:not([hidden])')).toHaveCount(paths.length);
}

/** A successful reply of one hunk holding one added line, `text`. */
const replyWith = (text: string): unknown => ({
  ok: true,
  value: {
    path: 'x',
    oldPath: null,
    binary: false,
    hunks: [
      { oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, lines: [{ kind: 'added', text }] },
    ],
    oldLacksFinalNewline: false,
    newLacksFinalNewline: false,
    truncated: false,
  },
});

/** The requests the second view has made, and a way to answer the `nth`. */
const requests = (page: Page): Promise<{ path: string; compare: string }[]> =>
  page.evaluate(() =>
    (globalThis as unknown as { hooks: Hooks }).hooks.diffs.map((d) => d.request),
  );

const answer = (page: Page, nth: number, reply: unknown): Promise<void> =>
  page.evaluate(
    ([at, given]) => (globalThis as unknown as { hooks: Hooks }).hooks.diffs[at]?.resolve(given),
    [nth, reply] as const,
  );

test('an entry goes through the view’s own opening: the reply drawn is the last one asked for', async () => {
  test.setTimeout(240_000);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await prepare(page, ['a.txt', 'b.txt']);
    for (const order of ['text first', 'diff first'] as const) {
      const first = (await requests(page)).length;
      await entriesOf(page, 'a.txt');
      await choose(page, 'View File at This Revision');
      await page.locator('.files__row:not([hidden]) .files__name', { hasText: 'b.txt' }).click();
      await expect.poll(async () => (await requests(page)).length, order).toBe(first + 2);
      const asked = (await requests(page)).slice(first).map((one) => [one.path, one.compare]);
      expect(asked, order).toEqual([
        ['a.txt', 'at-revision'],
        ['b.txt', 'changes'],
      ]);
      const [text, diff] = [replyWith('the text of A'), replyWith('the diff of B')];
      const [early, late] = order === 'text first' ? [first, first + 1] : [first + 1, first];
      await answer(page, early, order === 'text first' ? text : diff);
      await answer(page, late, order === 'text first' ? diff : text);
      const rows = ['|||@@ -0,0 +1,1 @@', '|1|+|the diff of B'];
      await expect.poll(() => rowsOf(page), order).toEqual(rows);
      await page.waitForTimeout(200);
      expect([(await wordsOf(page)).title, await rowsOf(page)], order).toEqual(['b.txt', rows]);
      await page.keyboard.press('Escape');
      await expect(page.locator(OPEN)).toHaveCount(0);
    }
  });
});

test('a path and a line shown at a revision are drawn as written, and add no element', async () => {
  test.setTimeout(240_000);
  const path = '<img src=x onerror=document.title=1>&amp;.txt';
  const line = '<img src=x onerror=document.title=1> &amp; <b>bold</b>';
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await prepare(page, [path]);
    await entriesOf(page, path);
    await choose(page, 'View File at This Revision');
    await expect.poll(async () => (await requests(page)).length).toBe(1);
    await answer(page, 0, replyWith(line));
    await expect.poll(() => rowsOf(page)).toEqual([`|1||${line}`]);
    expect((await wordsOf(page)).title).toBe(`${path} at ccccccc`);
    const inside = await page.evaluate(() => {
      const scope = globalThis as unknown as {
        document: {
          title: string;
          querySelectorAll: (at: string) => Iterable<{ children: { length: number } }>;
        };
      };
      return {
        elements: [...scope.document.querySelectorAll('.diff img, .diff b')].length,
        withChildren: [...scope.document.querySelectorAll('.diff__text, .diff__title')].filter(
          (one) => one.children.length > 0,
        ).length,
        title: scope.document.title,
      };
    });
    expect(inside).toEqual({
      elements: 0,
      withChildren: 0,
      title: expect.not.stringMatching(/^1$/),
    });
  });
});
