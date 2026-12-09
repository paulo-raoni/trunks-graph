import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { laneCentreX, ROW_HEIGHT } from '../../src/ui/geometry';

import { readCanvas } from './support/budgets-page';
import { ended, fixture, withOwnProfile } from './support/fixtures';
import { removeProfile } from './support/profile';

/**
 * How the graph looks (E01-M02-S07), driven through the built application: the
 * defaults, the angular style, the lane colours, what is kept across a restart,
 * and the panel at the window's minimum size. The labels' places are in
 * `graph-look-labels.spec.ts`.
 *
 * The expected colours are written out here by hand: the eight defaults are
 * this project's own palette, and a changed one is a changed default that the
 * golden images would also show.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SLOW_TEST_MS = 240_000;
const DEFAULTS = '#3d7fd6 #d9534f #3fa34d #a86fd0 #e08b2f #2aa9a0 #c2569a #8a8f3a'.split(' ');
const ROWS = '.row:not([hidden])';

/** The branch-and-merge fixture, whose branch and merge make changes of lane. */
const merge = (): string => fixture('branch-and-merge', 'branch-and-merge', 3);

const button = (page: Page): Locator => page.getByRole('button', { name: 'Graph Options' });
const style = (page: Page): Locator => page.getByRole('combobox', { name: 'Graph Style' });
const alignment = (page: Page): Locator =>
  page.getByRole('combobox', { name: 'Reference Label Alignment' });
const colour = (page: Page, lane: number): Locator =>
  page.locator(`input[type=color][aria-label="Lane ${String(lane)} Colour"]`);
const reset = (page: Page): Locator => page.getByRole('button', { name: 'Reset Colours' });

/** Open the panel, unless it is open. */
async function openPanel(page: Page): Promise<void> {
  if ((await button(page).getAttribute('aria-expanded')) !== 'true') await button(page).click();
  await expect(style(page)).toBeVisible();
}

/** `#rrggbb` as the `rgb(r, g, b)` the browser reports a colour in. */
function cssRgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => String(Number.parseInt(hex.slice(at, at + 2), 16)));
  return `rgb(${r ?? ''}, ${g ?? ''}, ${b ?? ''})`;
}

/** The distance of a pixel's colour from `hex`: the largest difference of one channel. */
function distance(pixel: readonly number[], hex: string): number {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return Math.max(...channels.map((channel, at) => Math.abs(channel - (pixel[at] ?? 0))));
}

/** The graph canvas as base64 RGBA, once it is drawn. */
const canvasText = async (page: Page): Promise<string> => (await page.evaluate(readCanvas)).rgba;

/**
 * The canvas once something is drawn on it and four readings in a row agree.
 *
 * **Why the readings are taken in a settled state, and from a repaint.** The
 * browser moves a canvas that is read back often from the graphics processor to
 * the processor, and the two rasterise anti-aliased circles differently:
 * measured in this lane on `branch-and-merge` with the default options, the first
 * drawing and every later one differ by 1 pixel at the first move and by 430
 * pixels once a repaint has been drawn by the processor, with no option changed
 * (the golden cases avoid this with `--disable-gpu`, which `withOwnProfile` does not
 * pass). So a baseline is taken after a repaint the case forces with a harmless
 * option, which every later repaint then matches byte for byte.
 */
async function settledCanvas(page: Page): Promise<string> {
  let last = '';
  let agreeing = 0;
  await expect
    .poll(async () => {
      const now = await canvasText(page);
      agreeing =
        now === last && Buffer.from(now, 'base64').some((byte) => byte !== 0) ? agreeing + 1 : 0;
      last = now;
      return agreeing;
    })
    .toBeGreaterThanOrEqual(4);
  return last;
}

/** A canvas drawn by a repaint the case forced, and settled: what later repaints are compared with. */
async function baselineCanvas(page: Page): Promise<string> {
  await settledCanvas(page);
  await openPanel(page);
  await page.getByRole('combobox', { name: 'Date Format' }).selectOption({ label: 'Date Only' });
  await page.getByRole('combobox', { name: 'Date Format' }).selectOption({ label: 'Date & Time' });
  return settledCanvas(page);
}

/** A reader of the RGBA at a CSS point of the canvas. */
async function pixelsOf(page: Page): Promise<(x: number, y: number) => number[]> {
  const canvas = await page.evaluate(readCanvas);
  const bytes = Buffer.from(canvas.rgba, 'base64');
  const box = await page.locator('.graph__canvas').boundingBox();
  const ratio = canvas.width / (box?.width ?? 1);
  return (x, y) => {
    const at = (Math.floor(y * ratio) * canvas.width + Math.floor(x * ratio)) * 4;
    return [...bytes.subarray(at, at + 4)];
  };
}

