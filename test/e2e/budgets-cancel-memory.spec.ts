import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { closeBudgeted, launchBudgeted, processTree, total } from './support/budgets';
import type { ProcessReading } from './support/budgets';
import { fixture } from './support/fixtures';

/**
 * What a cancel leaves behind: the memory the processes hold, once it has stopped
 * falling, after ten opens of the 50 000-commit repository that were each
 * cancelled, against ten that each completed (E04-M02-S01, carried finding C-20).
 *
 * **The bound held is that ten cancelled opens leave the utility process, which
 * reads repositories, holding at most {@link HEADROOM_BYTES} more than ten completed
 * ones do.** A completed open leaves one state in place, its first page; a cancelled
 * open leaves none, and the state it replaced is kept only until the next open
 * (E07-M01-S06's slice document, *The memory a cancel keeps*). Planted in the
 * utility process, one mebibyte kept for each cancel read 32.3 MiB against 22.7 and
 * turned this case red. What it does not catch is a cancel keeping less: every
 * cancelled open's first-page read, kept with git left to finish, read 23.9 MiB
 * against 25.9 and stayed green. The readings are in E04-M02-S01's slice document,
 * *Ten cancelled opens*. The sum over every process is printed beside it and held to
 * nothing: the graphics process and the renderer moved by several mebibytes between
 * launches with nothing changed (the same readings).
 *
 * **How the memory is read** follows `./budgets-memory.spec.ts`: the private
 * bytes of the application's processes, read once their sum has stopped falling
 * ({@link SETTLE}), or at the cap. It is a settled memory reading, so the case
 * carries the `@budgets` tag and runs in `npm run gates:budgets` alone
 * (`AGENTS.md` §11, *Gate tiers*).
 *
 * **Each cancel is a real one.** The open's reply is recorded in the main process,
 * where its handler answers, and the case requires all ten to have answered
 * `cancelled`: an open that finished before its cancel arrived would measure a
 * completed open again.
 */

test.describe.configure({ timeout: 900_000 });

const COMMITS = 50_000;

/** How many opens each launch makes. */
const OPENS = 10;

/** How long after the notice appears each open is cancelled, while git still reads. */
const CANCEL_AFTER_MS = 200;

/**
 * How much more than ten completed opens the utility process may hold after ten
 * cancelled ones. Measured by E04-M02-S01 on 2026-11-26, by this case and by the
 * script it was written from, on the shared machine with the load not sampled: in
 * six launches ten cancelled opens left it 21.1 to 23.9 MiB, and in ten launches
 * ten completed ones left it 22.7 to 27.3. The highest cancelled reading is 1.2 MiB over
 * the lowest completed one, and this is that with room for a launch neither met.
 */
const HEADROOM_BYTES = 4 * 1_048_576;

/** The rule of `./budgets-memory.spec.ts` for when the memory has stopped falling. */
const SETTLE = { windowMs: 40_000, fallBytes: 1_000_000, pauseMs: 2_000, capMs: 180_000 };

/** What a launch held once its memory had settled, or at the cap. */
interface Held {
  readonly utility: number;
  readonly sum: number;
  readonly settled: boolean;
}

/** Runs in the main process: record the reply of every open, as its handler answers it. */
function recordOpens(electronModule: { ipcMain: unknown }): void {
  type Handler = (...args: unknown[]) => Promise<{ ok: boolean; kind?: string }>;
  const handlers = (electronModule.ipcMain as { _invokeHandlers?: unknown })._invokeHandlers;
  const original =
    handlers instanceof Map ? (handlers.get('repository:open') as Handler | undefined) : undefined;
  if (!(handlers instanceof Map) || original === undefined) {
    throw new Error('ipcMain no longer keeps its handlers in _invokeHandlers: no open is recorded');
  }
  const replies: string[] = [];
  Object.assign(globalThis, { openReplies: replies });
  handlers.set('repository:open', async (...args: unknown[]) => {
    const reply = await original(...args);
    replies.push(reply.ok ? 'ok' : (reply.kind ?? 'failed'));
    return reply;
  });
}

const repliesOf = (application: ElectronApplication): Promise<string[]> =>
  application.evaluate(() => (globalThis as unknown as { openReplies: string[] }).openReplies);

/**
 * The application's own processes, as `./budgets-memory.spec.ts` reads them: the
 * tree from the main process, less a process created before the parent it names
 * (Windows reuses process identifiers), and less git, which this case does not
 * weigh.
 */
