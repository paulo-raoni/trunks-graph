import { expect, test } from '@playwright/test';

import { UNKNOWN_INDEX } from '../../src/contracts/index';
import { laneCentreX, ROW_HEIGHT, VERTEX_RADIUS } from '../../src/ui/geometry';
import { laneColour } from '../../src/ui/palette';

import { drag } from './columns-support';
import { removeOwnFixtures } from './support/fixtures';
import {
  baselineCanvas,
  at,
  boxOf,
  computed,
  cssRgb,
  cursorAt,
  distance,
  fromGit,
  hover,
  insideView,
  mergeCopy,
  onlyFirstParent,
  pageInfo,
  refresh,
  setLaneColour,
  settledCanvas,
  shownBox,
  vertexPoint,
  prepared,
  wideCopy,
  withWindow,
} from './vertex-tooltip-support';

/**
 * The vertex tooltip (E01-M02-S08), in the built application, on copies of the
 * `stashes` fixture this file prepares. Every expected answer comes from git, not
 * from this lane's code (`vertex-tooltip-support.ts`). The commit indices below are
 * those of that page: 0 the stash on `main`, 1 `move main on` (`main`), 2 the stash on
 * `on gone`, 3 `on gone`, 4 `commit 1`, the root; layout row 0 is the uncommitted row.
 */

import { renameSync, rmSync, writeFileSync } from 'node:fs';

test.describe.configure({ timeout: 240_000 });
test.afterEach(removeOwnFixtures);

const ROWS = '.row:not([hidden])';
const TOOLTIP = '.graph__tooltip';

test('every vertex says what git says of its commit, combined chips and remote HEAD included', async () => {
  const repository = prepared();
  await withWindow(repository, async (page) => {
    const info = await pageInfo(page);
    for (const [commit, hash] of info.hashes.entries()) {
      await hover(page, info, commit);
      expect(await shownBox(page)).toEqual(fromGit(repository, hash));
    }
    await expect(page.locator('.tooltip__chip', { hasText: /^main \| origin$/ })).toBeVisible();
    await expect(page.locator('.tooltip__chip', { hasText: /^origin\/HEAD$/ })).toBeVisible();
  });
});

test('the box is bordered in the lane colour in force and is styled', async () => {
  await withWindow(prepared(), async (page) => {
    const info = await pageInfo(page);
    const border = (): Promise<string> => computed(page, TOOLTIP, 'borderTopColor');
    await hover(page, info, 3);
    expect(await border()).toBe(cssRgb(laneColour(at(info.colours, 4))));
    expect(await computed(page, '.tooltip__not', 'fontWeight')).toBe('700');
    expect(await computed(page, '.tooltip__not', 'fontStyle')).toBe('italic');
    await expect(page.locator('.row--hovered')).toHaveCount(1);
    const quiet = await computed(page, `${ROWS}:not(.row--hovered)`, 'backgroundColor');
    expect(await computed(page, '.row--hovered', 'backgroundColor')).not.toBe(quiet);
    expect(await insideView(page)).toBe(true);
    await hover(page, info, 4);
    expect(await computed(page, '.tooltip__remote', 'fontStyle')).toBe('italic');
    await setLaneColour(page, 1, '#ff0000');
    await hover(page, info, 1);
    expect(await border()).toBe('rgb(255, 0, 0)');
    await hover(page, info, 0);
    expect(await border()).toBe(cssRgb(laneColour(1)));
  });
});

test('the hovered vertex is larger, a hovered stash is cleared inside its larger ring', async () => {
  await withWindow(prepared(), async (page) => {
    const info = await pageInfo(page);
    const centre = (commit: number): { x: number; y: number } => ({
      x: laneCentreX(at(info.lanes, commit + 1)),
      y: (commit + 1) * ROW_HEIGHT + ROW_HEIGHT / 2,
    });
    const [dot, stash] = [centre(1), centre(0)];
    const before = await baselineCanvas(page, await vertexPoint(page, info, 2));
    const around = [0, 1, 2, 3, 4, 5, 6, 7].map((step) => ({
      x: dot.x + (VERTEX_RADIUS + 0.75) * Math.cos((step * Math.PI) / 4),
      y: dot.y + (VERTEX_RADIUS + 0.75) * Math.sin((step * Math.PI) / 4),
    }));
    const free = around.find((point) => before.at(point.x, point.y)[3] === 0);
    expect(free, 'a point of the ring away from every line').toBeDefined();
    const ring = { x: stash.x + VERTEX_RADIUS, y: stash.y };
    expect(distance(before.at(ring.x, ring.y), laneColour(1))).toBeLessThanOrEqual(2);
    await hover(page, info, 1);
    const larger = await settledCanvas(page);
    expect(distance(larger.at(free?.x ?? 0, free?.y ?? 0), laneColour(0))).toBeLessThanOrEqual(2);
    await hover(page, info, 0);
    const cleared = await settledCanvas(page);
    expect(cleared.at(ring.x, ring.y)[3]).toBe(0);
    await page.mouse.move(0, 0);
    expect((await settledCanvas(page)).rgba).toBe(before.rgba);
  });
});

