import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * The diff view beside the graph (E01-M05-S02): where it starts, what stays in reach next
 * to it, the open commit's row kept in view as it opens, what a click on a row of the
 * graph does while it is shown, and the button that goes back.
 *
 * Every expected figure is computed from boxes measured in the window, never from a window
 * size. The literals are the view's least width, 480 pixels, and a list row's height, 24
 * (`ROW_HEIGHT` of `src/ui/geometry.ts`).
 */

const [LEAST, LIST_ROW] = [480, 24];
const OPEN = '.diff:not([hidden])';
const AREA = '.details:not([hidden])';
const FILE = '.files__row:not([hidden]) .files__name';
const TWO_PEOPLE = 'rename, delete, add and modify, by two people';
/** Two frames: when a change of the pane's rows has been drawn (as `changed-files.spec.ts` waits). */
const FRAMES = 'new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))';

const small = (): string => fixture('details', 'script', 6);
const chaos = (): string => fixture('chaos', 'chaos', 3000);

async function withWindow(
  open: string,
  body: (page: Page, application: ElectronApplication) => Promise<void>,
): Promise<void> {
  await withOwnProfile({ open }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await body(page, application);
  });
}

/** Give the window `width` by `height` and wait until the page has followed. */
async function resize(
  page: Page,
  application: ElectronApplication,
  width: number,
  height: number,
): Promise<void> {
  const before = (await boxOf(page, '.graph')).width;
  await application.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setSize(size[0] ?? 0, size[1] ?? 0);
    },
    [width, height],
  );
  await expect.poll(async () => (await boxOf(page, '.graph')).width).not.toBe(before);
  await page.evaluate(FRAMES);
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

function boxOf(page: Page, at: string): Promise<Box> {
  return page.evaluate((selector) => {
    const scope = globalThis as unknown as {
      document: { querySelector: (at: string) => { getBoundingClientRect: () => Box } };
    };
    const { left, right, top, bottom, width, height } = scope.document
      .querySelector(selector)
      .getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  }, at);
}

/** Open the row whose subject holds `subject`, in the list view of its files. */
async function openSubject(page: Page, subject: string): Promise<void> {
  await page.locator('.row', { hasText: subject }).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await page.locator(`${AREA} button[title="File List View"]`).click();
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
  await page.evaluate(FRAMES);
}

/** Open the first row from the `from`th on whose commit lists a file, and give its subject. */
async function openWithFiles(page: Page, from: number): Promise<string> {
  for (let at = from; at < from + 12; at += 1) {
    const row = page.locator('.row:not([hidden])').nth(at);
    const text = (await row.locator('.row__subject').textContent()) ?? '';
    // The date: in a narrow window the labels leave the subject no width to click.
    await row.locator('.row__date').click();
    await expect(page.locator('.details__info')).not.toHaveText('Loading…');
    await page.locator(`${AREA} button[title="File List View"]`).click();
    await page.evaluate(FRAMES);
    if ((await page.locator(FILE).count()) > 0) return text;
  }
  throw new Error('no commit among these rows lists a file');
}

/**
 * Click the first file of the pane and wait for the diff. The event is dispatched on the
 * element, so that the click scrolls nothing, whatever the list shows.
 */
async function showDiff(page: Page, nth = 0): Promise<void> {
  await page.locator(FILE).nth(nth).dispatchEvent('click');
  await expect(page.locator(OPEN)).toHaveCount(1);
  await expect(page.locator('.diff__message')).toBeHidden();
}

/** Choose `value` of the option `title` in the open area's Options menu. */
async function choose(page: Page, title: string, value: string): Promise<void> {
  await page.locator(`${AREA} button[title="Options"]`).click();
  const lines = page.locator('.files__menu > *');
  const texts = (await lines.allTextContents()).map((text) => text.replace('●', ''));
  const heading = texts.indexOf(title);
  await lines.nth(texts.findIndex((text, at) => at > heading && text === value)).click();
  await page.evaluate(FRAMES);
}

const scrollTop = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: { querySelector: (at: string) => { scrollTop: number } };
    };
    return scope.document.querySelector('.graph__scroll').scrollTop;
  });

async function scrollTo(page: Page, top: number): Promise<void> {
  await page.evaluate((offset) => {
    const scope = globalThis as unknown as {
      document: { querySelector: (at: string) => { scrollTop: number } };
    };
    scope.document.querySelector('.graph__scroll').scrollTop = offset;
  }, top);
  await page.evaluate(FRAMES);
}

