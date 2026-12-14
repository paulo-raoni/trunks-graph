import { execFileSync } from 'node:child_process';

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

import { laneCentreX, ROW_HEIGHT } from '../../src/ui/geometry';

import { readCanvas } from './support/budgets-page';
import { ownFixture, withOwnProfile } from './support/fixtures';

/**
 * What the vertex tooltip's end-to-end files share (E01-M02-S08): git, which every
 * expected answer comes from, the page read through the bridge, the pointer put on a
 * vertex, and the box read back from the window. No case asserts on this lane's own
 * code to know what the box should say.
 */

const IDENTITY = [
  '-c',
  'commit.gpgsign=false',
  '-c',
  'user.name=Fixture',
  '-c',
  'user.email=fixture@fixture.invalid',
];

/** Run git in `repository`, unsigned, as the fixture author. */
export function git(repository: string, args: string[]): string {
  return execFileSync('git', ['-C', repository, ...IDENTITY, ...args], { encoding: 'utf8' }).trim();
}

/** Whether git says `ancestor` is an ancestor of `descendant`: exit 0 yes, exit 1 no, anything else fails. */
function isAncestor(repository: string, ancestor: string, descendant: string): boolean {
  try {
    git(repository, ['merge-base', '--is-ancestor', ancestor, descendant]);
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 1) return false;
    throw error;
  }
}

/** What the box says, in the words of the test: the title, the HEAD line, and each section's names. */
export interface Shown {
  readonly title: string;
  readonly head: string | null;
  readonly sections: readonly (readonly [string, string[]])[];
}

/** The box's text for a commit by git's answers alone, `refs/stash` left out, names sorted. */
export function fromGit(repository: string, hash: string): Shown {
  const refs = git(repository, ['for-each-ref', '--contains', hash, '--format=%(refname)'])
    .split('\n')
    .filter((name) => name !== '' && name !== 'refs/stash');
  const named = (prefixes: string[]): string[] =>
    refs
      .filter((ref) => prefixes.some((prefix) => ref.startsWith(prefix)))
      .map((ref) => ref.replace(/^refs\/(heads|remotes|tags)\//, ''))
      .sort();
  const stashes = git(repository, ['stash', 'list', '--format=%gd'])
    .split('\n')
    .filter((name) => name !== '' && isAncestor(repository, hash, name))
    .sort();
  const sections: [string, string[]][] = [
    ['Branches:', named(['refs/heads/', 'refs/remotes/'])],
    ['Tags:', named(['refs/tags/'])],
    ['Stashes:', stashes],
  ];
  const not = isAncestor(repository, hash, 'HEAD') ? '' : 'not ';
  return {
    title: `Commit ${hash.slice(0, 8)}`,
    head: `This commit is ${not}included in HEAD`,
    sections: sections.filter(([, names]) => names.length > 0),
  };
}

/** What the page read through the bridge holds of the rows. */
export interface PageInfo {
  readonly hashes: string[];
  readonly lanes: number[];
  readonly colours: number[];
  readonly subjects: string[];
  /** What a commit index is raised by to be a layout row: the uncommitted row, when there is one. */
  readonly offset: number;
  readonly headIndex: number;
}

/** Ask the bridge for the page again, under the state the main process holds, and read what the cases need. */
export async function pageInfo(page: Page): Promise<PageInfo> {
  return page.evaluate<PageInfo>(`(async () => {
    const p = (await gitGraphical.refresh({})).value;
    const c = p.commits;
    const hex = (r) => Array.from(c.hashes.subarray(r * 20, r * 20 + 20), (b) => b.toString(16).padStart(2, '0')).join('');
    return {
      hashes: Array.from({ length: c.count }, (_, r) => hex(r)),
      subjects: Array.from({ length: c.count }, (_, r) => c.subjects.slice(c.subjectOffsets[r], c.subjectOffsets[r + 1])),
      lanes: Array.from(p.layout.laneIndex),
      colours: Array.from(p.layout.colourIndex),
      offset: p.layout.rowCount - c.count,
      headIndex: p.workingTree.headCommitIndex,
    };
  })()`);
}

/** The point of the page at the centre of the vertex of layout row `row`, as a canvas box and the scroll say. */
export async function vertexPoint(
  page: Page,
  info: PageInfo,
  row: number,
): Promise<{ x: number; y: number }> {
  const box = await page.locator('.graph__canvas').boundingBox();
  const scrollTop = await page.evaluate<number>(
    "document.querySelector('.graph__scroll').scrollTop",
  );
  const lane = info.lanes[row] ?? 0;
  return {
    x: (box?.x ?? 0) + laneCentreX(lane),
    y: (box?.y ?? 0) + row * ROW_HEIGHT - scrollTop + ROW_HEIGHT / 2,
  };
}

/** Move the pointer onto the vertex of `commit` and wait for its box. */
export async function hover(page: Page, info: PageInfo, commit: number): Promise<void> {
  const point = await vertexPoint(page, info, commit + info.offset);
  await page.mouse.move(point.x, point.y);
  await expect(page.locator('.graph__tooltip')).toBeVisible();
}

/** The box as shown, a chip `a | r` standing for `a` and `r/a`; `null` while it is hidden. */
export async function shownBox(page: Page): Promise<Shown | null> {
  const raw = await page.evaluate<{
    title: string;
    head: string | null;
    sections: [string, string[]][];
  } | null>(`(() => {
    const box = document.querySelector('.graph__tooltip');
    if (box === null || box.hidden) return null;
    const text = (node) => (node === null ? null : node.textContent);
    return {
      title: text(box.querySelector('.tooltip__title')),
      head: text(box.querySelector('.tooltip__line')),
      sections: Array.from(box.querySelectorAll('.tooltip__section'), (s) => [
        text(s.querySelector('.tooltip__heading')),
        Array.from(s.querySelectorAll('.tooltip__chip'), (c) => c.textContent),
      ]),
    };
  })()`);
  if (raw === null) return null;
  const names = (chips: string[]): string[] =>
    chips
      .flatMap((chip) => {
        const [local = '', ...remotes] = chip.split(' | ');
        return [local, ...remotes.map((remote) => `${remote}/${local}`)];
      })
      .sort();
  return { ...raw, sections: raw.sections.map(([heading, chips]) => [heading, names(chips)]) };
}

/** One computed style property of the first element matching `selector`. */
export function computed(page: Page, selector: string, property: string): Promise<string> {
  const node = `document.querySelector(${JSON.stringify(selector)})`;
  return page.evaluate<string>(`getComputedStyle(${node}).${property}`);
}

/** `#rrggbb` as the `rgb(r, g, b)` the browser reports a colour in. */
export function cssRgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => String(Number.parseInt(hex.slice(at, at + 2), 16)));
  return `rgb(${r ?? ''}, ${g ?? ''}, ${b ?? ''})`;
}