test('the pointer is the plain arrow over a commit vertex and a hand everywhere else on its row', async () => {
  await withWindow(prepared(), async (page) => {
    const info = await pageInfo(page);
    const canvas = await boxOf(page, '.graph__canvas');
    const vertex = await vertexPoint(page, info, 2);
    expect(await cursorAt(page, vertex.x, vertex.y)).toBe('default');
    expect(await cursorAt(page, canvas.x + canvas.width + 5, vertex.y)).toBe('pointer');
    expect(await cursorAt(page, vertex.x + 20, vertex.y)).toBe('pointer');
    const dirty = await vertexPoint(page, info, 0);
    expect(await cursorAt(page, dirty.x, dirty.y)).toBe('pointer');
    await expect(page.locator(TOOLTIP)).toBeHidden();
  });
});

test('the box goes when the pointer leaves, on a key and on a click, which opens the details', async () => {
  await withWindow(prepared(), async (page) => {
    const info = await pageInfo(page);
    const vertex = await vertexPoint(page, info, 2);
    await hover(page, info, 1);
    await page.mouse.move(vertex.x + 20, vertex.y);
    await expect(page.locator(TOOLTIP)).toBeHidden();
    await hover(page, info, 1);
    await page.keyboard.press('a');
    await expect(page.locator(TOOLTIP)).toBeHidden();
    await hover(page, info, 3);
    await page.mouse.click(
      (await vertexPoint(page, info, 4)).x,
      (await vertexPoint(page, info, 4)).y,
    );
    await expect(page.locator(TOOLTIP)).toBeHidden();
    await expect(page.locator('.details')).toBeVisible();
  });
});

test('under an open area the box follows the vertex drawn there, and none inside the area', async () => {
  const repository = prepared();
  await withWindow(repository, async (page) => {
    const info = await pageInfo(page);
    await page.locator('.row__subject', { hasText: 'move main on' }).click();
    const area = await boxOf(page, '.details');
    const below = await vertexPoint(page, info, 4);
    await page.mouse.move(below.x, below.y + area.height);
    await expect(page.locator('.tooltip__title')).toHaveText(
      `Commit ${info.hashes[3]?.slice(0, 8) ?? ''}`,
    );
    await page.mouse.move(below.x, area.y + area.height / 2);
    await expect(page.locator(TOOLTIP)).toBeHidden();
    const inArea = await vertexPoint(page, info, 2);
    await page.mouse.move(inArea.x, area.y + area.height / 2);
    await expect(page.locator(TOOLTIP)).toBeHidden();
  });
});

test('a vertex past the column`s edge, on a row with no label, shows no box and no change of pointer', async () => {
  await withWindow(wideCopy(), async (page) => {
    // The column is as wide as its 27 lanes need, so it is dragged narrower to cut some.
    await drag(page, 'graph', -100);
    const info = await pageInfo(page);
    const canvas = await boxOf(page, '.graph__canvas');
    const row = info.lanes.findIndex(
      (lane, row) =>
        laneCentreX(lane) > canvas.width && /one$/.test(info.subjects[row - info.offset] ?? ''),
    );
    expect(row, 'an untipped commit in a lane past the column').toBeGreaterThanOrEqual(0);
    const scroll = `document.querySelector('.graph__scroll').scrollTop = ${String(row * ROW_HEIGHT - 240)}`;
    await page.evaluate(scroll);
    await expect(
      page.locator('.row__subject', { hasText: info.subjects[row - info.offset] ?? '' }),
    ).toBeVisible();
    const point = await vertexPoint(page, info, row);
    const at = `document.elementFromPoint(${String(point.x)}, ${String(point.y)})`;
    expect(
      await page.evaluate<boolean>(
        `${at}?.closest('.row') != null && ${at}.closest('.ref') == null`,
      ),
    ).toBe(true);
    expect(await cursorAt(page, point.x, point.y)).toBe('pointer');
    await expect(page.locator(TOOLTIP)).toBeHidden();
    test.info().annotations.push({
      type: 'row and lane',
      description: `${String(row)} in lane ${String(info.lanes[row])}`,
    });
  });
});

