import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * The diff view's replies handed by hand (E04-M02-S05), in a second view mounted over
 * the stage the way `changed-files-cost.spec.ts` mounts one: the view asks for a
 * row's details through `onDetails` and for a file's diff through `onFileDiff`, and is
 * handed whatever the case builds, in the order the case chooses.
 *
 * The first view's key listener is on the document and stays live when the second
 * is mounted, so every case here keeps the first view's details closed.
 *
 * What it holds: the reply drawn is the last one asked for, whichever order the
 * replies arrive in; a reply that arrives after the view closed draws nothing and
 * opens nothing; a failure of the read is shown in place of the body; and nothing a
 * reply holds is read as markup. What the view costs is `diff-view-cost.spec.ts`'s.
 */

const OPEN = '.diff:not([hidden])';

interface Hooks {
  details: ((reply: unknown) => void)[];
  diffs: {
    request: { path: string };
    resolve: (reply: unknown) => void;
    reject: (e: Error) => void;
  }[];
}

/** Mount the second view over the stage, fed the open repository's page. */
async function prepare(page: Page): Promise<void> {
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
        new Promise((resolve, reject) => {
          scope.hooks.diffs.push({ request: request as { path: string }, resolve, reject });
        }),
    );
  });
}

/** Open the second view's row for the merge, and hand it a reply holding `paths` as its files. */
async function showFiles(page: Page, paths: string[], time = 1): Promise<void> {
  const asked = await page.evaluate(
    () => (globalThis as unknown as { hooks: Hooks }).hooks.details.length,
  );
  await page.locator('.row', { hasText: 'merge the side' }).locator('.row__subject').click();
  await expect
    .poll(() =>
      page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.details.length),
    )
    .toBe(asked + 1);
  await page.evaluate(
    ([at, names, moment]) => {
      const scope = globalThis as unknown as { hooks: Hooks };
      const person = { name: 'A', email: 'a@x.invalid', time: moment, offsetMinutes: 0 };
      const files = names.map((path) => ({
        path,
        oldPath: null,
        status: 'modified',
        additions: 1,
        deletions: 0,
      }));
      scope.hooks.details[at]?.({
        ok: true,
        value: {
          hash: 'c'.repeat(40),
          parents: [],
          author: person,
          committer: person,
          message: 'm',
          files,
        },
      });
    },
    [asked, paths, time] as const,
  );
  await expect(page.locator('.files__row:not([hidden])')).toHaveCount(paths.length);
}

/** A successful diff reply of one hunk holding one added line, `text`. */
const replyWith = (text: string, extra: Record<string, unknown> = {}): unknown => ({
  ok: true,
  value: {
    path: 'x',
    oldPath: null,
    binary: false,
    hunks: [
      { oldStart: 1, oldLines: 0, newStart: 1, newLines: 1, lines: [{ kind: 'added', text }] },
    ],
    oldLacksFinalNewline: false,
    newLacksFinalNewline: false,
    truncated: false,
    ...extra,
  },
});

/** The text of every visible row of the view, and the head's title. */
function drawn(page: Page): Promise<{ title: string; texts: string[]; message: string }> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: {
        querySelector: (at: string) => { textContent: string; hidden: boolean };
        querySelectorAll: (at: string) => Iterable<{ textContent: string }>;
      };
    };
    const message = scope.document.querySelector('.diff__message');
    return {
      title: scope.document.querySelector('.diff__title').textContent,
      texts: [...scope.document.querySelectorAll('.diff__row:not([hidden]) .diff__text')].map(
        (cell) => cell.textContent,
      ),
      message: message.hidden ? '' : message.textContent,
    };
  });
}

/** Hand the `nth` request of the view a reply, or reject it with `error`. */
function answer(page: Page, nth: number, reply: unknown): Promise<void> {
  return page.evaluate(
    ([at, given]) => {
      (globalThis as unknown as { hooks: Hooks }).hooks.diffs[at]?.resolve(given);
    },
    [nth, reply] as const,
  );
}

/** How many diff requests the view has made. */
const asked = (page: Page): Promise<number> =>
  page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.diffs.length);

/** Click the file `path` in the pane and wait until the view asked for it. */
async function click(page: Page, path: string): Promise<void> {
  const before = await asked(page);
  await page.locator('.files__row:not([hidden]) .files__name', { hasText: path }).first().click();
  await expect.poll(() => asked(page)).toBe(before + 1);
}

/** Run `body` on the second view, the first view's details closed. */
async function withSecondView(body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await prepare(page);
    await body(page);
  });
}