/** How far a pixel's colour is from `hex`: the largest difference of one channel. */
export function distance(pixel: readonly number[], hex: string): number {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return Math.max(...channels.map((channel, at) => Math.abs(channel - (pixel[at] ?? 0))));
}

/** The graph canvas as base64 RGBA, and a reader of the RGBA at a CSS point of it. */
export interface Canvas {
  readonly rgba: string;
  readonly at: (x: number, y: number) => number[];
}

/**
 * The canvas once something is drawn on it and four readings in a row agree: a first
 * drawing and a repaint differ on this machine without `--disable-gpu` (the case of
 * `graph-look.spec.ts` lines 63 to 75), so a reading after a hover is compared with a
 * baseline that was itself taken after a repaint.
 */
export async function settledCanvas(page: Page): Promise<Canvas> {
  let last = '';
  let agreeing = 0;
  await expect
    .poll(async () => {
      const now = (await page.evaluate(readCanvas)).rgba;
      const painted = Buffer.from(now, 'base64').some((byte) => byte !== 0);
      agreeing = now === last && painted ? agreeing + 1 : 0;
      last = now;
      return agreeing;
    })
    .toBeGreaterThanOrEqual(4);
  const { width } = await page.evaluate(readCanvas);
  const box = await page.locator('.graph__canvas').boundingBox();
  const bytes = Buffer.from(last, 'base64');
  return {
    rgba: last,
    at: (x, y) => {
      const ratio = width / (box?.width ?? 1);
      const from = (Math.floor(y * ratio) * width + Math.floor(x * ratio)) * 4;
      return [...bytes.subarray(from, from + 4)];
    },
  };
}

/** Open the Graph Options panel, unless it is open. */
async function openPanel(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Graph Options' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
}

/** Set the colour of lane `lane` (1 to 8) in the panel, and close the panel. */
export async function setLaneColour(page: Page, lane: number, hex: string): Promise<void> {
  await openPanel(page);
  await page.locator(`input[type=color][aria-label="Lane ${String(lane)} Colour"]`).fill(hex);
  await page.keyboard.press('Escape');
}

/**
 * A canvas drawn by a repaint the case forces with a harmless option, and settled: what
 * later repaints are compared with. The panel it opens sits over the table, so it is
 * closed with Escape and the point `over` is asserted to lie inside a row again.
 */
export async function baselineCanvas(page: Page, over: { x: number; y: number }): Promise<Canvas> {
  await settledCanvas(page);
  await openPanel(page);
  const format = page.getByRole('combobox', { name: 'Date Format' });
  await format.selectOption({ label: 'Date Only' });
  await format.selectOption({ label: 'Date & Time' });
  const canvas = await settledCanvas(page);
  await page.keyboard.press('Escape');
  const at = `document.elementFromPoint(${String(over.x)}, ${String(over.y)})`;
  expect(await page.evaluate<boolean>(`${at}?.closest('.row') != null`)).toBe(true);
  return canvas;
}

