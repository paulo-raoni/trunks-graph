import { execFileSync } from 'node:child_process';

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { rightmostLane } from '../../src/contracts/index';
import type { LayoutRows } from '../../src/contracts/index';
import { graphColumnWidth, laneCentreX, LANE_WIDTH, ROW_HEIGHT } from '../../src/ui/geometry';

import { readCanvas } from './support/budgets-page';
import { fixture, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';

/**
 * Where the reference labels sit (E01-M02-S07), in the built application: tags
 * at the right of the Description column, and branches in the Graph column past
 * the lanes of their row, on a copy of `details` given two tags and on `chaos`.
 *
 * **The copy of `details`.** `main` is the merge, with a lightweight tag
 * `on-main`; `main~1` has no branch and the tag `only-tag`, so its row's subject
 * has no label to start after. The labels' gap in the Graph column is 8 pixels
 * (`src/ui/aligned-labels.ts`), written out here by hand.
 */

const SLOW_TEST_MS = 240_000;
const ROWS = '.row:not([hidden])';
const GAP = 8;
const LEFT_AND_RIGHT = 'Branches (on the left) & Tags (on the right)';
const ALIGNED = 'Branches (aligned to the graph) & Tags (on the right)';

const git = (repository: string, ...args: string[]): string =>
  execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8' }).trim();

/** A copy of `details` with the two tags the cases read. */
function prepared(): string {
  const repository = ownFixture('details', 'script', 6);
  git(repository, 'tag', 'on-main', 'main');
  git(repository, 'tag', 'only-tag', 'main~1');
  return repository;
}

test.afterEach(removeOwnFixtures);

const button = (page: Page): Locator => page.getByRole('button', { name: 'Graph Options' });
const alignment = (page: Page): Locator =>
  page.getByRole('combobox', { name: 'Reference Label Alignment' });

async function openPanel(page: Page): Promise<void> {
  if ((await button(page).getAttribute('aria-expanded')) !== 'true') await button(page).click();
  await expect(alignment(page)).toBeVisible();
}

const rowOf = (page: Page, subject: string): Locator =>
  page.locator(ROWS).filter({ hasText: subject });

/** `[left, right]` of an element's box, in page coordinates. */
async function edges(locator: Locator): Promise<[number, number]> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('no box');
  return [box.x, box.x + box.width];
}

/** The layout as the page holds it: its two numbers and its seven columns as plain arrays. */
type Seven = [number[], number[], number[], number[], number[], number[], number[]];
type PlainRows = { rowCount: number; maxLane: number; columns: Seven };

/** What the page's layout holds, as `LayoutRows`. */
async function layoutOf(page: Page): Promise<LayoutRows> {
  const plain = await page.evaluate<PlainRows>(`(async () => {
    const l = (await gitGraphical.refresh({})).value.layout;
    const keys = ['laneIndex', 'colourIndex', 'flags', 'segmentOffsets', 'segmentFromLane', 'segmentToLane', 'segmentColour'];
    return { rowCount: l.rowCount, maxLane: l.maxLane, columns: keys.map((key) => Array.from(l[key])) };
  })()`);
  const [lane, colour, flags, offsets, from, to, tint] = plain.columns;
  return {
    rowCount: plain.rowCount,
    maxLane: plain.maxLane,
    laneIndex: Uint16Array.from(lane),
    colourIndex: Uint8Array.from(colour),
    flags: Uint8Array.from(flags),
    segmentOffsets: Uint32Array.from(offsets),
    segmentFromLane: Uint16Array.from(from),
    segmentToLane: Uint16Array.from(to),
    segmentColour: Uint8Array.from(tint),
  };
}

/** What one graph label of the screen says about itself, read in the page. */
interface GraphLabel {
  row: number;
  /** The holder's left edge, from the Graph column's left edge. */
  left: number;
  /** The last label's right edge, from the Graph column's left edge. */
  right: number;
  column: number;
  scrollWidth: number;
  clientWidth: number;
  inked: number;
}

/** Every graph label on the screen, with the canvas pixels under its box. */
async function graphLabels(page: Page): Promise<GraphLabel[]> {
  return page.evaluate<GraphLabel[]>(`(() => {
    const canvas = document.querySelector('.graph__canvas');
    const context = canvas.getContext('2d');
    const cb = canvas.getBoundingClientRect();
    const ratio = canvas.width / cb.width;
    const found = [];
    for (const row of document.querySelectorAll('${ROWS}')) {
      const holder = row.querySelector('.row__graph-labels');
      const labels = holder.querySelectorAll('.ref');
      if (labels.length === 0) continue;
      const column = row.querySelector('.row__graph').getBoundingClientRect();
      const hb = holder.getBoundingClientRect();
      const last = labels[labels.length - 1].getBoundingClientRect();
      let inked = 0;
      for (const label of labels) {
        const b = label.getBoundingClientRect();
        const x = Math.max(0, Math.floor((b.left - cb.left) * ratio));
        const y = Math.max(0, Math.floor((b.top - cb.top) * ratio));
        const w = Math.min(canvas.width, Math.ceil((b.right - cb.left) * ratio)) - x;
        const h = Math.min(canvas.height, Math.ceil((b.bottom - cb.top) * ratio)) - y;
        if (w <= 0 || h <= 0) continue;
        const data = context.getImageData(x, y, w, h).data;
        for (let at = 3; at < data.length; at += 4) if (data[at] > 0) inked += 1;
      }
      const shown = row.style.transform.match(/translateY\\(([\\d.]+)px\\)/);
      found.push({ row: Number(shown[1]) / ${String(ROW_HEIGHT)}, left: hb.left - column.left,
        right: last.right - column.left, column: column.width, scrollWidth: holder.scrollWidth,
        clientWidth: holder.clientWidth, inked });
    }
    return found;
  })()`);
}

