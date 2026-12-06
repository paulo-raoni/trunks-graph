import { test } from '@playwright/test';

import { launchBudgeted } from './budgets';
import { withOwnProfile } from './fixtures';

/**
 * Three cases that fail on purpose, run only by `../profile-cleanup.spec.ts` in a Playwright
 * run of their own: this file's name is not one `playwright.config.js` matches, so no gate
 * runs it directly. Each prints the user-data directory its application runs on, on a line of
 * its own, so that the case running them can require every one of them gone once that run has
 * ended.
 *
 * Two run out of their time, which is the failure that never reaches the `finally` of
 * `withOwnProfile` or `withBudgeted`; the third throws, which does.
 */

/** A promise that never settles: the body that waits on it runs out of the case's time. */
const never = (): Promise<never> => new Promise<never>(() => undefined);

function say(directory: string): void {
  process.stdout.write(`planted profile: ${directory}\n`);
}

/** Give the running case two more seconds from now, and no more. */
function runOutSoon(started: number): void {
  test.setTimeout(Date.now() - started + 2_000);
}

test('runs out of its time inside withOwnProfile', async () => {
  const started = Date.now();
  await withOwnProfile({}, async (application) => {
    say(await application.evaluate(({ app }) => app.getPath('userData')));
    runOutSoon(started);
    await never();
  });
});

test('runs out of its time after launchBudgeted', async () => {
  const started = Date.now();
  const budgeted = await launchBudgeted({});
  say(budgeted.home);
  runOutSoon(started);
  await never();
});

test('throws inside withOwnProfile', async () => {
  await withOwnProfile({}, async (application) => {
    say(await application.evaluate(({ app }) => app.getPath('userData')));
    throw new Error('planted: this case fails on purpose');
  });
});
