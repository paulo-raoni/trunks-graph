import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  MIN_COLUMN_WIDTH,
  MIN_DESCRIPTION_WIDTH,
  MIN_GRAPH_COLUMN_WIDTH,
} from '../../src/contracts/index';
import { laneCentreX, ROW_HEIGHT } from '../../src/ui/geometry';

import {
  boxes,
  choose,
  COLUMNS,
  drag,
  frames,
  rowsMatchHead,
  ROWS,
  setWindow,
  widths,
} from './columns-support';
import type { Column } from './columns-support';
import { fixture, withOwnProfile } from './support/fixtures';
import { hover, pageInfo } from './vertex-tooltip-support';

/**
 * The columns on the chaos repository (E01-M02-S09), which is wide enough for the
 * Graph column to be 320 pixels and for a narrow window to have something to
 * decide. It is never written to. Every width read is printed, for the slice
 * document.
 */

test.describe.configure({ timeout: 300_000 });

const SLOW = 300_000;
const ALIGNED = 'Branches (aligned to the graph) & Tags (on the right)';
const DIVIDED: readonly Column[] = ['graph', 'date', 'author', 'commit'];

/** Open chaos, run `body` with the application and its page, close. */
async function onChaos(
  body: (application: ElectronApplication, page: Page) => Promise<void>,
): Promise<void> {
  test.setTimeout(SLOW);
  await withOwnProfile({ open: fixture('chaos', 'chaos', 3000) }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 120_000 });
    await setWindow(application, page, 1280, 800);
    await frames(page);
    await body(application, page);
  });
}

const say = (text: string): void => {
  process.stdout.write(`  ${text}\n`);
};

/** Print the five widths the head has. */
async function printed(page: Page, label: string): Promise<Record<Column, number>> {
  const found = await widths(page);
  say(`${label}: ${COLUMNS.map((name) => `${name} ${String(found[name])}`).join(', ')}`);
  return found;
}

