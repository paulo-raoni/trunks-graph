import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * What the diff view costs (E04-M02-S05, item 9), with replies handed by hand to a
 * second view as `changed-files-cost.spec.ts` does for the files pane: the live row
 * elements stay within the pool's bound for a reply of 100 lines and for one of the
 * most rows a reply can give, the same number; a burst of scroll events costs one
 * redraw; an idle window schedules no frame, with a diff shown and with it closed;
 * and the time from a reply handed to the rows drawn is printed, five times each.
 * The first view's key listener stays live, so every case keeps its details closed.
 *
 * The pool's constants are written here as literals, 18 pixels a row and 6 rows of
 * overscan (`DIFF_ROW_HEIGHT` and `DIFF_OVERSCAN` of `src/ui/diff-body.ts`): this
 * file runs in a Node project with no DOM types, and a literal is a ratchet. The
 * cases add no budget.
 */

const [ROW_PX, OVERSCAN] = [18, 6];
const LINE_LIMIT = 5000;
const OPEN = '.diff:not([hidden])';

interface Hooks {
  details: ((reply: unknown) => void)[];
  diffs: {
    request: { path: string };
    resolve: (reply: unknown) => void;
    reject: (e: Error) => void;
  }[];
  frames: { registered: number; fired: number };
}

/** Mount the second view over the stage, fed the open repository's page, and count frames. */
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
      requestAnimationFrame: (call: (at: number) => void) => number;
    };
    const view = scope.gitGraphicalView.mount(scope.document.querySelector('.stage'));
    view.showPage((await scope.gitGraphical.refresh({})).value);
    scope.hooks = { details: [], diffs: [], frames: { registered: 0, fired: 0 } };
    view.onDetails((_target, answer) => scope.hooks.details.push(answer));
    view.onFileDiff(
      (request) =>
        new Promise((resolve, reject) => {
          scope.hooks.diffs.push({ request: request as { path: string }, resolve, reject });
        }),
    );
    const original = scope.requestAnimationFrame.bind(scope);
    scope.requestAnimationFrame = (call): number => {
      scope.hooks.frames.registered += 1;
      return original((at) => {
        scope.hooks.frames.fired += 1;
        call(at);
      });
    };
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

/** What the view holds now: every row element, the visible ones' tops, the body's size. */
function bodyOf(
  page: Page,
): Promise<{ elements: number; tops: number[]; room: number; height: number }> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: {
        querySelectorAll: (at: string) => Iterable<unknown>;
        querySelector: (at: string) => unknown;
      };
    };
    type Row = { hidden: boolean; getBoundingClientRect: () => { top: number } };
    type Box = { clientHeight: number; getBoundingClientRect: () => { top: number } };
    const rows = [...scope.document.querySelectorAll('.diff__row')] as Row[];
    const spacer = scope.document.querySelector('.diff__spacer') as Box;
    const body = scope.document.querySelector('.diff__body') as Box;
    const origin = spacer.getBoundingClientRect().top;
    const tops = rows
      .filter((row) => !row.hidden)
      .map((row) => Math.round(row.getBoundingClientRect().top - origin));
    return { elements: rows.length, tops, room: spacer.clientHeight, height: body.clientHeight };
  });
}

/** A reply of `lines` lines in one hunk, or of `LINE_LIMIT` lines in as many hunks. */
function bigReply(lines: number, hunks: boolean): unknown {
  const make = (index: number): unknown => ({
    kind: index % 2 === 0 ? 'added' : 'removed',
    text: `line ${String(index)}`,
  });
  return {
    ok: true,
    value: {
      path: 'x',
      oldPath: null,
      binary: false,
      hunks: hunks
        ? Array.from({ length: lines }, (_, index) => ({
            oldStart: index + 1,
            oldLines: 1,
            newStart: index + 1,
            newLines: 1,
            lines: [make(index)],
          }))
        : [
            {
              oldStart: 1,
              oldLines: lines,
              newStart: 1,
              newLines: lines,
              lines: Array.from({ length: lines }, (_, index) => make(index)),
            },
          ],
      oldLacksFinalNewline: false,
      newLacksFinalNewline: false,
      truncated: false,
    },
  };
}