/**
 * Wait until the canvas has been drawn for the last change: two readings 60
 * milliseconds apart agree. A reading right after a scroll or a change of the
 * options can still hold the picture before it (measured in this lane: 34 inked
 * pixels under a label on chaos, row 23, read one frame too early).
 */
async function drawn(page: Page): Promise<void> {
  let last = '';
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await page.waitForTimeout(60);
    const now = (await page.evaluate(readCanvas)).rgba;
    if (now === last) return;
    last = now;
  }
  throw new Error('the canvas never stopped changing');
}

test('branches on the left and tags on the right put each tag at the end of its cell', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: prepared() }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await openPanel(page);
    await alignment(page).selectOption({ label: LEFT_AND_RIGHT });
    const main = rowOf(page, 'merge the side');
    await expect(main.locator('.row__description > .row__refs-right .ref--tag')).toHaveCount(1);
    const [, labelRight] = await edges(main.locator('.row__refs .ref--head'));
    const [subjectLeft, subjectRight] = await edges(main.locator('.row__subject'));
    expect(labelRight).toBeLessThanOrEqual(subjectLeft);
    const [tagLeft, tagRight] = await edges(main.locator('.ref--tag'));
    expect(tagLeft).toBeGreaterThanOrEqual(subjectRight - 1);
    await expect(main.locator('.row__description')).toHaveCSS('padding-right', '8px');
    const padding = 8;
    const [, cellRight] = await edges(main.locator('.row__description'));
    expect(Math.abs(tagRight - (cellRight - padding))).toBeLessThanOrEqual(1);
    const [onlyLeft] = await edges(rowOf(page, 'move main on').locator('.row__subject'));
    const [plainLeft] = await edges(
      rowOf(page, 'begin the details history').locator('.row__subject'),
    );
    expect(Math.abs(onlyLeft - plainLeft)).toBeLessThanOrEqual(1);
    await expect(rowOf(page, 'move main on').locator('.row__refs-right .ref--tag')).toHaveText(
      'only-tag',
    );
  });
});

/** `main`'s row under the aligned value: its label in the graph, HEAD's mark first in its cell, its tag at the right. */
async function expectMainRowAligned(main: Locator): Promise<void> {
  await expect(main.locator('.row__graph-labels .ref--head')).toHaveCount(1);
  await expect(main.locator('.row__refs .ref')).toHaveCount(0);
  // HEAD's mark is the first thing in the cell: visible, at the cell's content edge, left of the subject.
  const mark = main.locator('.row__head-mark');
  await expect(mark).toBeVisible();
  await expect(main.locator('.row__description')).toHaveCSS('padding-left', '8px');
  const [markLeft] = await edges(mark);
  const [cellLeft] = await edges(main.locator('.row__description'));
  expect(Math.abs(markLeft - (cellLeft + 8))).toBeLessThanOrEqual(1);
  await expect(main.locator('.row__description > .row__refs-right .ref--tag')).toHaveCount(1);
}

test('aligned branches sit in the Graph column past their lanes, the column widens, nothing is cut or crossed', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: prepared() }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    const layout = await layoutOf(page);
    const widthOf = async (): Promise<number> =>
      (await edges(page.locator(ROWS).first().locator('.row__graph')))[1] -
      (await edges(page.locator(ROWS).first().locator('.row__graph')))[0];
    const normal = await widthOf();
    await openPanel(page);
    await alignment(page).selectOption({ label: ALIGNED });
    await expect.poll(widthOf).toBeGreaterThan(normal);
    await drawn(page);
    const found = await graphLabels(page);
    expect(found.length).toBeGreaterThan(0);
    for (const label of found) {
      const wanted = laneCentreX(rightmostLane(layout, label.row)) + LANE_WIDTH / 2;
      expect(label.left, `row ${String(label.row)}`).toBeGreaterThan(wanted);
      expect(label.inked, `row ${String(label.row)}`).toBe(0);
      expect(label.right + GAP).toBeLessThanOrEqual(label.column + 0.5);
      expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    }
    const main = rowOf(page, 'merge the side');
    await expectMainRowAligned(main);
    await alignment(page).selectOption({ label: 'Normal' });
    await expect.poll(widthOf).toBe(normal);
  });
});