const SCROLL = "document.querySelector('.graph__scroll')";

test('the box hides on a scroll with no pointer event, and a pointer on the head shows none', async () => {
  await withWindow(wideCopy(), async (page) => {
    const info = await pageInfo(page);
    const stop =
      "window.__moves = 0; window.__stop = (e) => { window.__moves += 1; e.stopImmediatePropagation(); }; window.addEventListener('mousemove', window.__stop, true)";
    let moves = 0;
    for (const scroll of [
      () => page.mouse.wheel(0, ROW_HEIGHT),
      () => page.evaluate(`${SCROLL}.scrollTop += ${String(ROW_HEIGHT)}`),
    ]) {
      await hover(page, info, 8);
      await page.evaluate(stop);
      await scroll();
      await expect(page.locator(TOOLTIP)).toBeHidden();
      await page.waitForTimeout(1000);
      await expect(page.locator(TOOLTIP)).toBeHidden();
      moves += await page.evaluate<number>(
        "window.removeEventListener('mousemove', window.__stop, true), window.__moves",
      );
    }
    test.info().annotations.push({ type: 'mousemoves after a scroll', description: String(moves) });
    await page.evaluate(`${SCROLL}.scrollTop = ${String(5.25 * ROW_HEIGHT)}`);
    await hover(page, info, 8);
    const head = await vertexPoint(page, info, 4);
    expect(head.y).toBeLessThan((await boxOf(page, '.graph__canvas')).y);
    await page.mouse.move(head.x, head.y);
    await expect(page.locator(TOOLTIP)).toBeHidden();
  });
});

test('the HEAD line is left out when HEAD is not on the page', async () => {
  const repository = prepared();
  await withWindow(repository, async (page) => {
    await page.getByRole('button', { name: /^Branches:/ }).click();
    await page
      .getByRole('listbox', { name: 'Branches' })
      .getByRole('option', { name: 'origin/feature' })
      .click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.row__subject', { hasText: 'move main on' })).toHaveCount(0);
    const info = await pageInfo(page);
    expect(info.headIndex).toBe(UNKNOWN_INDEX);
    const root = info.subjects.indexOf('commit 1');
    await hover(page, info, root);
    const [shown, expected] = [await shownBox(page), fromGit(repository, info.hashes[root] ?? '')];
    expect(shown?.head).toBeNull();
    expect(expected.head).toBe('This commit is included in HEAD');
    for (const [heading, names] of shown?.sections ?? []) {
      const known = expected.sections.find(([title]) => title === heading)?.[1] ?? [];
      expect(known).toEqual(expect.arrayContaining(names));
    }
  });
});

test('the box follows the walk drawn, not the walk asked for, and never says not included under first parents', async () => {
  const repository = mergeCopy();
  await withWindow(repository, async (page) => {
    const settle = async (on: boolean): Promise<void> => {
      await onlyFirstParent(page, on);
      await expect(page.locator('.row__subject', { hasText: /^y$/ })).toHaveCount(on ? 0 : 1);
    };
    const headOf = async (subject: string): Promise<string | null | undefined> => {
      const info = await pageInfo(page);
      await hover(page, info, info.subjects.indexOf(subject));
      return (await shownBox(page))?.head;
    };
    await settle(true);
    await settle(false);
    await settle(true);
    await refresh(page);
    expect(await headOf('x')).toBeNull();
    expect(await headOf('commit 5')).toBe('This commit is included in HEAD');
    await settle(false);
    await refresh(page);
    expect(await headOf('x')).toBe('This commit is included in HEAD');
    await settle(true);
    const [dotGit, away] = [`${repository}/.git`, `${repository}/.git-away`];
    renameSync(dotGit, away);
    try {
      writeFileSync(dotGit, 'gitdir: missing\n');
      await onlyFirstParent(page, false);
      await expect(page.locator('.failure')).toBeVisible();
    } finally {
      rmSync(dotGit);
      renameSync(away, dotGit);
    }
    expect((await pageInfo(page)).subjects).not.toContain('y');
    await refresh(page);
    expect(await headOf('x')).toBeNull();
  });
});