function applicationTree(main: number): readonly ProcessReading[] {
  const tree = processTree(main).filter((each) => each.name.toLowerCase() === 'electron.exe');
  const kept = tree.filter((each) => each.pid === main);
  for (let grew = true; grew;) {
    const added = tree.filter(
      (each) =>
        !kept.includes(each) &&
        kept.some((parent) => parent.pid === each.parent && each.createdAt >= parent.createdAt),
    );
    kept.push(...added);
    grew = added.length > 0;
  }
  return kept;
}

/** Whether, over the newest {@link SETTLE} window, no reading fell its bytes below one before it. */
function stoppedFalling(readings: readonly { at: number; sum: number }[]): boolean {
  const newest = readings.at(-1);
  const from = readings.findLastIndex((each) => each.at <= (newest?.at ?? 0) - SETTLE.windowMs);
  let highest = 0;
  let fall = 0;
  for (const each of readings.slice(Math.max(from, 0))) {
    highest = Math.max(highest, each.sum);
    fall = Math.max(fall, highest - each.sum);
  }
  return from >= 0 && fall < SETTLE.fallBytes;
}

/** Read the tree every {@link SETTLE} pause until its sum stops falling, or at the cap. */
async function settledMemory(page: Page, main: number, utility: number): Promise<Held> {
  const start = Date.now();
  const readings: { at: number; sum: number; tree: readonly ProcessReading[] }[] = [];
  for (;;) {
    const tree = applicationTree(main);
    const reading = { at: Date.now() - start, sum: total(tree, 'privateBytes'), tree };
    readings.push(reading);
    const settled = stoppedFalling(readings);
    if (settled || reading.at > SETTLE.capMs) {
      const reader = tree.filter((each) => each.pid === utility);
      expect(reader).toHaveLength(1);
      return { utility: total(reader, 'privateBytes'), sum: reading.sum, settled };
    }
    await page.waitForTimeout(SETTLE.pauseMs);
  }
}

/** Open the repository {@link OPENS} times, each cancelled or each completed, and read what is held. */
async function heldAfterOpens(repository: string, cancel: boolean): Promise<Held> {
  const budgeted = await launchBudgeted({});
  try {
    const { application, page } = budgeted;
    await expect(page.locator('.empty-state__message')).toBeVisible();
    const main = await application.evaluate(() => process.pid);
    const before = applicationTree(main).map((each) => each.pid);
    await application.evaluate(recordOpens);
    await application.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] });
    }, repository);
    for (let open = 1; open <= OPENS; open += 1) {
      await page.locator('.bar__open').click();
      await expect(page.locator('.opening')).toBeVisible();
      if (cancel) {
        await page.waitForTimeout(CANCEL_AFTER_MS);
        await page.keyboard.press('Escape');
      }
      await expect(page.locator('.opening')).toBeHidden({ timeout: 120_000 });
      // Each open answered before the next is asked, so no two read at once.
      await expect.poll(async () => (await repliesOf(application)).length).toBe(open);
    }
    expect(await repliesOf(application)).toEqual(
      Array.from({ length: OPENS }, () => (cancel ? 'cancelled' : 'ok')),
    );
    // The utility process starts with the first open, after the window was read above.
    const started = applicationTree(main).filter((each) => !before.includes(each.pid));
    expect(started).toHaveLength(1);
    return await settledMemory(page, main, started[0]?.pid ?? -1);
  } finally {
    await closeBudgeted(budgeted);
  }
}

const mebibytes = (bytes: number): string => `${(bytes / 1_048_576).toFixed(1)} MiB`;

test('ten cancelled opens of fifty thousand commits hold no more than ten completed ones @budgets', async () => {
  const repository = fixture('huge', 'large', COMMITS);
  const cancelled = await heldAfterOpens(repository, true);
  const completed = await heldAfterOpens(repository, false);
  for (const [name, held] of [
    ['ten cancelled', cancelled],
    ['ten completed', completed],
  ] as const) {
    process.stdout.write(
      `  ${name}: the utility process ${mebibytes(held.utility)}, every process ` +
        `${mebibytes(held.sum)}${held.settled ? '' : ', read at the cap before it had settled'}\n`,
    );
  }
  expect(cancelled.utility).toBeLessThanOrEqual(completed.utility + HEADROOM_BYTES);
});