/** The computed cursor of the element under (`x`, `y`) once the pointer has been moved there. */
export async function cursorAt(page: Page, x: number, y: number): Promise<string> {
  await page.mouse.move(x, y);
  return page.evaluate<string>(
    `getComputedStyle(document.elementFromPoint(${String(x)}, ${String(y)})).cursor`,
  );
}

/**
 * A copy of `linear` given 26 branches, each of two commits `b<n> one` and `b<n> two`
 * on its tip, made by `commit-tree` on the commit HEAD is on: each line lives until that
 * commit, so the graph is 27 lanes wide and its lower commits carry no label.
 */
export function wideCopy(): string {
  const repository = ownFixture('linear', 'linear', 5);
  const [tree, base] = [
    git(repository, ['rev-parse', 'HEAD^{tree}']),
    git(repository, ['rev-parse', 'HEAD']),
  ];
  for (let at = 0; at < 26; at += 1) {
    const lower = git(repository, ['commit-tree', tree, '-p', base, '-m', `b${String(at)} one`]);
    const tip = git(repository, ['commit-tree', tree, '-p', lower, '-m', `b${String(at)} two`]);
    git(repository, ['update-ref', `refs/heads/b${String(at)}`, tip]);
  }
  return repository;
}

/**
 * A copy of `stashes` given a remote `origin` whose `main` is on the root, whose `feature`
 * is on `on gone` and whose `HEAD` is `origin/main`, and a tag `v1` on `on gone`.
 * `update-ref`, `symbolic-ref` and `tag` commit nothing.
 */
export function prepared(): string {
  const repository = ownFixture('stashes', 'script', 3);
  const root = git(repository, ['rev-parse', 'main~1']);
  const gone = git(repository, ['rev-parse', 'stash@{1}^1']);
  git(repository, ['update-ref', 'refs/remotes/origin/main', root]);
  git(repository, ['update-ref', 'refs/remotes/origin/feature', gone]);
  git(repository, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);
  git(repository, ['tag', 'v1', gone]);
  return repository;
}

/**
 * A copy of `linear` where HEAD, on `main`, reaches `x` only through the later parent of a
 * merge: `x` then `y` on `commit 5`, a merge `m` of `commit 5` and `y`, `other` on `x` and
 * `main` on `m`. No working tree change: refs only.
 */
export function mergeCopy(): string {
  const repository = ownFixture('linear', 'linear', 5);
  expect(git(repository, ['symbolic-ref', 'HEAD'])).toBe('refs/heads/main');
  const [tree, tip] = [
    git(repository, ['rev-parse', 'HEAD^{tree}']),
    git(repository, ['rev-parse', 'HEAD']),
  ];
  const x = git(repository, ['commit-tree', tree, '-p', tip, '-m', 'x']);
  const y = git(repository, ['commit-tree', tree, '-p', x, '-m', 'y']);
  const m = git(repository, ['commit-tree', tree, '-p', tip, '-p', y, '-m', 'm']);
  git(repository, ['update-ref', 'refs/heads/other', x]);
  git(repository, ['update-ref', 'refs/heads/main', m]);
  return repository;
}

/** Launch on `repository`, wait for its rows, run `body`, close. */
export async function withWindow(
  repository: string,
  body: (page: Page) => Promise<void>,
): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  });
}

/** Check or uncheck *Only Follow First Parent* in the panel, close the panel, and wait for the page without `y`, or with it. */
export async function onlyFirstParent(page: Page, on: boolean): Promise<void> {
  await openPanel(page);
  await page
    .getByRole('checkbox', { name: 'Only Follow First Parent', exact: true })
    .setChecked(on);
  await page.keyboard.press('Escape');
}

/** Press Refresh and wait until it is usable again. */
export async function refresh(page: Page): Promise<void> {
  await page.locator('.bar__refresh').click();
  await expect(page.locator('.bar__refresh')).toBeEnabled();
}

/** A number of a list read from the page; `0` when there is none. */
export const at = (list: readonly number[], index: number): number => list[index] ?? 0;

/** The bounding box of the first element matching `selector`; fails when it has none. */
export async function boxOf(
  page: Page,
  selector: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.locator(selector).boundingBox();
  if (box === null) throw new Error(`${selector} has no box`);
  return box;
}

/** Whether the tooltip's box lies inside the `.graph` view's. */
export function insideView(page: Page): Promise<boolean> {
  return page.evaluate<boolean>(`(() => {
    const b = document.querySelector('.graph__tooltip').getBoundingClientRect();
    const v = document.querySelector('.graph').getBoundingClientRect();
    return b.left >= v.left && b.right <= v.right && b.top >= v.top && b.bottom <= v.bottom;
  })()`);
}

/** Whether a merge commit has the commit as an ancestor: a descendant of it, found by git, that is a merge. */
export function hasMergeAbove(repository: string, hash: string): boolean {
  const above = ['rev-list', '--count', '--merges', '--ancestry-path', '--all', `^${hash}`];
  return git(repository, above) !== '0';
}