test('on chaos each divider moves the column the task names by the drag, and stops at its floor', async () => {
  await onChaos(async (_application, page) => {
    const start = await printed(page, 'chaos 1280x800 normal');
    expect(start.graph).toBe(320);
    for (const column of DIVIDED) {
      for (const delta of [40, -40]) {
        const before = await widths(page);
        await drag(page, column, delta);
        const after = await widths(page);
        const moved = column === 'graph' ? delta : -delta;
        expect(after[column], `${column} by ${String(delta)}`).toBe(before[column] + moved);
        expect(after.description, `description under ${column} ${String(delta)}`).toBeCloseTo(
          before.description - moved,
          1,
        );
        for (const other of DIVIDED.filter((name) => name !== column)) {
          expect(after[other]).toBe(before[other]);
        }
        expect(await rowsMatchHead(page)).toBe(true);
      }
    }
    await drag(page, 'commit', 100);
    expect((await widths(page)).commit).toBe(MIN_COLUMN_WIDTH);
    await drag(page, 'date', 300);
    expect((await widths(page)).date).toBe(MIN_COLUMN_WIDTH);
    await drag(page, 'graph', -400);
    expect((await widths(page)).graph).toBe(MIN_GRAPH_COLUMN_WIDTH);
    await printed(page, 'chaos after the floors');
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('on chaos the canvas follows the Graph column and a vertex still shows its tooltip', async () => {
  await onChaos(async (_application, page) => {
    await drag(page, 'graph', 40);
    const column = (await widths(page)).graph;
    expect(column).toBe(360);
    const canvas = await page.locator('.graph__canvas').boundingBox();
    expect(canvas?.width).toBe(column);
    const info = await pageInfo(page);
    const commit = info.lanes.findIndex(
      (lane, row) => row >= info.offset && laneCentreX(lane) < 300,
    );
    await hover(page, info, commit - info.offset);
    await expect(page.locator('.graph__tooltip')).toBeVisible();
  });
});

test('on chaos, with Date hidden, Author has the divider at its left edge', async () => {
  await onChaos(async (_application, page) => {
    await choose(page, 'description', 'Date');
    await expect(page.locator('.graph__divider--date')).toBeHidden();
    const { head } = await boxes(page);
    const divider = await page.locator('.graph__divider--author').boundingBox();
    expect(
      Math.abs((divider?.x ?? -100) + (divider?.width ?? 0) / 2 - (head[3]?.[0] ?? 0)),
    ).toBeLessThan(1);
    const before = await widths(page);
    await drag(page, 'author', 40);
    expect((await widths(page)).author).toBe(before.author - 40);
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('on chaos a narrow window shrinks what is drawn, and the widths wanted come back with the window', async () => {
  await onChaos(async (application, page) => {
    await drag(page, 'date', -40);
    await drag(page, 'author', 40);
    const wanted = await printed(page, 'chaos dragged, 1280x800');
    expect([wanted.date, wanted.author]).toEqual([172, 108]);
    await setWindow(application, page, 720, 420);
    const narrow = await printed(page, 'chaos dragged, 720x420');
    expect(narrow.date).toBeLessThan(wanted.date);
    await setWindow(application, page, 1280, 800);
    const back = await printed(page, 'chaos dragged, 1280x800 again');
    expect(back).toEqual(wanted);
  });
});

/** Every cell of the head and of the first row lies inside the scrolling element, none overlaps the next, and each row has the head's boxes. */
async function checkedInside(page: Page): Promise<{ client: number; head: number[] }> {
  const client = await page.evaluate<{ left: number; width: number }>(`(() => {
    const scroll = document.querySelector('.graph__scroll');
    return { left: scroll.getBoundingClientRect().left, width: scroll.clientWidth };
  })()`);
  const { head } = await boxes(page);
  expect(head[1]?.[1]).toBeGreaterThanOrEqual(MIN_DESCRIPTION_WIDTH);
  let previousRight = client.left;
  for (const [left, width] of head) {
    expect(left).toBeGreaterThanOrEqual(previousRight - 0.01);
    previousRight = left + width;
  }
  expect(previousRight).toBeLessThanOrEqual(client.left + client.width + 0.01);
  return { client: client.width, head: head.map(([, width]) => width) };
}

/** Scroll by screens over the first 300 rows and check each screen's rows against the head. */
async function scannedScreens(page: Page): Promise<void> {
  const screen = await page.evaluate<number>(
    `document.querySelector('.graph__scroll').clientHeight`,
  );
  for (let top = 0; top < 300 * ROW_HEIGHT; top += screen - ROW_HEIGHT) {
    await page.evaluate(`document.querySelector('.graph__scroll').scrollTop = ${String(top)}`);
    await frames(page);
    expect(await rowsMatchHead(page), `screen at ${String(top)}`).toBe(true);
  }
  await page.evaluate(`document.querySelector('.graph__scroll').scrollTop = 0`);
  await frames(page);
}

/** The details area's first track, as the grid computes it, in pixels. */
async function firstTrack(page: Page): Promise<number> {
  await page.locator(`${ROWS} .row__date`).nth(2).click();
  await expect(page.locator('.details')).toBeVisible();
  await frames(page);
  return page.evaluate<number>(
    `parseFloat(getComputedStyle(document.querySelector('.details')).gridTemplateColumns.split(' ')[0])`,
  );
}

test('on chaos at 720 by 420 under Normal, every column lies inside the window and Graph keeps 320', async () => {
  await onChaos(async (application, page) => {
    await setWindow(application, page, 720, 420);
    const { head } = await checkedInside(page);
    await printed(page, 'chaos 720x420 normal');
    expect(head[0]).toBe(320);
    await scannedScreens(page);
    expect(await firstTrack(page)).toBe(head[0]);
    await setWindow(application, page, 1280, 800);
    const back = await printed(page, 'chaos 1280x800 normal again');
    expect([back.graph, back.date, back.author, back.commit]).toEqual([320, 132, 148, 84]);
  });
});

test('on chaos at 720 by 420 under the aligned value, the text columns are 40 and Graph gives the rest up', async () => {
  await onChaos(async (application, page) => {
    await page.getByRole('button', { name: 'Graph Options' }).click();
    await page
      .getByRole('combobox', { name: 'Reference Label Alignment' })
      .selectOption({ label: ALIGNED });
    await page.keyboard.press('Escape');
    await frames(page);
    const wide = await printed(page, 'chaos 1280x800 aligned');
    expect(wide.graph).toBe(480);
    await setWindow(application, page, 720, 420);
    const { client, head } = await checkedInside(page);
    await printed(page, 'chaos 720x420 aligned');
    expect(head.slice(2)).toEqual([40, 40, 40]);
    expect(head[1]).toBe(MIN_DESCRIPTION_WIDTH);
    expect(head[0]).toBe(client - 280);
    await scannedScreens(page);
    expect(await firstTrack(page)).toBe(head[0]);
    await setWindow(application, page, 1280, 800);
    const back = await printed(page, 'chaos 1280x800 aligned again');
    expect([back.graph, back.date, back.author, back.commit]).toEqual([480, 132, 148, 84]);
  });
});