/** What the page's layout holds, as plain arrays. */
type PlainLayout = Record<
  | 'laneIndex'
  | 'colourIndex'
  | 'segmentOffsets'
  | 'segmentFromLane'
  | 'segmentToLane'
  | 'segmentColour',
  number[]
> & { rowCount: number };

/** Ask the bridge for the page again and read its layout. */
async function layoutOf(page: Page): Promise<PlainLayout> {
  return page.evaluate<PlainLayout>(`(async () => {
    const l = (await gitGraphical.refresh({})).value.layout;
    const plain = (a) => Array.from(a);
    return { rowCount: l.rowCount, laneIndex: plain(l.laneIndex), colourIndex: plain(l.colourIndex),
      segmentOffsets: plain(l.segmentOffsets), segmentFromLane: plain(l.segmentFromLane),
      segmentToLane: plain(l.segmentToLane), segmentColour: plain(l.segmentColour) };
  })()`);
}

/** One change of lane: the row that draws its first half, the row that draws its second, and their lanes. */
type Change = Record<'upper' | 'lower' | 'xUpper' | 'xLower' | 'colour', number>;

const at = (column: readonly number[], index: number): number => column[index] ?? -1;

/** The change of lane that segment `seg` of `row` makes, if it makes one that is drawn between two row centres. */
function changeOf(
  layout: PlainLayout,
  row: number,
  seg: number,
): (Change & { span: number }) | null {
  const [vertex, from, to] = [
    at(layout.laneIndex, row),
    at(layout.segmentFromLane, seg),
    at(layout.segmentToLane, seg),
  ];
  const leaves = from === vertex && to !== vertex && layout.laneIndex[row + 1] === to;
  const arrives = to === vertex && from !== vertex && layout.laneIndex[row - 1] === from;
  if (!leaves && !arrives) return null;
  const [upper, lower] = leaves ? [row, row + 1] : [row - 1, row];
  const colour = at(layout.segmentColour, seg);
  return {
    upper,
    lower,
    xUpper: laneCentreX(from),
    xLower: laneCentreX(to),
    colour,
    span: Math.abs(from - to),
  };
}

/** The change of lane with the most lanes between its two ends, found by reading the layout. */
function widestChange(layout: PlainLayout): Change & { span: number } {
  const changes: (Change & { span: number })[] = [];
  for (let row = 0; row < layout.rowCount; row += 1) {
    for (
      let seg = at(layout.segmentOffsets, row);
      seg < at(layout.segmentOffsets, row + 1);
      seg += 1
    ) {
      const found = changeOf(layout, row, seg);
      if (found !== null) changes.push(found);
    }
  }
  const widest = changes.sort((left, right) => right.span - left.span)[0];
  if (widest === undefined) throw new Error('the fixture has no change of lane');
  return widest;
}

test('by default the graph is rounded, labels sit before the subject, and the colours are the eight', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: merge() }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await openPanel(page);
    await expect(style(page)).toHaveValue('Rounded');
    await expect(alignment(page)).toHaveValue('Normal');
    for (const [at, hex] of DEFAULTS.entries()) await expect(colour(page, at + 1)).toHaveValue(hex);
    await page.getByRole('checkbox', { name: 'Use Mailmap', exact: true }).focus();
    for (const next of [
      style(page),
      alignment(page),
      ...DEFAULTS.map((_h, at) => colour(page, at + 1)),
      reset(page),
    ]) {
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
    }
    const read = await page.evaluate<{
      before: boolean;
      empty: boolean;
      gap: number;
      labelled: number;
    }>(`(() => {
      const out = { before: true, empty: true, gap: 0, labelled: 0 };
      for (const row of document.querySelectorAll('${ROWS}')) {
        const subject = row.querySelector('.row__subject').getBoundingClientRect();
        const labels = [...row.querySelectorAll('.row__description > .row__refs > .ref')];
        const placed = row.querySelectorAll('.ref').length;
        if (placed !== labels.length) out.before = false;
        for (const holder of row.querySelectorAll('.row__graph-labels, .row__refs-right')) {
          if (holder.offsetWidth !== 0 || holder.getClientRects().length !== 0) out.empty = false;
        }
        const last = labels.at(-1);
        if (last) {
          out.labelled += 1;
          out.gap = Math.max(out.gap, Math.abs(subject.left - last.getBoundingClientRect().right - 5));
          if (last.getBoundingClientRect().right > subject.left) out.before = false;
        }
      }
      return out;
    })()`);
    expect(read.labelled).toBeGreaterThan(0);
    expect(read).toMatchObject({ before: true, empty: true });
    expect(read.gap).toBeLessThanOrEqual(1);
  });
});