/** Hand the `nth` request `reply` and say how long it took until the rows were drawn: two frames. */
function drawnIn(page: Page, nth: number, reply: unknown): Promise<number> {
  return page.evaluate(
    async ([at, given]) => {
      const scope = globalThis as unknown as {
        hooks: Hooks;
        performance: { now: () => number };
        requestAnimationFrame: (call: () => void) => number;
      };
      const frame = (): Promise<void> =>
        new Promise((done) => {
          scope.requestAnimationFrame(done);
        });
      const started = scope.performance.now();
      scope.hooks.diffs[at]?.resolve(given);
      await new Promise((done) => setTimeout(done, 0));
      await frame();
      await frame();
      return scope.performance.now() - started;
    },
    [nth, reply] as const,
  );
}

const frames = (page: Page): Promise<{ registered: number; fired: number }> =>
  page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.frames);

/** Scroll the body to each of `offsets`, announcing each step, in one task. */
function burst(page: Page, offsets: number[]): Promise<void> {
  return page.evaluate((steps) => {
    const scope = globalThis as unknown as {
      Event: new (type: string) => unknown;
      document: {
        querySelector: (at: string) => { scrollTop: number; dispatchEvent: (e: unknown) => void };
      };
    };
    const body = scope.document.querySelector('.diff__body');
    for (const step of steps) {
      body.scrollTop = step;
      body.dispatchEvent(new scope.Event('scroll'));
    }
  }, offsets);
}

test('the view keeps one pool of rows, however many lines a reply holds', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await showFiles(page, ['a.txt']);
    const counts: number[] = [];
    let nth = 0;
    for (const [lines, hunks] of [
      [100, false],
      [LINE_LIMIT, true],
    ] as const) {
      const times: string[] = [];
      for (let run = 0; run < 5; run += 1) {
        await click(page, 'a.txt');
        times.push((await drawnIn(page, nth, bigReply(lines, hunks))).toFixed(0));
        nth += 1;
      }
      process.stdout.write(
        `  ${String(lines)} lines in ${hunks ? 'as many hunks' : 'one hunk'}: ${times.join(', ')} ms\n`,
      );
      const bound = Math.ceil((await bodyOf(page)).height / ROW_PX) + 2 * OVERSCAN;
      const rows = hunks ? 2 * lines : lines + 1;
      for (const offset of [0, ROW_PX * 5, ROW_PX * Math.floor(rows / 2), 1e9]) {
        await burst(page, [offset]);
        await page.waitForTimeout(100);
        const body = await bodyOf(page);
        expect(body.elements, `${String(lines)} at ${String(offset)}`).toBeLessThanOrEqual(bound);
        expect(body.elements).toBeGreaterThan(0);
      }
      const end = await bodyOf(page);
      expect(Math.max(...end.tops) + ROW_PX).toBe(end.room);
      expect(end.room).toBe(rows * ROW_PX);
      counts.push(end.elements);
    }
    expect(counts[1]).toBe(counts[0]);
    expect(counts[0]).toBe(Math.ceil((await bodyOf(page)).height / ROW_PX) + 2 * OVERSCAN);
  });
});

test('a burst of scroll events costs one redraw, and an idle window schedules no frame', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await showFiles(page, ['a.txt']);
    await click(page, 'a.txt');
    await answer(page, 0, bigReply(LINE_LIMIT, false));
    await expect.poll(async () => (await bodyOf(page)).elements).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    const before = await frames(page);
    await burst(
      page,
      Array.from({ length: 25 }, (_, step) => 40_000 + step * 53),
    );
    await page.waitForTimeout(300);
    const after = await frames(page);
    process.stdout.write(
      `  burst of 25 scroll events: ${String(after.registered - before.registered)} frames, ${String(after.fired - before.fired)} run\n`,
    );
    expect(after.registered - before.registered).toBe(1);
    expect(after.fired - before.fired).toBe(1);
    await page.waitForTimeout(2000);
    expect(await frames(page)).toEqual(after);
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(0);
    await page.waitForTimeout(300);
    const closed = await frames(page);
    await page.waitForTimeout(2000);
    expect(await frames(page)).toEqual(closed);
  });
});
