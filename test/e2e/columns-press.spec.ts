import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { graphColumnWidth } from '../../src/ui/geometry';

import { drag, entry, frames, openMenu, ROWS, setWindow, widths } from './columns-support';
import { fixture, withOwnProfile } from './support/fixtures';

/**
 * A press on the Graph divider that does not move across changes nothing
 * (E01-M05-S01), on the chaos repository: at 1280 by 800 its automatic width is
 * drawn narrower than the page asks for, so that a press which kept the wrong one
 * of the two would be seen. It is never written to.
 */

test.describe.configure({ timeout: 300_000 });

const SLOW = 300_000;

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

/** Whether the head's menu marks the Graph width as automatic. */
async function marked(page: Page): Promise<boolean> {
  await openMenu(page, 'graph');
  const text = await entry(page, 'Automatic Graph Width').textContent();
  await page.keyboard.press('Escape');
  return text?.startsWith('\u25cf') ?? false;
}

test('on chaos a press on the Graph divider leaves a cut graph automatic', async () => {
  await onChaos(async (_application, page) => {
    const before = await widths(page);
    expect(before.graph).toBeLessThan(NEEDED);
    expect(await marked(page)).toBe(true);
    await drag(page, 'graph', 0);
    expect([await widths(page), await marked(page)]).toEqual([before, true]);
  });
});

test('on chaos a press on the Graph divider leaves a kept width that a narrow window cuts', async () => {
  await onChaos(async (application, page) => {
    await drag(page, 'graph', 50);
    const kept = (await widths(page)).graph;
    await setWindow(application, page, 720, 420);
    expect((await widths(page)).graph).toBeLessThan(kept);
    await drag(page, 'graph', 0);
    await setWindow(application, page, 1280, 800);
    expect((await widths(page)).graph).toBe(kept);
  });
});