/** Whether the open row is drawn whole between the list's head and the list's foot. */
async function openRowInList(page: Page): Promise<boolean> {
  if ((await page.locator('.row--open:not([hidden])').count()) === 0) return false;
  const [row, head, list] = await Promise.all([
    boxOf(page, '.row--open'),
    boxOf(page, '.graph__head'),
    boxOf(page, '.graph__scroll'),
  ]);
  return row.top >= head.bottom - 0.5 && row.bottom <= list.bottom + 0.5;
}

test('the view starts at the Graph column’s right edge and ends where it did', async () => {
  test.setTimeout(240_000);
  await withWindow(small(), async (page) => {
    await openSubject(page, TWO_PEOPLE);
    await showDiff(page);
    const [view, column, graph, area] = await Promise.all(
      ['.diff', '.graph__canvas', '.graph', '.details'].map((at) => boxOf(page, at)),
    );
    if (!view || !column || !graph || !area) throw new Error('a box is missing');
    // The case holds something only where the column leaves the view more than its least width.
    expect(graph.width - column.width).toBeGreaterThan(LEAST);
    expect(Math.abs(view.left - column.right)).toBeLessThan(0.5);
    expect(Math.abs(view.right - graph.right)).toBeLessThan(0.5);
    expect(Math.abs(view.top - graph.top)).toBeLessThan(0.5);
    expect(Math.abs(view.bottom - area.top)).toBeLessThan(1.5);
  });
});

test('where the column would leave it less than 480 pixels, the view keeps 480', async () => {
  test.setTimeout(240_000);
  await withWindow(chaos(), async (page, application) => {
    await resize(page, application, 720, 600);
    await openWithFiles(page, 1);
    await showDiff(page);
    const [view, column, graph] = await Promise.all(
      ['.diff', '.graph__canvas', '.graph'].map((at) => boxOf(page, at)),
    );
    if (!view || !column || !graph) throw new Error('a box is missing');
    // The case holds something only where the column would leave less.
    expect(graph.right - column.right).toBeLessThan(LEAST);
    expect(Math.abs(view.width - LEAST)).toBeLessThan(0.5);
    expect(Math.abs(view.right - graph.right)).toBeLessThan(0.5);
    expect(view.left).toBeGreaterThan(graph.left);
    const button = await boxOf(page, '.diff__close');
    const head = await boxOf(page, '.diff__head');
    expect(button.left).toBeGreaterThanOrEqual(view.left);
    expect(button.right).toBeLessThanOrEqual(view.right);
    expect(button.top).toBeGreaterThanOrEqual(head.top);
    expect(button.bottom).toBeLessThanOrEqual(head.bottom);
    expect(head.height).toBe(LIST_ROW);
  });
});

/** Whether a hit at `point` lands in the list, not in the view over it. */
function reachesList(page: Page, point: { x: number; y: number }): Promise<boolean> {
  return page.evaluate(({ x, y }) => {
    const scope = globalThis as unknown as {
      document: {
        elementFromPoint: (x: number, y: number) => { closest: (at: string) => unknown } | null;
      };
    };
    return (scope.document.elementFromPoint(x, y)?.closest('.graph__scroll') ?? null) !== null;
  }, point);
}

/** Open a row, scroll it out of view, open a diff, and hold what the list then shows. */
async function broughtBack(page: Page): Promise<void> {
  const subject = (await page.locator('.row--open .row__subject').textContent()) ?? '';
  const list = await boxOf(page, '.graph__scroll');
  const row = await boxOf(page, '.row--open');
  const head = await boxOf(page, '.graph__head');
  // Just past the row: it is under the head, and an area under it is still in view.
  const away = (await scrollTop(page)) + row.bottom - head.bottom;
  await scrollTo(page, away);
  expect(await openRowInList(page)).toBe(false);
  expect(list.bottom).toBeGreaterThan(head.bottom);
  await showDiff(page);
  await expect.poll(() => openRowInList(page)).toBe(true);
  await expect(page.locator('.row--open .row__subject')).toHaveText(subject);

  // The graph beside the view is live: the wheel over its column scrolls the list, and
  // neither that nor another file brings the row back.
  const column = await boxOf(page, '.graph__canvas');
  const shown = await scrollTop(page);
  const point = { x: column.left + LIST_ROW / 2, y: column.top + LIST_ROW / 2 };
  expect(await reachesList(page, point)).toBe(true);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(shown);
  await expect.poll(() => openRowInList(page)).toBe(false);
  const moved = await scrollTop(page);
  const files = await page.locator(FILE).count();
  await showDiff(page, Math.min(1, files - 1));
  await page.evaluate(FRAMES);
  expect(await scrollTop(page)).toBe(moved);

  await page.locator('.diff__close').click();
  await expect(page.locator(OPEN)).toHaveCount(0);
  await expect.poll(() => openRowInList(page)).toBe(true);
}

