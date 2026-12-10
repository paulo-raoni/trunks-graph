import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { CHECKED_OUT_RING_RADIUS, laneCentreX, ROW_HEIGHT } from '../../src/ui/geometry';
import { UNCOMMITTED_GREY } from '../../src/ui/palette';

import { fixture } from './support/fixtures';
import {
  afterFrames,
  centreY,
  chooseDrawing,
  DRAWING,
  inked,
  muteMerges,
  muteOthers,
  overRow,
  rowsRead,
  setBox,
} from './uncommitted-and-muted-support';
import type { RowRead } from './uncommitted-and-muted-support';
import {
  baselineCanvas,
  boxOf,
  distance,
  git,
  pageInfo,
  settledCanvas,
  withWindow,
} from './vertex-tooltip-support';
import type { Canvas, PageInfo } from './vertex-tooltip-support';

/**
 * The muted rows and the uncommitted row's two drawings on `chaos` (E01-M02-S06): 64 local
 * branches, remote-tracking branches, 18 tags, two stashes, merges of every kind, and
 * uncommitted changes (`b0.txt` modified, `b103.txt` untracked), with HEAD on `wip/current`
 * inside the first 300 rows. The shared fixture is used and never written to. Every
 * expected answer is git's: `git rev-list HEAD` for what HEAD reaches,
 * `git rev-list --parents -n 1 <hash>` for a merge, `git stash list` for a stash.
 */

const SLOW_TEST_MS = 600_000;
const chaos = (): string => fixture('chaos', 'chaos', 3000);

/** Scroll the table to `top` and wait until the rows drawn are the ones of that place. */
async function scrollTo(page: Page, top: number): Promise<void> {
  await page.evaluate(`document.querySelector('.graph__scroll').scrollTop = ${String(top)}`);
  await afterFrames(page);
  const first = Math.floor(top / ROW_HEIGHT);
  await expect
    .poll(async () => (await rowsRead(page)).some((each) => each.row === first + 1))
    .toBe(true);
}

/** Every row of the first page, as written, read one screen at a time. */
async function firstPageRows(page: Page, rows: number): Promise<Map<number, RowRead>> {
  const { height } = await boxOf(page, '.graph__canvas');
  const read = new Map<number, RowRead>();
  for (let top = 0; top < rows * ROW_HEIGHT; top += height - 4 * ROW_HEIGHT) {
    await scrollTo(page, top);
    for (const each of await rowsRead(page)) read.set(each.row, each);
  }
  await scrollTo(page, 0);
  return read;
}

/** What git says of the commit of layout row `row`: whether HEAD reaches it, and its parents. */
interface Git {
  readonly head: ReadonlySet<string>;
  readonly stashes: ReadonlySet<string>;
  readonly parents: (hash: string) => number;
}

function gitOf(repository: string): Git {
  const counted = new Map<string, number>();
  const lines = (args: string[]): string[] =>
    git(repository, args)
      .split('\n')
      .filter((line) => line !== '');
  return {
    head: new Set(lines(['rev-list', 'HEAD'])),
    stashes: new Set(lines(['stash', 'list', '--format=%H'])),
    parents: (hash) => {
      const known = counted.get(hash);
      if (known !== undefined) return known;
      const count =
        git(repository, ['rev-list', '--parents', '-n', '1', hash]).split(' ').length - 1;
      counted.set(hash, count);
      return count;
    },
  };
}

/** How many rows a comparison covered. */
interface Tally {
  covered: number;
  muted: number;
  stashes: number;
  merges: number;
  others: number;
}

/** Expect one row to be as git says, and count it. */
function expectRow(
  each: RowRead,
  hash: string,
  truth: Git,
  rule: (hash: string) => boolean,
): Tally {
  const stash = truth.stashes.has(hash);
  const where = `row ${String(each.row)} ${hash}`;
  expect(hash.startsWith(each.hash), `${where} shows ${each.hash}`).toBe(true);
  expect(each.stash, `${where} is a stash`).toBe(stash);
  expect(each.muted, where).toBe(!stash && rule(hash));
  return {
    covered: 1,
    muted: each.muted ? 1 : 0,
    stashes: stash ? 1 : 0,
    merges: !stash && truth.parents(hash) > 1 ? 1 : 0,
    others: !stash && !truth.head.has(hash) ? 1 : 0,
  };
}

/**
 * Compare each row of `read` with git: muted exactly when `rule` says so of its commit, and
 * never the uncommitted row or a stash.
 */
