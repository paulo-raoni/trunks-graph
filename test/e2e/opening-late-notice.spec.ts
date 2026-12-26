import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';
import {
  HOOK_ENDS,
  processesNaming,
  reading,
  slowEnvironment,
  slowRepository,
  watchedWindow,
} from './support/opening-frames';
import type { Reading } from './support/opening-frames';

/**
 * The notice of an open named on the command line is due once the window's first
 * frame is on the screen (E04-M02-FIX-02), so two things can happen before it:
 * the open can end, and a person can press Escape. These cases hold both
 * (E04-M02's review round 02, carried findings C-21 and C-22).
 *
 * **The notice is made due late, not waited for.** The frame reader of
 * `./support/opening-frames.ts` holds back every list of paint entries the page's
 * observers would receive until it has read a frame with the open's rows, and
 * delivers them in the task after that frame. The notice is due when the
 * observer of `afterFirstFrame` (`src/ui/opening.ts`) learns of the first
 * contentful paint, so it is due only after the open has ended, however long the
 * open takes on this shared machine, where a fixed delay could be outlasted by the
 * open and the case would test nothing. This couples both cases to how
 * `afterFirstFrame` learns of the first paint, so each requires on every run that
 * the first contentful paint's entry was held, and was delivered after the frame
 * that drew the page; a later change to `afterFirstFrame` fails them rather than
 * leaving them green on nothing.
 */

test.describe.configure({ timeout: 240_000 });

/**
 * The first contentful paint was held, and delivered after the frame that drew
 * the page; three frames have passed since; no frame showed the notice; and the
 * window shows the page with nothing inert.
 */
async function expectNoLateNotice(page: Page, path: string): Promise<void> {
  await expect.poll(async () => (await reading(page)).settled).toBe(true);
  const read: Reading = await reading(page);
  const said = JSON.stringify(read);
  const drawn = read.frames.findIndex((frame) => frame.path === path && frame.rows > 0);
  expect(read.heldContentful, `the first contentful paint was never held: ${said}`).toBe(true);
  expect(drawn, `no frame drew the page: ${said}`).toBeGreaterThanOrEqual(0);
  expect(read.delivered, `the held entries were never delivered: ${said}`).not.toBeNull();
  expect(
    read.delivered,
    `the held entries were delivered before the page: ${said}`,
  ).toBeGreaterThan(drawn);
  expect(
    read.frames.filter((frame) => frame.notice),
    `a frame showed the notice: ${said}`,
  ).toEqual([]);
  await expect(page.locator('.opening')).toBeHidden();
  await expect(page.locator('.opening__said')).toHaveText('');
  await expect(page.locator('.stage')).toHaveJSProperty('inert', false);
  await expect(page.locator('.bar__path')).toHaveText(path);
  await expect(page.locator('.bar__open')).toBeEnabled();
}

test.afterEach(removeOwnFixtures);

test('a notice due after its open named on the command line has ended is never shown', async () => {
  const quick = ownFixture('quick-open', 'linear', 5);
  await withOwnProfile({ open: quick }, async (application) => {
    const page = await watchedWindow(application, true);
    await expect(page.locator('.bar__path')).toHaveText(quick, { timeout: HOOK_ENDS });
    await expect(page.locator('.row').first()).toContainText('commit 5');
    await expectNoLateNotice(page, quick);
  });
});

test('an Escape before the notice of an open named on the command line leaves the open to finish', async () => {
  const slow = slowRepository();
  await withOwnProfile({ open: slow, env: slowEnvironment(slow) }, async (application) => {
    const page = await watchedWindow(application, true);
    // The window has drawn, its first contentful paint is held, and git is running.
    await expect
      .poll(
        async () => {
          const read = await reading(page);
          return read.heldContentful && read.frames.some((frame) => frame.bar);
        },
        { message: 'no frame drew the bar, or the first contentful paint was never held' },
      )
      .toBe(true);
    await expect.poll(() => processesNaming('git.exe', slow)).toBeGreaterThan(0);
    const before = await reading(page);
    const said = JSON.stringify(before);
    expect(before.delivered, `the notice was already due: ${said}`).toBeNull();
    expect(
      before.frames.filter((frame) => frame.notice || frame.rows > 0),
      `a frame showed the notice or the page before Escape: ${said}`,
    ).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('.stage')).toHaveJSProperty('inert', false);
    // Escape did not end the open: its page is drawn once the hook lets git go.
    await expect(page.locator('.bar__path')).toHaveText(slow, { timeout: HOOK_ENDS });
    await expect(page.locator('.row').first()).toContainText('commit 5');
    await expectNoLateNotice(page, slow);
    await expect
      .poll(() => processesNaming('sh.exe', 'sleeping-filter'), { timeout: HOOK_ENDS })
      .toBe(0);
  });
});
