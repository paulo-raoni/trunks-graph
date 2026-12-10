import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import type { GraphOptions } from '../../src/contracts/index';
import {
  CHECKED_OUT_RING_RADIUS,
  HOVERED_VERTEX_RADIUS,
  laneCentreX,
  ROW_HEIGHT,
} from '../../src/ui/geometry';
import { UNCOMMITTED_GREY, laneColour } from '../../src/ui/palette';

import { fixture, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';
import {
  afterFrames,
  aroundRing,
  centreY,
  chooseDrawing,
  cleanProfiles,
  DRAWING,
  drawingList,
  inked,
  labelColours,
  madeHome,
  mutedGrey,
  mutedOf,
  muteMerges,
  muteOthers,
  openPanel,
  overRow,
  rowAt,
  rowsRead,
  runOn,
  setBox,
} from './uncommitted-and-muted-support';
import {
  baselineCanvas,
  distance,
  git,
  hover,
  mergeCopy,
  pageInfo,
  prepared,
  settledCanvas,
  withWindow,
} from './vertex-tooltip-support';

/**
 * The uncommitted row's two drawings and the muted rows (E01-M02-S06), in the built
 * application. On the `stashes` fixture the rows are: 0 the uncommitted row, 1 `stash@{0}`,
 * 2 `move main on` (HEAD), 3 `stash@{1}`, 4 `on gone`, 5 `commit 1`. `chaos` is in
 * `uncommitted-and-muted-chaos.spec.ts`.
 */

const SLOW_TEST_MS = 240_000;
const ROWS = '.row:not([hidden])';

/** The shared `stashes` fixture, which no case here writes into. */
const stashes = (): string => fixture('stashes', 'script', 3);

test.afterEach(async () => {
  removeOwnFixtures();
  await cleanProfiles();
});

test('by default the uncommitted row is a hollow circle joined to HEAD by a solid grey line', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(stashes(), async (page) => {
    const first = await baselineCanvas(page, await overRow(page));
    await openPanel(page);
    await expect(drawingList(page)).toHaveValue(DRAWING.row);
    await expect(muteMerges(page)).toBeChecked();
    await expect(muteOthers(page)).not.toBeChecked();
    const lane0 = laneCentreX(0);
    expect(inked(first.at(lane0, centreY(0))), 'the uncommitted ring is clear inside').toBe(false);
    expect(inked(first.at(lane0, centreY(2))), "HEAD's dot is filled").toBe(true);
    const solid: number[] = [];
    for (let y = centreY(0) + 6; y <= 2 * ROW_HEIGHT + 4; y += 1) {
      const pixel = first.at(lane0, y);
      expect(inked(pixel), `y ${String(y)}`).toBe(true);
      expect(distance(pixel, UNCOMMITTED_GREY), `y ${String(y)}`).toBeLessThanOrEqual(2);
      solid.push(y);
    }
    test
      .info()
      .annotations.push({ type: 'solid line pixels read', description: String(solid.length) });
  });
});

test('the second drawing: a small filled grey dot, a dotted line, and a ring at HEAD', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(stashes(), async (page) => {
    const info = await pageInfo(page);
    const first = await baselineCanvas(page, await overRow(page));
    await chooseDrawing(page, DRAWING.head);
    const second = await settledCanvas(page);
    const lane0 = laneCentreX(0);
    const lane = laneColour(info.colours[2] ?? 0);
    expect(inked(second.at(lane0, centreY(0))), 'the uncommitted dot is filled').toBe(true);
    expect(distance(second.at(lane0, centreY(0)), UNCOMMITTED_GREY)).toBeLessThanOrEqual(2);
    expect(inked(second.at(lane0, centreY(2))), 'HEAD is clear inside its ring').toBe(false);
    for (const [x, y] of aroundRing(2, CHECKED_OUT_RING_RADIUS)) {
      const pixel = second.at(x, y);
      expect(inked(pixel), `ring point ${String(x)}, ${String(y)}`).toBe(true);
      expect(distance(pixel, lane), `ring point ${String(x)}, ${String(y)}`).toBeLessThanOrEqual(6);
    }
    // The stash row's band: the line is dots, so both ink and clear are found along it.
    const band = Array.from({ length: ROW_HEIGHT }, (_, at) =>
      Math.max(
        second.at(lane0 - 0.5, ROW_HEIGHT + at)[3] ?? 0,
        second.at(lane0 + 0.5, ROW_HEIGHT + at)[3] ?? 0,
      ),
    );
    expect(
      band.some((alpha) => alpha > 128),
      'some of the band is inked',
    ).toBe(true);
    expect(
      band.some((alpha) => alpha < 32),
      'some of the band is clear',
    ).toBe(true);
    await hover(page, info, info.headIndex);
    const hovered = await settledCanvas(page);
    expect(inked(hovered.at(lane0, centreY(2))), 'the hovered HEAD is clear inside').toBe(false);
    for (const [x, y] of aroundRing(2, HOVERED_VERTEX_RADIUS)) {
      expect(inked(hovered.at(x, y)), `hovered ring point ${String(x)}, ${String(y)}`).toBe(true);
    }
    await page.mouse.move(0, 0);
    await chooseDrawing(page, DRAWING.row);
    expect((await settledCanvas(page)).rgba).toBe(first.rgba);
  });
});

