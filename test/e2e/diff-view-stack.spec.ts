import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * What the diff view stacks over and what it keeps (E04-M02-S05), in a second view fed
 * by hand as `diff-view-race.spec.ts` feeds one, with sixty files so that the files
 * pane scrolls and a message of eighty lines so that the info pane does: the area keeps
 * the scroll of both when it changes home, the list's sticky head is under the view past
 * the Graph heading and the Branches list over it, and the panel dragged to its room leaves the view a head and
 * a body of three rows to read, the notes scrolling above it.
 *
 * The constants are literals: 18 pixels a diff row (`DIFF_ROW_HEIGHT` of
 * `src/ui/diff-body.ts`) and 24 a list row (`ROW_HEIGHT` of `src/ui/geometry.ts`).
 */

const [DIFF_ROW, LIST_ROW] = [18, 24];
const OPEN = '.diff:not([hidden])';
const NAMES = Array.from({ length: 60 }, (_, index) => `f${String(index).padStart(2, '0')}.txt`);

interface Hooks {
  details: ((reply: unknown) => void)[];
  diffs: { resolve: (reply: unknown) => void }[];
}

/** Mount the second view over the stage, fed the open repository's page. */
async function prepare(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const scope = globalThis as unknown as {
      document: { querySelector: (at: string) => unknown };
      gitGraphical: {
        refresh: (request: object) => Promise<{ value: unknown }>;
        chooseDetailsOptions: (options: object) => Promise<unknown>;
      };
      gitGraphicalView: {
        mount: (root: unknown) => {
          showPage: (page: unknown) => void;
          onDetails: (l: (target: unknown, answer: (reply: unknown) => void) => void) => void;
          onFileDiff: (l: (request: unknown) => Promise<unknown>) => void;
          onOptions: (listener: (options: object) => void) => void;
        };
      };
      hooks: Hooks;
    };
    const view = scope.gitGraphicalView.mount(scope.document.querySelector('.stage'));
    view.showPage((await scope.gitGraphical.refresh({})).value);
    scope.hooks = { details: [], diffs: [] };
    // As the renderer's `connectKept` does for the first view: the main process keeps what is chosen.
    view.onOptions((options) => {
      void scope.gitGraphical.chooseDetailsOptions(options);
    });
    view.onDetails((_target, answer) => scope.hooks.details.push(answer));
    view.onFileDiff(
      () =>
        new Promise((resolve) => {
          scope.hooks.diffs.push({ resolve });
        }),
    );
  });
}

/** Open the second view's merge row and hand it sixty files and a message of eighty lines. */
async function showFiles(page: Page): Promise<void> {
  await page.locator('.row', { hasText: 'merge the side' }).locator('.row__subject').click();
  await expect
    .poll(() =>
      page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.details.length),
    )
    .toBeGreaterThan(0);
  await page.evaluate((names) => {
    const scope = globalThis as unknown as { hooks: Hooks };
    const person = { name: 'A', email: 'a@x.invalid', time: 1, offsetMinutes: 0 };
    const files = names.map((path) => ({
      path,
      oldPath: null,
      status: 'modified',
      additions: 1,
      deletions: 0,
    }));
    const message = Array.from({ length: 80 }, (_, index) => `message line ${String(index)}`);
    scope.hooks.details[0]?.({
      ok: true,
      value: {
        hash: 'c'.repeat(40),
        parents: [],
        author: person,
        committer: person,
        message: message.join('\n'),
        files,
      },
    });
  }, NAMES);
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
}

/** A reply of `count` added lines, with `notes` of the three kinds a reply can carry. */
function replyOf(count: number, notes: boolean): unknown {
  return {
    ok: true,
    value: {
      path: 'x',
      oldPath: null,
      binary: false,
      hunks: [
        {
          oldStart: 1,
          oldLines: 0,
          newStart: 1,
          newLines: count,
          lines: Array.from({ length: count }, (_, index) => ({
            kind: 'added',
            text: `line ${String(index)}`,
          })),
        },
      ],
      oldLacksFinalNewline: notes,
      newLacksFinalNewline: notes,
      truncated: notes,
    },
  };
}

/** Click file `name` of the pane, hand the view its reply, and wait until it is drawn. */
async function show(page: Page, name: string, reply: unknown = replyOf(40, false)): Promise<void> {
  const before = await page.evaluate(
    () => (globalThis as unknown as { hooks: Hooks }).hooks.diffs.length,
  );
  await page.locator('.files__row:not([hidden]) .files__name', { hasText: name }).first().click();
  await expect
    .poll(() => page.evaluate(() => (globalThis as unknown as { hooks: Hooks }).hooks.diffs.length))
    .toBe(before + 1);
  await page.evaluate(
    ([at, given]) => {
      (globalThis as unknown as { hooks: Hooks }).hooks.diffs[at]?.resolve(given);
    },
    [before, reply] as const,
  );
  await expect(page.locator('.diff__title')).toHaveText(name);
  await expect(page.locator('.diff__row:not([hidden])').first()).toBeVisible();
}

/** Choose a value of the options menu's group `title`. */
async function choose(page: Page, title: string, value: string): Promise<void> {
  await page.locator('.details:not([hidden]) button[title="Options"]').click();
  const lines = page.locator('.files__menu > *');
  const texts = (await lines.allTextContents()).map((text) => text.replace('●', ''));
  const heading = texts.indexOf(title);
  await lines.nth(texts.findIndex((text, at) => at > heading && text === value)).click();
}

