import type { ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { laneCentreX, ROW_HEIGHT } from '../../src/ui/geometry';

import { ended } from './support/fixtures';
import { removeProfile } from './support/profile';
import { boxOf } from './vertex-tooltip-support';

/**
 * What the end-to-end files of the uncommitted row's two drawings and of muted rows
 * share (E01-M02-S06): the panel's three new controls, the rows read back from the
 * window, and the muted grey resolved by the browser. Nothing here asserts on this
 * lane's own code to know what a row should look like.
 */

/** The words of the Uncommitted Changes list. */
export const DRAWING = {
  row: 'Open Circle on the Uncommitted Row',
  head: 'Open Circle at the Checked Out Commit',
} as const;

/** The panel's list of drawings. */
export const drawingList = (page: Page): Locator =>
  page.getByRole('combobox', { name: 'Uncommitted Changes' });

/** The panel's checkbox of merge muting. */
export const muteMerges = (page: Page): Locator =>
  page.getByRole('checkbox', { name: 'Mute Merge Commits', exact: true });

/** The panel's checkbox of non-ancestor muting. */
export const muteOthers = (page: Page): Locator =>
  page.getByRole('checkbox', { name: 'Mute Non-Ancestors of HEAD', exact: true });

/** Open the Graph Options panel, unless it is open. */
export async function openPanel(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Graph Options' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(drawingList(page)).toBeVisible();
}

/** Choose a drawing in the panel, opening it first. */
export async function chooseDrawing(page: Page, label: string): Promise<void> {
  await openPanel(page);
  await drawingList(page).selectOption({ label });
}

/** Set a checkbox of the panel, opening it first. */
export async function setBox(
  page: Page,
  box: (page: Page) => Locator,
  checked: boolean,
): Promise<void> {
  await openPanel(page);
  await box(page).setChecked(checked);
}

/** One row element of the pool as it is written. */
export interface RowRead {
  /** The layout row, from the row's place. */
  readonly row: number;
  readonly muted: boolean;
  readonly hash: string;
  readonly stash: boolean;
  readonly uncommitted: boolean;
}

/** Every row element that is showing a row, as written, in layout order. */
export async function rowsRead(page: Page): Promise<RowRead[]> {
  const rows = await page.evaluate<RowRead[]>(`Array.from(
    document.querySelectorAll('.row:not([hidden])'),
    (element) => ({
      row: parseFloat(element.style.transform.slice('translateY('.length)) / ${String(ROW_HEIGHT)},
      muted: element.classList.contains('row--muted'),
      hash: element.querySelector('.row__hash').textContent,
      stash: element.querySelector('.ref--stash') !== null,
      uncommitted: element.classList.contains('row--uncommitted'),
    }),
  )`);
  return rows.sort((left, right) => left.row - right.row);
}

/** The layout rows of `rows` that are muted. */
export const mutedOf = (rows: readonly RowRead[]): number[] =>
  rows.filter((each) => each.muted).map((each) => each.row);

/** The row element at layout row `row`, when the rows are not displaced by an open area. */
export function rowAt(page: Page, row: number): Locator {
  return page.locator(`.row[style*="translateY(${String(row * ROW_HEIGHT)}px)"]`);
}

/**
 * The colour the muted token resolves to, read from the browser: a probe element styled
 * `color: var(--text-muted)` is appended and removed. `getPropertyValue('--text-muted')`
 * would answer the unresolved `light-dark(...)`.
 */
export function mutedGrey(page: Page): Promise<string> {
  return page.evaluate<string>(`(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-muted)';
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  })()`);
}

/** Whether an RGBA pixel is inked: its alpha is above 128. */
export const inked = (pixel: readonly number[]): boolean => (pixel[3] ?? 0) > 128;

/** Let two frames pass, so that a scroll or a write has been drawn. */
export async function afterFrames(page: Page): Promise<void> {
  await page.evaluate(
    'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))',
  );
}

/** The centre height of a row on the canvas. */
export const centreY = (row: number): number => row * ROW_HEIGHT + ROW_HEIGHT / 2;

/** A point of the page that lies inside a row once the panel is closed. */
export async function overRow(page: Page): Promise<{ x: number; y: number }> {
  const box = await boxOf(page, '.graph__canvas');
  return { x: box.x + 5, y: box.y + 3 * ROW_HEIGHT + 5 };
}

/** The eight points evenly spaced around the vertex of row `row` in lane 0, at `radius`. */
export function aroundRing(row: number, radius: number): [number, number][] {
  return Array.from({ length: 8 }, (_, at) => {
    const angle = (at * Math.PI) / 4;
    return [laneCentreX(0) + radius * Math.cos(angle), centreY(row) + radius * Math.sin(angle)];
  });
}

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const homes: string[] = [];
const children: ChildProcess[] = [];

/** End every process {@link runOn} launched and remove every profile it made. */
export async function cleanProfiles(): Promise<void> {
  for (const child of children.splice(0)) await ended(child);
  for (const home of homes.splice(0)) await removeProfile(home);
}

/** A user-data directory of its own, for two launches to share. */
export function madeHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-muting-'));
  homes.push(home);
  return home;
}

/** Launch on `home` opening `repository`, run `body`, close, and require the process gone. */
export async function runOn(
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

/** The computed colour and background of each name of the labels on layout row `row`. */
export function labelColours(page: Page, row: number): Promise<string[]> {
  const labels = `.row[style*="translateY(${String(row * ROW_HEIGHT)}px)"] .ref__name`;
  return page.evaluate<string[]>(`Array.from(document.querySelectorAll('${labels}'), (node) => {
    const style = getComputedStyle(node);
    return style.color + ' on ' + style.backgroundColor;
  })`);
}