test('muting non-ancestors of HEAD mutes the commit HEAD does not reach, and no stash', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(stashes(), async (page) => {
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual([]);
    await setBox(page, muteOthers, true);
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual([4]);
    const grey = await mutedGrey(page);
    for (const cell of ['subject', 'date', 'author', 'hash']) {
      await expect(rowAt(page, 4).locator(`.row__${cell}`), cell).toHaveCSS('color', grey);
      await expect(rowAt(page, 2).locator(`.row__${cell}`), cell).not.toHaveCSS('color', grey);
    }
    await setBox(page, muteOthers, false);
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual([]);
  });
});

test('a muted row keeps its labels, and nothing is muted when HEAD is not on the page', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page) => {
    await setBox(page, muteOthers, true);
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual([4]);
    const kept = await labelColours(page, 5);
    expect(kept.length).toBeGreaterThan(0);
    const labels = await labelColours(page, 4);
    expect(labels.length).toBeGreaterThan(0);
    for (const each of labels) expect(each).toBe(kept[0]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Branches:/ }).click();
    await page
      .getByRole('listbox', { name: 'Branches' })
      .getByRole('option', { name: 'origin/feature' })
      .click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.row__subject', { hasText: 'move main on' })).toHaveCount(0);
    await afterFrames(page);
    const rows = await rowsRead(page);
    expect(rows.length).toBeGreaterThan(0);
    expect(mutedOf(rows)).toEqual([]);
  });
});

test('a merge commit is muted by default and in normal text with Mute Merge Commits unchecked', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = fixture('branch-and-merge', 'branch-and-merge', 3);
  const merges = git(repository, ['rev-list', '--parents', '--all'])
    .split('\n')
    .map((line) => line.split(' '))
    .filter((hashes) => hashes.length > 2)
    .map(([hash]) => hash ?? '');
  expect(merges.length).toBeGreaterThan(0);
  await withWindow(repository, async (page) => {
    const mergeRows = async (): Promise<number[]> =>
      (await rowsRead(page))
        .filter((each) => merges.some((hash) => hash.startsWith(each.hash) && each.hash !== ''))
        .map((each) => each.row);
    const expected = await mergeRows();
    expect(expected.length).toBe(merges.length);
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual(expected);
    await setBox(page, muteMerges, false);
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual([]);
    await setBox(page, muteMerges, true);
    await expect.poll(async () => mutedOf(await rowsRead(page))).toEqual(expected);
  });
});

test('a commit HEAD reaches only through the later parent of a merge is not muted', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(mergeCopy(), async (page) => {
    await setBox(page, muteMerges, false);
    await setBox(page, muteOthers, true);
    await page.keyboard.press('Escape');
    for (const name of ['x', 'y']) {
      await expect(page.locator('.row__subject', { hasText: new RegExp(`^${name}$`) })).toHaveCount(
        1,
      );
    }
    await afterFrames(page);
    expect(mutedOf(await rowsRead(page))).toEqual([]);
  });
});