/** Drag the area's edge by `by` pixels, a negative number upward, with the real pointer. */
async function dragEdge(page: Page, by: number): Promise<void> {
  const box = await page.locator('.details__edge').boundingBox();
  if (box === null) throw new Error('the area has no edge to drag');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + by / 2, { steps: 4 });
  await page.mouse.move(x, y + by, { steps: 4 });
  await page.mouse.up();
}

async function withSecondView(body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await prepare(page);
    await showFiles(page);
    await body(page);
  });
}

/** Whether a hit at the centre of the Graph heading lands in the list's head, not the view. */
function headingIsHit(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: {
        querySelector: (at: string) => {
          getBoundingClientRect: () => { x: number; y: number; width: number; height: number };
        };
        elementFromPoint: (x: number, y: number) => { closest: (at: string) => unknown } | null;
      };
    };
    const box = scope.document.querySelector('.graph__heading--graph').getBoundingClientRect();
    const found = scope.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return found?.closest('.graph__head') !== null;
  });
}

test('the area keeps the scroll of its files pane and of its info pane through the diff view', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    const scrolls = (): Promise<[number, number]> =>
      page.evaluate(() => {
        const scope = globalThis as unknown as {
          document: { querySelector: (at: string) => { scrollTop: number } };
        };
        return [
          scope.document.querySelector('.files__scroll').scrollTop,
          scope.document.querySelector('.details__info').scrollTop,
        ];
      });
    await page.evaluate(() => {
      const scope = globalThis as unknown as {
        document: { querySelector: (at: string) => { scrollTop: number } };
      };
      scope.document.querySelector('.files__scroll').scrollTop = 300;
      scope.document.querySelector('.details__info').scrollTop = 200;
    });
    await expect.poll(scrolls).toEqual([300, 200]);
    await show(page, 'f20.txt');
    expect(await scrolls()).toEqual([300, 200]);
    await expect(page.locator('.files__row:not([hidden])', { hasText: 'f20.txt' })).toBeVisible();
    await show(page, 'f21.txt');
    expect(await scrolls()).toEqual([300, 200]);
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(0);
    expect(await scrolls()).toEqual([300, 200]);
    await choose(page, 'Location', 'Docked to Bottom');
    expect(await scrolls()).toEqual([300, 200]);
    await expect(page.locator('.files__row:not([hidden])', { hasText: 'f20.txt' })).toBeVisible();
  });
});

test('the list head is under the view past the Graph heading, and the Branches list over it', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await show(page, 'f03.txt');
    const head = await page.evaluate(() => {
      const scope = globalThis as unknown as {
        document: {
          querySelector: (at: string) => {
            getBoundingClientRect: () => { x: number; y: number; width: number; height: number };
          };
          elementFromPoint: (x: number, y: number) => { closest: (at: string) => unknown } | null;
        };
      };
      const box = scope.document.querySelector('.graph__head').getBoundingClientRect();
      const found = scope.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return {
        inside: found?.closest('.diff') !== null,
        ofHead: found?.closest('.graph__head') !== null,
      };
    });
    expect(head).toEqual({ inside: true, ofHead: false });
    expect(await headingIsHit(page)).toBe(true);
    await page.locator('.branches__box').click();
    const options = page.locator('.branches__popup [role=option]');
    await expect(options.first()).toBeVisible();
    const count = await options.count();
    for (let at = 0; at < count; at += 1) {
      const box = await options.nth(at).boundingBox();
      if (box === null) throw new Error('an option has no box');
      const hit = await page.evaluate(
        ([x, y]) => {
          const scope = globalThis as unknown as {
            document: {
              elementFromPoint: (
                x: number,
                y: number,
              ) => { closest: (at: string) => { textContent: string } | null } | null;
            };
          };
          return (
            scope.document.elementFromPoint(x, y)?.closest('[role=option]')?.textContent ?? null
          );
        },
        [box.x + box.width / 2, box.y + box.height / 2] as const,
      );
      expect(hit, `option ${String(at)}`).toBe(await options.nth(at).textContent());
    }
  });
});

test('with the panel dragged to its room the view keeps its head and a body of three rows to read', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await show(page, 'f03.txt', replyOf(40, true));
    await dragEdge(page, -2000);
    const room = await page.evaluate(() => {
      const scope = globalThis as unknown as {
        document: {
          querySelector: (at: string) => {
            getBoundingClientRect: () => { height: number };
            clientHeight: number;
            scrollHeight: number;
          };
        };
      };
      const at = (name: string): { height: number; client: number; scroll: number } => {
        const element = scope.document.querySelector(name);
        return {
          height: element.getBoundingClientRect().height,
          client: element.clientHeight,
          scroll: element.scrollHeight,
        };
      };
      return {
        view: at('.diff'),
        head: at('.diff__head'),
        notes: at('.diff__notes'),
        body: at('.diff__body'),
      };
    });
    expect(room.view.height).toBe(4 * LIST_ROW);
    expect(room.head.height).toBe(LIST_ROW);
    expect(room.body.client).toBeGreaterThanOrEqual(3 * DIFF_ROW - 1);
    expect(room.notes.scroll).toBeGreaterThan(room.notes.client);
    await expect(page.locator('.diff__row:not([hidden])').first()).toBeVisible();
    await expect(page.locator('.diff__close')).toBeVisible();
  });
});