test('the reply drawn is the last one asked for, whichever order the replies arrive in', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await showFiles(page, ['a.txt', 'b.txt']);
    for (const order of ['B then A', 'A then B'] as const) {
      const first = await asked(page);
      await click(page, 'a.txt');
      await click(page, 'b.txt');
      expect(await drawn(page), order).toEqual({
        title: 'b.txt',
        texts: [],
        message: 'Loading…',
      });
      if (order === 'B then A') {
        await answer(page, first + 1, replyWith('from B'));
        await expect
          .poll(async () => (await drawn(page)).texts, order)
          .toEqual(['@@ -1,0 +1,1 @@', 'from B']);
        await answer(page, first, replyWith('from A'));
      } else {
        await answer(page, first, replyWith('from A'));
        await page.waitForTimeout(200);
        expect((await drawn(page)).texts, order).toEqual([]);
        await answer(page, first + 1, replyWith('from B'));
      }
      await expect
        .poll(async () => (await drawn(page)).texts, order)
        .toEqual(['@@ -1,0 +1,1 @@', 'from B']);
      await page.waitForTimeout(200);
      expect(await drawn(page), order).toEqual({
        title: 'b.txt',
        texts: ['@@ -1,0 +1,1 @@', 'from B'],
        message: '',
      });
      await page.keyboard.press('Escape');
      await expect(page.locator(OPEN)).toHaveCount(0);
    }
  });
});

test('a file opened after the view was closed asks again, and the earlier reply draws nothing', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await showFiles(page, ['a.txt', 'b.txt']);
    for (const order of ['B then A', 'A then B'] as const) {
      const first = await asked(page);
      await click(page, 'a.txt');
      await page.keyboard.press('Escape');
      await expect(page.locator(OPEN)).toHaveCount(0);
      await click(page, 'b.txt');
      if (order === 'B then A') {
        await answer(page, first + 1, replyWith('from B'));
        await answer(page, first, replyWith('from A'));
      } else {
        await answer(page, first, replyWith('from A'));
        await answer(page, first + 1, replyWith('from B'));
      }
      await expect
        .poll(async () => (await drawn(page)).texts, order)
        .toEqual(['@@ -1,0 +1,1 @@', 'from B']);
      await page.waitForTimeout(200);
      expect(await drawn(page), order).toEqual({
        title: 'b.txt',
        texts: ['@@ -1,0 +1,1 @@', 'from B'],
        message: '',
      });
      await page.keyboard.press('Escape');
    }
    // A reply that arrives after the view closed draws nothing and opens nothing.
    const late = await asked(page);
    await click(page, 'a.txt');
    await page.locator('.diff__close').click();
    await expect(page.locator(OPEN)).toHaveCount(0);
    await answer(page, late, replyWith('too late'));
    await page.waitForTimeout(300);
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details:not([hidden])')).toHaveCount(1);
  });
});

test('a failure of the read is shown in place of the body, a cancelled one closes the view', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await showFiles(page, ['a.txt', 'b.txt', 'c.txt']);
    await click(page, 'a.txt');
    await answer(page, 0, { ok: false, kind: 'bad-request', message: 'the reason why' });
    await expect
      .poll(() => drawn(page))
      .toEqual({ title: 'a.txt', texts: [], message: 'the reason why' });
    await expect(page.locator(OPEN)).toHaveCount(1);
    await click(page, 'b.txt');
    await page.evaluate(() => {
      (globalThis as unknown as { hooks: Hooks }).hooks.diffs[1]?.reject(new Error('it rejected'));
    });
    await expect
      .poll(() => drawn(page))
      .toEqual({ title: 'b.txt', texts: [], message: 'it rejected' });
    await click(page, 'c.txt');
    await answer(page, 2, { ok: false, kind: 'cancelled', message: 'cancelled' });
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator('.details:not([hidden])')).toHaveCount(1);
  });
});

test('a path and a line are drawn as written, and add no element', async () => {
  test.setTimeout(240_000);
  const path = '<img src=x onerror=document.title=1>&amp;.txt';
  const line = '<img src=x onerror=document.title=1> &amp; <b>bold</b>';
  await withSecondView(async (page) => {
    await showFiles(page, [path]);
    await page.locator('.files__row:not([hidden]) .files__name').first().click();
    await expect.poll(() => asked(page)).toBe(1);
    await answer(page, 0, replyWith(line));
    await expect.poll(async () => (await drawn(page)).texts).toEqual(['@@ -1,0 +1,1 @@', line]);
    expect((await drawn(page)).title).toBe(path);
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