test('HEAD on a later page: nothing is muted by ancestry until it is loaded, then the rows above it are', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = ownFixture('linear', 'linear', 400);
  git(repository, ['checkout', '--detach', 'HEAD~350']);
  const head = git(repository, ['rev-parse', 'HEAD']);
  await withWindow(repository, async (page) => {
    await setBox(page, muteOthers, true);
    await page.keyboard.press('Escape');
    await afterFrames(page);
    expect((await rowsRead(page)).length).toBeGreaterThan(0);
    expect(mutedOf(await rowsRead(page))).toEqual([]);
    await page.locator('.graph__more').click();
    await expect(page.locator('.graph__more')).toBeHidden({ timeout: 60_000 });
    await expect.poll(async () => mutedOf(await rowsRead(page)).length).toBeGreaterThan(0);
    const shown = await rowsRead(page);
    expect(mutedOf(shown)).toEqual(shown.map((each) => each.row));
    await page.evaluate(
      `document.querySelector('.graph__scroll').scrollTop = ${String(345 * ROW_HEIGHT)}`,
    );
    await expect
      .poll(async () =>
        (await rowsRead(page)).some((each) => head.startsWith(each.hash) && each.hash !== ''),
      )
      .toBe(true);
    const near = await rowsRead(page);
    const at = near.find((each) => head.startsWith(each.hash) && each.hash !== '');
    expect(at?.muted).toBe(false);
    expect(near.filter((each) => each.row < (at?.row ?? 0)).every((each) => each.muted)).toBe(true);
    expect(near.filter((each) => each.row >= (at?.row ?? 0)).some((each) => each.muted)).toBe(
      false,
    );
  });
});

test('the drawing and both boxes are kept for the person, whichever repository is open', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const home = madeHome();
  await runOn(home, stashes(), async (page) => {
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await chooseDrawing(page, DRAWING.head);
    await setBox(page, muteMerges, false);
    await setBox(page, muteOthers, true);
    const file = join(home, 'graph-options');
    await expect
      .poll(() => {
        if (!existsSync(file)) return '';
        const kept = JSON.parse(readFileSync(file, 'utf8')) as GraphOptions;
        const { uncommittedChanges, muteMergeCommits, muteNotAncestorsOfHead } = kept;
        return [uncommittedChanges, muteMergeCommits, muteNotAncestorsOfHead].join();
      })
      .toBe('checked-out-commit,false,true');
  });
  for (const repository of [
    fixture('branch-and-merge', 'branch-and-merge', 3),
    fixture('details', 'script', 6),
  ]) {
    await runOn(home, repository, async (page) => {
      await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
      await openPanel(page);
      await expect(drawingList(page)).toHaveValue(DRAWING.head);
      await expect(muteMerges(page)).not.toBeChecked();
      await expect(muteOthers(page)).toBeChecked();
    });
  }
});

test('at the window minimum the three new controls lie inside the panel and the window', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withOwnProfile({ open: fixture('details', 'script', 6) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await application.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(720, 420);
    });
    await page.getByRole('button', { name: 'Graph Options' }).click();
    await page.getByRole('button', { name: 'Reset Colours' }).focus();
    for (const next of [drawingList(page), muteMerges(page), muteOthers(page)]) {
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
    }
    const read = await page.evaluate<{
      window: boolean;
      sideways: boolean;
      panel: boolean;
      control: boolean;
    }>(`(() => {
      const p = document.querySelector('.graph-options__panel');
      const q = p.getBoundingClientRect();
      const c = document.activeElement.getBoundingClientRect();
      const top = q.top + p.clientTop;
      return {
        window: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight,
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        panel: p.scrollWidth <= p.clientWidth,
        control: c.top >= top && c.bottom <= top + p.clientHeight &&
          c.left >= q.left + p.clientLeft && c.right <= q.left + p.clientLeft + p.clientWidth,
      };
    })()`);
    expect(read).toEqual({ window: true, sideways: false, panel: true, control: true });
    const sizes = await page.evaluate<number[]>(
      `(() => { const p = document.querySelector('.graph-options__panel'); const b = p.getBoundingClientRect(); return [b.x, b.y, b.width, b.height, p.scrollWidth, p.clientWidth]; })()`,
    );
    test.info().annotations.push({
      type: 'panel x, y, width, height, scrollWidth, clientWidth at 720 x 420',
      description: sizes.join(', '),
    });
  });
});
