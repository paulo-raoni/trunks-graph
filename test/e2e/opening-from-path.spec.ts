import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { FURTHER_PAGE_COMMITS } from '../../src/core/page/index';
import type { GitGraphicalBridge } from '../../src/contracts/index';
import { fixtureRoot, removeOwnFixtures, withOwnProfile } from './support/fixtures';
import {
  EMPTY_WINDOW,
  HOOK_ENDS,
  processesNaming,
  reading,
  slowEnvironment,
  slowRepository,
  watchedWindow,
} from './support/opening-frames';

/**
 * An open of a folder named on the command line, which is how the Explorer entry
 * and a shell start the application, shows the same notice as one chosen with Open
 * Repository, and can be cancelled the same way (E04-M02-S01, carried finding
 * C-19). The window's first frame shows the window with nothing open, and the
 * notice follows once that frame is on the screen (E04-M02-FIX-02).
 *
 * **What each frame showed is read in the page, frame by frame**, by the init
 * script of `./support/opening-frames.ts`: after every change to the document it
 * reads, in an animation-frame callback, whether the bar is there, whether the
 * notice is shown, which path the bar names, whether the empty state's message or
 * the failure page is shown, and how many rows are drawn. A case that only waited
 * for the first page would pass with a notice that never appeared, so the first
 * case holds every frame from the first one that shows the bar to the first page.
 * What the reader cannot tell is a change made after its read in the same frame:
 * a card shown by an animation-frame callback registered after the reader's is
 * painted in the frame the reader read without it (E04-M02's review round 02,
 * finding B-03). **The frame the card is painted in is held by Chromium's own
 * entries**: the first case requires the Element Timing entry of the card's folder
 * name to be painted, and presented, strictly later than the first contentful
 * paint, each time compared with the same time of the other. Whether a notice due
 * after its open has ended is shown, and what Escape does before the notice, are
 * the cases of `./opening-late-notice.spec.ts`.
 *
 * **A slow open is made, not waited for**, as in `./opening-notice.spec.ts`: a
 * clean filter sleeps inside `git status`, the open's last git command
 * (`slowRepository`), and each case waits for the filter to be gone before it ends.
 */

test.describe.configure({ timeout: 240_000 });

/** How long after a cancel the git of the open it cancelled may still be seen. */
const ENDED_WITHIN = 5_000;

const NOTICE = '.opening';
const PATH = '.bar__path';

/** Runs in the page: one Load More over the bridge, and whether it was answered with a page. */
async function loadMoreOnce(count: number): Promise<boolean> {
  const bridge = (globalThis as unknown as { gitGraphical: GitGraphicalBridge }).gitGraphical;
  return (await bridge.loadMoreCommits({ count })).ok;
}

/**
 * The card's folder name was first painted in a later frame than the first
 * contentful paint, by Chromium's own entries: its paint time after that paint's
 * paint time, and its presentation time after that paint's presentation time. A
 * missing entry or time fails, and says which.
 */
async function expectCardAfterFirstFrame(page: Page): Promise<void> {
  await expect
    .poll(async () => (await reading(page)).card, {
      message: "Chromium reported no Element Timing entry for the card's folder name",
    })
    .not.toBeNull();
  const { card, contentful } = await reading(page);
  const said = JSON.stringify({ card, contentful });
  expect(contentful, `no first-contentful-paint entry: ${said}`).not.toBeNull();
  for (const time of ['paintTime', 'presentationTime'] as const) {
    const cardTime = card?.[time];
    const firstTime = contentful?.[time];
    expect(typeof cardTime, `the card's entry carries no ${time}: ${said}`).toBe('number');
    expect(typeof firstTime, `the first contentful paint carries no ${time}: ${said}`).toBe(
      'number',
    );
    expect(cardTime, `the card's ${time} is not after the first frame's: ${said}`).toBeGreaterThan(
      firstTime ?? Number.POSITIVE_INFINITY,
    );
  }
  process.stdout.write(`    the card and the first contentful paint, by Chromium: ${said}\n`);
}

/** The notice of `path`, as a person and a screen reader meet it. */
async function expectNotice(page: Page, path: string, name: string): Promise<void> {
  await expect(page.locator(NOTICE)).toBeVisible();
  await expect(page.locator('.opening__name')).toHaveText(name);
  await expect(page.locator('.opening__path')).toHaveText(path);
  await expect(page.locator('.opening__said')).toHaveText(`Opening ${name}, ${path}`);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(page.locator('.stage')).toHaveJSProperty('inert', true);
  await expect(page.locator('.bar__open')).toBeDisabled();
}