/**
 * The first screen's canvas, once settled, taken after a repaint the case forces with a harmless option:
 * a canvas is drawn one way by the graphics processor and another by the processor (the other spec of
 * this lane measured one pixel and then 430 apart on its fixture), and moves from the first to the second
 * once it has been read back a few times.
 */
async function baseline(page: Page): Promise<string> {
  await openPanel(page);
  const format = page.getByRole('combobox', { name: 'Date Format' });
  const settle = async (): Promise<string> => {
    let last = '';
    let agreeing = 0;
    await expect
      .poll(async () => {
        const now = (await page.evaluate(readCanvas)).rgba;
        agreeing =
          now === last && Buffer.from(now, 'base64').some((byte) => byte !== 0) ? agreeing + 1 : 0;
        last = now;
        return agreeing;
      })
      .toBeGreaterThanOrEqual(4);
    return last;
  };
  await settle();
  await format.selectOption({ label: 'Date Only' });
  await format.selectOption({ label: 'Date & Time' });
  return settle();
}

/** Scroll by screens over the first 300 rows and check every graph label on each; answer how many were seen. */
async function scannedScreens(page: Page): Promise<number> {
  const screen = await page.evaluate<number>(
    `document.querySelector('.graph__scroll').clientHeight`,
  );
  let seen = 0;
  for (let top = 0; top < 300 * ROW_HEIGHT; top += screen - ROW_HEIGHT) {
    await page.evaluate(`document.querySelector('.graph__scroll').scrollTop = ${String(top)}`);
    await drawn(page);
    for (const label of await graphLabels(page)) {
      seen += 1;
      expect(label.inked, `row ${String(label.row)}`).toBe(0);
      if (label.left + label.scrollWidth + GAP < 480) {
        expect(label.scrollWidth, `row ${String(label.row)}`).toBeLessThanOrEqual(
          label.clientWidth,
        );
      }
    }
  }
  return seen;
}

test('on chaos, angular and aligned labels hold over the first 300 rows and the defaults come back byte for byte', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('chaos', 'chaos', 3000) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 120_000 });
    const first = await baseline(page);
    const style = page.getByRole('combobox', { name: 'Graph Style' });
    const widthNow = (): Promise<number> =>
      page.evaluate<number>(
        `parseFloat(document.querySelector('.graph').style.getPropertyValue('--graph-width'))`,
      );
    const normalWidth = await widthNow();
    await style.selectOption({ label: 'Angular' });
    await alignment(page).selectOption({ label: ALIGNED });
    // E01-M05-S01: the same rule under both, but for the floor of 320 or 480.
    await expect.poll(widthNow).toBe(Math.min(graphColumnWidth(74), Math.max(480, normalWidth)));
    process.stdout.write(
      `  Graph column on chaos: normal ${String(normalWidth)} px, aligned ${String(await widthNow())} px\n`,
    );
    expect(await scannedScreens(page)).toBeGreaterThan(0);
    await style.selectOption({ label: 'Rounded' });
    await alignment(page).selectOption({ label: 'Normal' });
    await page.evaluate(`document.querySelector('.graph__scroll').scrollTop = 0`);
    await drawn(page);
    // The canvas was resized by the aligned width and back, which starts it afresh in the
    // graphics processor's raster: read it in the same settled state the first was read in.
    expect(await baseline(page)).toBe(first);
    await alignment(page).selectOption({ label: ALIGNED });
    await application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(720, 420);
    });
    await drawn(page);
    const description = await page
      .locator(ROWS)
      .first()
      .locator('.row__description')
      .evaluate(
        (node: { getBoundingClientRect(): { width: number } }) =>
          node.getBoundingClientRect().width,
      );
    process.stdout.write(
      `  Description column at 720 x 420 under the aligned value on chaos: ${String(description)} px\n`,
    );
  });
});

test('at the window minimum the panel with its new controls lies inside the window and scrolls to Reset Colours', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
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
    await button(page).click();
    await page
      .getByRole('checkbox', { name: 'Include Commits Mentioned by Reflogs', exact: true })
      .focus();
    await expect.poll(inside).toBe(true);
    await page.getByRole('checkbox', { name: 'Use Mailmap', exact: true }).focus();
    for (let step = 0; step < 11; step += 1) await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Reset Colours' })).toBeFocused();
    const visible = await page.evaluate<boolean>(`(() => {
      const p = document.querySelector('.graph-options__panel'), q = p.getBoundingClientRect(), c = document.activeElement.getBoundingClientRect();
      return c.top >= q.top + p.clientTop && c.bottom <= q.top + p.clientTop + p.clientHeight && p.scrollWidth <= p.clientWidth;
    })()`);
    expect(visible).toBe(true);
    expect(await inside()).toBe(true);
  });
});