function compareWithGit(
  read: ReadonlyMap<number, RowRead>,
  info: PageInfo,
  truth: Git,
  rule: (hash: string) => boolean,
): Tally {
  expect(read.get(0)?.muted, 'the uncommitted row').toBe(false);
  const sum: Tally = { covered: 0, muted: 0, stashes: 0, merges: 0, others: 0 };
  for (const each of read.values()) {
    if (each.row < info.offset) continue;
    const one = expectRow(each, info.hashes[each.row - info.offset] ?? '', truth, rule);
    for (const key of Object.keys(sum) as (keyof Tally)[]) sum[key] += one[key];
  }
  return sum;
}

test('on chaos each muting rule alone mutes exactly the rows git says, over the first 300 rows', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = chaos();
  const truth = gitOf(repository);
  await withWindow(repository, async (page) => {
    const info = await pageInfo(page);
    expect(info.hashes.length).toBeGreaterThanOrEqual(300);
    const rows = 300 + info.offset;
    const merges = compareWithGit(
      await firstPageRows(page, rows),
      info,
      truth,
      (hash) => truth.parents(hash) > 1,
    );
    await setBox(page, muteOthers, true);
    await setBox(page, muteMerges, false);
    await page.keyboard.press('Escape');
    const others = compareWithGit(
      await firstPageRows(page, rows),
      info,
      truth,
      (hash) => !truth.head.has(hash),
    );
    expect(merges.muted).toBeGreaterThan(0);
    expect(others.muted).toBeGreaterThan(0);
    expect(others.stashes).toBeGreaterThan(0);
    test.info().annotations.push({
      type: 'rows compared, muted, stashes, merges, non-ancestors',
      description: `merge rule alone: ${JSON.stringify(merges)}; non-ancestor rule alone: ${JSON.stringify(others)}`,
    });
  });
});

/** Whether the column of lane `lane` is inked at canvas height `y`, either pixel beside the lane's centre. */
function column(canvas: Canvas, lane: number, y: number): boolean {
  return (
    inked(canvas.at(laneCentreX(lane) - 0.5, y)) || inked(canvas.at(laneCentreX(lane) + 0.5, y))
  );
}

test('on chaos the second drawing holds, and its dots stay fixed to the content when the table scrolls', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(chaos(), async (page) => {
    const info = await pageInfo(page);
    const headRow = info.headIndex + info.offset;
    expect(info.offset).toBe(1);
    expect(headRow).toBeLessThan(300);
    const lane = info.lanes[0] ?? 0;
    expect(info.lanes[headRow]).toBe(lane);
    await baselineCanvas(page, await overRow(page));
    await chooseDrawing(page, DRAWING.head);
    await page.keyboard.press('Escape');
    const top = await settledCanvas(page);
    expect(inked(top.at(laneCentreX(lane), centreY(0))), 'the uncommitted dot is filled').toBe(
      true,
    );
    expect(distance(top.at(laneCentreX(lane), centreY(0)), UNCOMMITTED_GREY)).toBeLessThanOrEqual(
      2,
    );
    const ratio = await page.evaluate<number>('devicePixelRatio');
    const OFFSET = 10;
    const PERIOD = 4;
    expect(Number.isInteger(OFFSET * ratio) && OFFSET % PERIOD !== 0).toBe(true);
    const { height } = await boxOf(page, '.graph__canvas');
    const [low, high] = [ROW_HEIGHT + 2, Math.min(height - 2, headRow * ROW_HEIGHT - 8)];
    const steps = Array.from(
      { length: Math.floor((high - low) * ratio) },
      (_, at) => low + (at + 0.5) / ratio,
    );
    const unscrolled = steps.map((y) => column(top, lane, y));
    expect(unscrolled.some(Boolean) && unscrolled.some((each) => !each), 'dots, not a line').toBe(
      true,
    );
    await scrollTo(page, OFFSET);
    const scrolled = await settledCanvas(page);
    const shifted = steps.map((y) => column(scrolled, lane, y - OFFSET));
    expect(shifted).toEqual(unscrolled);
    await scrollTo(page, Math.max(0, headRow * ROW_HEIGHT - 100));
    const near = await settledCanvas(page);
    const [x, y] = [laneCentreX(lane), centreY(headRow) - Math.max(0, headRow * ROW_HEIGHT - 100)];
    expect(inked(near.at(x, y)), 'HEAD is clear inside its ring').toBe(false);
    expect(inked(near.at(x + CHECKED_OUT_RING_RADIUS, y)), 'and has a ring').toBe(true);
    test.info().annotations.push({
      type: 'dots fixed to the content',
      description: `device pixel ratio ${String(ratio)}, scroll offset ${String(OFFSET)} (period ${String(PERIOD)}), ${String(steps.length)} device pixels over rows 1 to ${String(Math.floor(high / ROW_HEIGHT))}, ${String(unscrolled.filter(Boolean).length)} inked`,
    });
  });
});
