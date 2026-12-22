import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * Where the diff view sits and what it leaves alone (E04-M02-S05), in a second view
 * fed by hand as `diff-view-race.spec.ts` feeds one, with sixty files so that the
 * files pane scrolls and an info pane that scrolls too.
 *
 * The view covers the list to the right of the Graph column and never the details
 * area: while it is shown the area is drawn docked, whatever place a person chose, so the files pane stays clickable
 * inline and docked; the chosen place is never changed by it and is back when the
 * view closes; the area keeps its two scrolls when it changes home; the list's sticky
 * head is under the view and the Branches list over it; and the panel dragged to its
 * room leaves the view a head and a body to read.
 */ const OPEN = '.diff:not([hidden])';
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

interface Box {
  top: number;
  bottom: number;
  height: number;
}

/** The boxes of the graph, the details area and the diff view, and where the area sits. */
function layoutOf(
  page: Page,
): Promise<{ graph: Box; area: Box; diff: Box; home: string; docked: boolean }> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: {
        querySelector: (at: string) => {
          className: string;
          parentElement: { className: string };
          getBoundingClientRect: () => Box;
        };
      };
    };
    const box = (at: string): Box => {
      const { top, bottom, height } = scope.document.querySelector(at).getBoundingClientRect();
      return { top, bottom, height };
    };
    const area = scope.document.querySelector('.details');
    return {
      graph: box('.graph'),
      area: box('.details'),
      diff: box('.diff'),
      home: area.parentElement.className,
      docked: area.className.includes('details--docked'),
    };
  });
}

/** Choose a value of the options menu's group `title`. */
async function choose(page: Page, title: string, value: string): Promise<void> {
  await page.locator('.details:not([hidden]) button[title="Options"]').click();
  const lines = page.locator('.files__menu > *');
  const texts = (await lines.allTextContents()).map((text) => text.replace('●', ''));
  const heading = texts.indexOf(title);
  await lines.nth(texts.findIndex((text, at) => at > heading && text === value)).click();
}

/** The options menu's lines, the chosen one marked, of the group `title`. */
async function menuOf(page: Page, title: string): Promise<string[]> {
  await page.locator('.details:not([hidden]) button[title="Options"]').click();
  const texts = await page.locator('.files__menu > *').allTextContents();
  await page.keyboard.press('Escape');
  const at = texts.indexOf(title);
  return texts.slice(at + 1, at + 3);
}

/** The place the main process keeps. */
const kept = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const scope = globalThis as unknown as {
      gitGraphical: { detailsOptions: () => Promise<{ value: { place: string } }> };
    };
    return (await scope.gitGraphical.detailsOptions()).value.place;
  });

/** Whether the element at the centre of every visible pane row is inside that row. */
function rowsClickable(page: Page): Promise<{ rows: number; reachable: number }> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: {
        querySelector: (at: string) => { getBoundingClientRect: () => Box };
        querySelectorAll: (at: string) => Iterable<{
          hidden: boolean;
          getBoundingClientRect: () => { top: number; bottom: number; left: number; right: number };
        }>;
        elementFromPoint: (x: number, y: number) => { closest: (at: string) => unknown } | null;
      };
    };
    const pane = scope.document.querySelector('.files__scroll').getBoundingClientRect() as Box & {
      left: number;
    };
    let [rows, reachable] = [0, 0];
    for (const row of scope.document.querySelectorAll('.files__row')) {
      const box = row.getBoundingClientRect();
      if (row.hidden || box.top < pane.top || box.bottom > pane.bottom) {
        continue;
      }
      rows += 1;
      const found = scope.document.elementFromPoint(
        (box.left + box.right) / 2,
        (box.top + box.bottom) / 2,
      );
      if (found?.closest('.files__row') === row) {
        reachable += 1;
      }
    }
    return { rows, reachable };
  });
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

for (const place of ['Inline', 'Docked to Bottom'] as const) {
  test(`with the place ${place.toLowerCase()} the files pane stays clickable under a diff, and the place is kept`, async () => {
    test.setTimeout(240_000);
    await withSecondView(async (page) => {
      await choose(page, 'Location', place);
      const chosen = place === 'Inline' ? 'inline' : 'docked';
      const resting = await layoutOf(page);
      expect(resting.docked).toBe(chosen === 'docked');
      await show(page, 'f03.txt');
      const shown = await layoutOf(page);
      expect(shown.docked).toBe(true);
      expect(shown.home).toContain('graph');
      expect(Math.abs(shown.area.bottom - shown.graph.bottom)).toBeLessThan(1);
      expect(Math.abs(shown.diff.bottom - shown.area.top)).toBeLessThan(1.5);
      expect(Math.abs(shown.diff.top - shown.graph.top)).toBeLessThan(1);
      const reach = await rowsClickable(page);
      expect(reach.rows).toBeGreaterThan(3);
      expect(reach.reachable).toBe(reach.rows);
      expect(await kept(page)).toBe(chosen);
      await page.keyboard.press('Escape');
      await expect(page.locator(OPEN)).toHaveCount(0);
      const back = await layoutOf(page);
      expect(back.docked).toBe(chosen === 'docked');
      expect(back.area.height).toBeCloseTo(resting.area.height, 0);
      expect(await kept(page)).toBe(chosen);
    });
  });
}

test('dragging the top edge of the panel while a diff is shown makes the panel taller, as a docked one is', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await choose(page, 'Location', 'Inline');
    await show(page, 'f03.txt');
    const before = await layoutOf(page);
    await dragEdge(page, -60);
    const after = await layoutOf(page);
    expect(after.area.height).toBeGreaterThan(before.area.height + 40);
    expect(Math.abs(after.diff.bottom - after.area.top)).toBeLessThan(1.5);
  });
});

test('a place chosen while a diff is shown takes effect when it closes, and is the one the menu reports', async () => {
  test.setTimeout(240_000);
  await withSecondView(async (page) => {
    await choose(page, 'Location', 'Docked to Bottom');
    await show(page, 'f03.txt');
    await choose(page, 'Location', 'Inline');
    const shown = await layoutOf(page);
    expect(shown.docked).toBe(true);
    await expect(page.locator(OPEN)).toHaveCount(1);
    expect(await menuOf(page, 'Location')).toEqual(['●Inline', 'Docked to Bottom']);
    expect(await kept(page)).toBe('inline');
    await page.locator('.diff__close').click();
    await expect(page.locator(OPEN)).toHaveCount(0);
    const closed = await layoutOf(page);
    expect(closed.docked).toBe(false);
    expect(closed.home).toBe('graph__spacer');
    expect(await kept(page)).toBe('inline');
  });
});
