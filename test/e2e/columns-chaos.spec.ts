import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  automaticGraphWidth,
  DEFAULT_GRAPH_OPTIONS,
  drawnWidths,
  graphDragCeiling,
  MIN_COLUMN_WIDTH,
  MIN_DESCRIPTION_WIDTH,
  MIN_GRAPH_COLUMN_WIDTH,
  READABLE_DESCRIPTION_WIDTH,
} from '../../src/contracts/index';
import type { GraphOptions } from '../../src/contracts/index';
import { graphColumnWidth, laneCentreX, ROW_HEIGHT } from '../../src/ui/geometry';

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

/** What the lanes of chaos's first page need: `maxLane` 74, read by the orchestrator on 2026-12-21. */
const NEEDED = graphColumnWidth(74);

/** The table's width, which no test writes down because the platform decides it. */
const tableWidth = (page: Page): Promise<number> =>
  page.evaluate<number>(`document.querySelector('.graph__scroll').clientWidth`);

/** The Graph width the rule of E01-M05-S01 gives for the table as measured, as it is drawn. */
async function ruled(page: Page, options: GraphOptions = DEFAULT_GRAPH_OPTIONS): Promise<number> {
  const available = await tableWidth(page);
  return drawnWidths(available, automaticGraphWidth(available, NEEDED, options), options).graph;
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
    expect(start.graph).toBe(await ruled(page));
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
    await drag(page, 'graph', -(await widths(page)).graph);
    expect((await widths(page)).graph).toBe(MIN_GRAPH_COLUMN_WIDTH);
    await printed(page, 'chaos after the floors');
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('on chaos the canvas follows the Graph column and a vertex still shows its tooltip', async () => {
  await onChaos(async (_application, page) => {
    const start = (await widths(page)).graph;
    await drag(page, 'graph', 40);
    const column = (await widths(page)).graph;
    expect(column).toBe(start + 40);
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
    expect([back.graph, back.date, back.author, back.commit]).toEqual([
      await ruled(page),
      132,
      148,
      84,
    ]);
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
    const aligned = {
      ...DEFAULT_GRAPH_OPTIONS,
      labelAlignment: 'branches-graph-tags-right',
    } as const;
    expect(wide.graph).toBe(await ruled(page, aligned));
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
    expect([back.graph, back.date, back.author, back.commit]).toEqual([
      await ruled(page, aligned),
      132,
      148,
      84,
    ]);
  });
});

const CUT_TITLE = 'Some branches are cut off. Drag the edge or widen the window to see more.';

/** Whether the view says its graph is cut, by class and by the Graph heading's title. */
async function cutState(page: Page): Promise<[boolean, string | null]> {
  return page.evaluate<[boolean, string | null]>(`[
    document.querySelector('.graph').classList.contains('graph--cut'),
    document.querySelector('.graph__heading--graph').getAttribute('title'),
  ]`);
}

test('on chaos the automatic width is what the rule gives at two window sizes, and says when it cuts', async () => {
  await onChaos(async (application, page) => {
    const narrow = await printed(page, 'chaos 1280x800 automatic');
    expect(narrow.graph).toBe(await ruled(page));
    expect(narrow.graph).toBeGreaterThan(320);
    expect(narrow.graph).toBeLessThan(NEEDED);
    expect(await cutState(page)).toEqual([true, CUT_TITLE]);
    await setWindow(application, page, 1900, 1000);
    const wide = await printed(page, 'chaos 1900x1000 automatic');
    expect(wide.graph).toBe(await ruled(page));
    expect(wide.graph).toBeGreaterThan(narrow.graph);
    expect(wide.graph).toBe(NEEDED);
    expect(await cutState(page)).toEqual([false, null]);
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('on chaos a drag goes past 600 to the ceiling the window gives, and a column of 100 is cut', async () => {
  await onChaos(async (_application, page) => {
    const available = await tableWidth(page);
    const ceiling = graphDragCeiling(available, DEFAULT_GRAPH_OPTIONS);
    const reachable = drawnWidths(available, ceiling, DEFAULT_GRAPH_OPTIONS).graph;
    await drag(page, 'graph', 2000);
    expect((await widths(page)).graph).toBe(reachable);
    expect(reachable).toBeGreaterThan(600);
    await drag(page, 'graph', 100);
    expect((await widths(page)).graph).toBe(reachable);
    expect((await cutState(page))[0]).toBe(true);
    await drag(page, 'graph', 100 - reachable);
    expect((await widths(page)).graph).toBe(100);
    expect(await cutState(page)).toEqual([true, CUT_TITLE]);
    expect(await rowsMatchHead(page)).toBe(true);
  });
});

test('on chaos, resizing a text column while the width is automatic moves Graph, and with a kept width Description', async () => {
  await onChaos(async (_application, page) => {
    const before = await widths(page);
    await drag(page, 'commit', -40);
    const after = await widths(page);
    expect(after.commit).toBe(before.commit + 40);
    expect(after.graph).toBe(before.graph - 40);
    expect(after.description).toBe(READABLE_DESCRIPTION_WIDTH);
    await drag(page, 'graph', 20);
    const kept = await widths(page);
    await drag(page, 'commit', 20);
    const last = await widths(page);
    expect([last.graph, last.description]).toEqual([kept.graph, kept.description + 20]);
  });
});

test('on chaos the first width written is the one the rule gives, never the unlimited one', async () => {
  test.setTimeout(SLOW);
  await withOwnProfile({ open: fixture('chaos', 'chaos', 3000) }, async (application) => {
    const page = await application.firstWindow();
    await page.waitForSelector('.graph', { state: 'attached' });
    await page.evaluate(`(() => {
      const view = document.querySelector('.graph');
      window.__written = [];
      new MutationObserver(() => {
        const now = view.style.getPropertyValue('--graph-width');
        if (now !== '' && now !== window.__written.at(-1)) window.__written.push(now);
      }).observe(view, { attributes: true, attributeFilter: ['style'] });
    })()`);
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 120_000 });
    await frames(page);
    const written = await page.evaluate<string[]>(`window.__written`);
    say(`chaos first writes of --graph-width: ${written.join(', ')}`);
    expect(written.length).toBeGreaterThan(0);
    // The table is measured before its spacer is sized, so the scroll bar's width is not yet
    // taken off: the first width is the rule's for the table a scroll bar wider than the final.
    const first = Number.parseFloat(written[0] ?? '');
    const settled = await ruled(page);
    expect(first).toBeGreaterThanOrEqual(settled);
    expect(first).toBeLessThanOrEqual(settled + 20);
    expect(written).not.toContain(`${String(NEEDED)}px`);
  });
});