/** The window as it is started with no folder: nothing open, Open Repository at rest. */
async function expectEmpty(page: Page): Promise<void> {
  await expect(page.locator(NOTICE)).toBeHidden();
  await expect(page.locator('.opening__said')).toHaveText('');
  await expect(page.locator('.empty-state__message')).toBeVisible();
  await expect(page.locator(PATH)).toHaveText('No repository open');
  await expect(page.locator('.stage')).toHaveJSProperty('inert', false);
  await expect(page.locator('.bar__refresh')).toBeDisabled();
  await expect(page.locator('.bar__open')).toBeEnabled();
  await expect(page.locator('.bar__open')).toHaveText('Open Repository');
}

test.afterEach(removeOwnFixtures);

test('an open named on the command line shows the empty window, then its notice until its first page', async () => {
  const slow = slowRepository();
  await withOwnProfile({ open: slow, env: slowEnvironment(slow) }, async (application) => {
    const page = await watchedWindow(application);
    await expectNotice(page, slow, 'slow-open');
    await expect.poll(() => processesNaming('git.exe', slow)).toBeGreaterThan(0);
    await expect(page.locator(PATH)).toHaveText(slow, { timeout: HOOK_ENDS });
    await expect(page.locator(NOTICE)).toBeHidden();
    await expect(page.locator('.bar__open')).toBeEnabled();
    // The reader records the first page's frame in an animation-frame callback after
    // the last change, so a read made as the page appears can come first (a red of
    // this case, measured in E04-M02-FIX-11): wait for a frame that names the path.
    await expect
      .poll(async () => (await reading(page)).frames.some((frame) => frame.path === slow), {
        message: 'the reader recorded no frame that names the opened path',
      })
      .toBe(true);
    const { frames } = await reading(page);
    const drawn = frames.filter((frame) => frame.bar);
    const said = JSON.stringify(drawn);
    const notice = drawn.findIndex((frame) => frame.notice);
    const first = drawn.findIndex((frame) => frame.path === slow);
    // The first frame that draws the bar shows the empty window, not the card
    // (E04-M02-FIX-02): every frame before the notice shows exactly that.
    expect(notice, said).toBeGreaterThan(0);
    expect(drawn.slice(0, notice), said).toEqual(drawn.slice(0, notice).map(() => EMPTY_WINDOW));
    // Then at least one frame shows the notice before the first page, and every
    // frame until that page shows it over the window with nothing open.
    expect(first, said).toBeGreaterThan(notice);
    for (const frame of drawn.slice(notice, first)) {
      expect(frame, said).toEqual({ ...EMPTY_WINDOW, notice: true });
    }
    expect(drawn[first]?.notice, said).toBe(false);
    // The reader cannot see a card drawn after its read in the frame it read, so
    // the card's own frame is read from Chromium's entries (finding B-03).
    await expectCardAfterFirstFrame(page);
  });
});

test('a cancel of an open named on the command line leaves the window as if started with none', async () => {
  const slow = slowRepository();
  await withOwnProfile({ open: slow, env: slowEnvironment(slow) }, async (application) => {
    const page = await application.firstWindow();
    await expectNotice(page, slow, 'slow-open');
    await expect.poll(() => processesNaming('git.exe', slow)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    // At once: the hook holds git for HOOK_SECONDS, so a wait that ran on would still show it.
    await expect(page.locator(NOTICE)).toBeHidden({ timeout: 3_000 });
    await expectEmpty(page);
    expect(await page.evaluate(loadMoreOnce, FURTHER_PAGE_COMMITS)).toBe(false);
    await expect.poll(() => processesNaming('git.exe', slow), { timeout: ENDED_WITHIN }).toBe(0);
    await expect
      .poll(() => processesNaming('sh.exe', 'sleeping-filter'), { timeout: HOOK_ENDS })
      .toBe(0);
    await expectEmpty(page);
  });
});

test('a failed open named on the command line shows the failure page an Open shows', async () => {
  const notARepository = join(fixtureRoot, 'not-a-repository');
  mkdirSync(notARepository, { recursive: true });
  await withOwnProfile({ open: notARepository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.failure__headline')).toHaveText(
      'That folder is not a git repository.',
    );
    await expect(page.locator(NOTICE)).toBeHidden();
    await expect(page.locator('.failure')).toHaveJSProperty('inert', false);
    await expect(page.locator('.bar__open')).toBeEnabled();
  });
});

test('a folder whose name holds what an address escapes is named and opened whole', async () => {
  const name = 'odd & name #1 %20+';
  const odd = slowRepository(name);
  await withOwnProfile({ open: odd, env: slowEnvironment(odd) }, async (application) => {
    const page = await application.firstWindow();
    await expectNotice(page, odd, name);
    await expect(page.locator(PATH)).toHaveText(odd, { timeout: HOOK_ENDS });
    await expect(page.locator('.row').first()).toContainText('commit 5');
    await expect
      .poll(() => processesNaming('sh.exe', 'sleeping-filter'), { timeout: HOOK_ENDS })
      .toBe(0);
  });
});