test('angular draws straight diagonals, rounded again draws the same canvas as at first', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: merge() }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    const layout = await layoutOf(page);
    const change = widestChange(layout);
    const rounded = await baselineCanvas(page);
    const mid = (change.xUpper + change.xLower) / 2;
    const boundary = (change.upper + 1) * ROW_HEIGHT;
    const centreUpper = change.upper * ROW_HEIGHT + ROW_HEIGHT / 2;
    const centreLower = change.lower * ROW_HEIGHT + ROW_HEIGHT / 2;
    // Half-way along each half of the straight line from one centre to the other.
    const chord: [number, number][] = [
      [(change.xUpper + mid) / 2, (centreUpper + boundary) / 2],
      [(mid + change.xLower) / 2, (boundary + centreLower) / 2],
    ];
    const lane = DEFAULTS[change.colour % 8] ?? '#000000';
    const roundedPixels = await pixelsOf(page);
    for (const [x, y] of chord) expect(roundedPixels(x, y)[3] ?? 255).toBeLessThan(128);
    await openPanel(page);
    await style(page).selectOption({ label: 'Angular' });
    await expect.poll(() => canvasText(page)).not.toBe(rounded);
    const angular = await pixelsOf(page);
    for (const [x, y] of chord) {
      expect(
        distance(angular(x, y), lane),
        `chord pixel ${String(x)}, ${String(y)}`,
      ).toBeLessThanOrEqual(2);
      expect(angular(x, y)[3] ?? 0).toBeGreaterThan(128);
    }
    process.stdout.write(
      `  widest change of lane in the fixture: ${String(change.span)} lane(s)\n`,
    );
    await style(page).selectOption({ label: 'Rounded' });
    await expect.poll(() => canvasText(page)).toBe(rounded);
  });
});

test('a lane colour reaches the canvas and the labels, and Reset Colours puts the default back', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: merge() }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    const layout = await layoutOf(page);
    const row = layout.colourIndex.findIndex(
      (tint, at) => tint === 0 && layout.laneIndex[at] === 0,
    );
    const square = page
      .locator(`.row[style*="translateY(${String(row * ROW_HEIGHT)}px)"] .ref--head .ref__icon`)
      .first();
    const y = row * ROW_HEIGHT + ROW_HEIGHT / 2;
    await openPanel(page);
    await expect(square).toHaveCSS('background-color', cssRgb(DEFAULTS[0] ?? ''));
    await colour(page, 1).fill('#ff0000');
    await expect(square).toHaveCSS('background-color', 'rgb(255, 0, 0)');
    await expect
      .poll(async () => distance((await pixelsOf(page))(laneCentreX(0), y), '#ff0000'))
      .toBeLessThanOrEqual(2);
    await reset(page).click();
    await expect(square).toHaveCSS('background-color', cssRgb(DEFAULTS[0] ?? ''));
    await expect(colour(page, 1)).toHaveValue(DEFAULTS[0] ?? '');
    await expect
      .poll(async () => distance((await pixelsOf(page))(laneCentreX(0), y), DEFAULTS[0] ?? ''))
      .toBeLessThanOrEqual(2);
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
  const child = application.process();
  children.push(child);
  try {
    await body(await application.firstWindow());
  } finally {
    await application.close();
    expect(child.exitCode === null && !child.killed).toBe(false);
  }
}

test('the style, the alignment and a colour are kept for the person, whichever repository is open', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-graph-look-'));
  homes.push(home);
  await on(home, merge(), async (page) => {
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await openPanel(page);
    await style(page).selectOption({ label: 'Angular' });
    await alignment(page).selectOption({
      label: 'Branches (aligned to the graph) & Tags (on the right)',
    });
    await colour(page, 3).fill('#123456');
    const file = join(home, 'graph-options');
    await expect
      .poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : ''))
      .toMatch(/angular[\s\S]*branches-graph-tags-right[\s\S]*#123456/);
  });
  for (const repository of [merge(), fixture('details', 'script', 6)]) {
    await on(home, repository, async (page) => {
      await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
      await openPanel(page);
      await expect(style(page)).toHaveValue('Angular');
      await expect(alignment(page)).toHaveValue(
        'Branches (aligned to the graph) & Tags (on the right)',
      );
      await expect(colour(page, 3)).toHaveValue('#123456');
      await expect(colour(page, 1)).toHaveValue(DEFAULTS[0] ?? '');
    });
  }
});