for (const centre of ['On', 'Off'] as const) {
  test(`docked with Auto Center ${centre.toLowerCase()}, the open row is in view when the diff opens`, async () => {
    test.setTimeout(240_000);
    await withWindow(chaos(), async (page) => {
      await openWithFiles(page, 1);
      await choose(page, 'Location', 'Docked to Bottom');
      await choose(page, 'Auto Center', centre);
      await broughtBack(page);
    });
  });
}

test('inline in the smallest window, the open row is in view when the diff opens', async () => {
  test.setTimeout(240_000);
  await withWindow(chaos(), async (page, application) => {
    await resize(page, application, 720, 420);
    await openWithFiles(page, 1);
    await broughtBack(page);
  });
});

test('a click on another row of the graph opens that commit and closes the view', async () => {
  test.setTimeout(240_000);
  await withWindow(small(), async (page) => {
    await openSubject(page, TWO_PEOPLE);
    const before = await page.locator('.details__info').innerText();
    await showDiff(page);
    const other = page.locator('.row:not([hidden])', { hasText: 'begin the details history' });
    const view = await boxOf(page, '.diff');
    const row = await other.boundingBox();
    if (row === null) throw new Error('the row has no box');
    // A point of the row left of the view: the row is reached in the graph.
    expect(row.x + LIST_ROW / 2).toBeLessThan(view.left);
    await other.click({ position: { x: LIST_ROW / 2, y: LIST_ROW / 2 } });
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect.poll(() => page.locator('.details__info').innerText()).not.toBe(before);
    await expect(page.locator('.details__info')).not.toHaveText('Loading…');
    await expect(page.locator('.row--open .row__subject')).toHaveText('begin the details history');
  });
});

test('a click on the open row closes the view alone, and a second one the details', async () => {
  test.setTimeout(240_000);
  await withWindow(small(), async (page) => {
    await openSubject(page, TWO_PEOPLE);
    const before = await page.locator('.details__info').innerText();
    await showDiff(page);
    const open = page.locator('.row--open');
    await open.click({ position: { x: LIST_ROW / 2, y: LIST_ROW / 2 } });
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator(AREA)).toHaveCount(1);
    expect(await page.locator('.details__info').innerText()).toBe(before);
    await expect(page.locator('.row--open')).toHaveCount(1);
    await expect(page.locator('.graph__spacer > .details')).toHaveCount(1);
    await open.click({ position: { x: LIST_ROW / 2, y: LIST_ROW / 2 } });
    await expect(page.locator(AREA)).toHaveCount(0);
  });
});

test('the button names the way back and the key for it, and returns to the graph', async () => {
  test.setTimeout(240_000);
  await withWindow(small(), async (page) => {
    await openSubject(page, TWO_PEOPLE);
    await showDiff(page);
    const button = page.getByRole('button', { name: 'Back to graph', exact: true });
    await expect(button).toHaveClass('diff__close');
    await expect(button).toHaveAttribute('title', 'Back to graph (Esc)');
    await expect(button).toHaveText('← Back to graphEsc');
    await expect(button.locator('kbd')).toHaveText('Esc');
    await expect(page.locator('.diff__head > :first-child')).toHaveClass('diff__close');
    const [view, shown] = [await boxOf(page, '.diff'), await boxOf(page, '.diff__close')];
    // At the head's left end, beside the graph.
    expect(shown.left - view.left).toBeLessThan(LIST_ROW / 2);
    await button.click();
    await expect(page.locator(OPEN)).toHaveCount(0);
    await expect(page.locator(AREA)).toHaveCount(1);
  });
});
