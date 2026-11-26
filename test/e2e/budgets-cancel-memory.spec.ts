import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { closeBudgeted, launchBudgeted, processTree, total } from './support/budgets';
import type { ProcessReading } from './support/budgets';
import { fixture } from './support/fixtures';

/**
 * What a cancel leaves behind (E04-M02-S01, carried finding C-20). With the
 * 50 000-commit repository open, it is opened again ten times, and each of those
 * opens is cancelled after the utility process has finished reading it: the read
 * has put its state in place, and the cancel puts back the state it replaced
 * (`cancelOpen` of `src/app/repository-host.ts`). Then the utility process's
 * private bytes are read, once the memory has stopped falling. The same is done
 * with ten opens that complete, and the two are compared.
 *
 * **The bound held is that ten cancelled opens leave the utility process holding
 * at most {@link HEADROOM_BYTES} more than ten completed ones.** Either way one
 * state of the repository is open at the end. Planted in the utility process, one
 * mebibyte kept for each cancel turned this case red. A cancel that kept the state
 * it dropped did not: ten such states, each the first page of this repository,
 * moved the reading by less than one launch moves it from the next. So this case
 * holds what a cancel keeps in mebibytes, not in pages. The readings and the probes
 * are in E04-M02-S01's slice document, *Ten cancelled opens*. The sum over every
 * process is printed beside it and held to nothing.
 *
 * **Each cancel comes after the read, and is a real one.** The open's handler in
 * the main process is wrapped so that its reply, once the utility process has
 * answered it, is held until the case has pressed Escape; the case then releases
 * it, and requires the window to show the repository it showed before. The window
 * drops the late reply (`Answer` of `src/ui/opening.ts`).
 *
 * **How the memory is read** follows `./budgets-memory.spec.ts`: the private
 * bytes of the application's processes, read once their sum has stopped falling
 * ({@link SETTLE}), or at the cap. It is a settled memory reading, so the case
 * carries the `@budgets` tag and runs in `npm run gates:budgets` alone
 * (`AGENTS.md` §11, *Gate tiers*).
 */

test.describe.configure({ timeout: 900_000 });

const COMMITS = 50_000;

/** How many opens each launch makes after the first. */
const OPENS = 10;

/** The service name `src/app/repository-client.ts` gives the utility process. */
const SERVICE_NAME = 'trunks-graph-repository';

/**
 * How much more than ten completed opens the utility process may hold after ten
 * cancelled ones. Measured by E04-M02-S01 on 2026-11-26 with this case on the shared
 * machine: in seven launches ten cancelled opens left it 22.3 to 26.0 MiB, and in nine
 * ten completed ones 23.1 to 26.7 (the slice document has each reading). The highest cancelled
 * reading is 2.9 MiB over the lowest completed one, and this is that with room for a
 * launch neither series met.
 */
const HEADROOM_BYTES = 5 * 1_048_576;

/** The rule of `./budgets-memory.spec.ts` for when the memory has stopped falling. */
const SETTLE = { windowMs: 40_000, fallBytes: 1_000_000, pauseMs: 2_000, capMs: 180_000 };

/** What a launch held once its memory had settled, or at the cap. */
interface Held {
  readonly utility: number;
  readonly sum: number;
  readonly settled: boolean;
}

/** What the wrapped handler has seen, in the main process. */
interface OpenRecord {
  answered: string[];
  returned: string[];
}

/**
 * Runs in the main process: wrap the open's handler so that each reply is
 * recorded once the utility process has answered it, and, with `hold`, handed
 * back only once `releaseOpen` is called.
 */
function holdOpens(electronModule: { ipcMain: unknown }, hold: boolean): void {
  type Handler = (...args: unknown[]) => Promise<{ ok: boolean; kind?: string }>;
  const handlers = (electronModule.ipcMain as { _invokeHandlers?: unknown })._invokeHandlers;
  const original =
    handlers instanceof Map ? (handlers.get('repository:open') as Handler | undefined) : undefined;
  if (!(handlers instanceof Map) || original === undefined) {
    throw new Error('ipcMain no longer keeps its handlers in _invokeHandlers: no open is held');
  }
  const record: OpenRecord = { answered: [], returned: [] };
  let release = (): void => undefined;
  Object.assign(globalThis, {
    openRecord: record,
    releaseOpen: () => {
      release();
    },
  });
  handlers.set('repository:open', async (...args: unknown[]) => {
    const reply = await original(...args);
    const said = reply.ok ? 'ok' : (reply.kind ?? 'failed');
    record.answered.push(said);
    if (hold) {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    }
    record.returned.push(said);
    return reply;
  });
}

const recordOf = (application: ElectronApplication): Promise<OpenRecord> =>
  application.evaluate(() => (globalThis as unknown as { openRecord: OpenRecord }).openRecord);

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
  const readings: { at: number; sum: number }[] = [];
  for (;;) {
    const tree = applicationTree(main);
    const reading = { at: Date.now() - start, sum: total(tree, 'privateBytes') };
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

/** With the repository open, open it {@link OPENS} times more, each cancelled after its read or completed. */
async function heldAfterOpens(repository: string, cancel: boolean): Promise<Held> {
  const budgeted = await launchBudgeted({ open: repository });
  try {
    const { application, page } = budgeted;
    await expect(page.locator('.bar__path')).toHaveText(repository, { timeout: 120_000 });
    await expect(page.locator('.opening')).toBeHidden();
    const firstRow = (await page.locator('.row').first().textContent()) ?? '';
    await application.evaluate(holdOpens, cancel);
    await application.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] });
    }, repository);
    for (let open = 1; open <= OPENS; open += 1) {
      await page.locator('.bar__open').click();
      // The utility process has read the repository and put its state in place.
      await expect
        .poll(async () => (await recordOf(application)).answered.length, { timeout: 120_000 })
        .toBe(open);
      if (cancel) {
        await expect(page.locator('.opening')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.opening')).toBeHidden();
        await application.evaluate(() => {
          (globalThis as unknown as { releaseOpen: () => void }).releaseOpen();
        });
      }
      await expect.poll(async () => (await recordOf(application)).returned.length).toBe(open);
      await expect(page.locator('.opening')).toBeHidden({ timeout: 120_000 });
      await expect(page.locator('.bar__path')).toHaveText(repository);
      await expect(page.locator('.row').first()).toHaveText(firstRow);
    }
    expect((await recordOf(application)).answered).toEqual(
      Array.from({ length: OPENS }, () => 'ok'),
    );
    const main = await application.evaluate(() => process.pid);
    const utility = await application.evaluate(
      ({ app }, name) => app.getAppMetrics().find((each) => each.name === name)?.pid ?? -1,
      SERVICE_NAME,
    );
    return await settledMemory(page, main, utility);
  } finally {
    await closeBudgeted(budgeted);
  }
}

const mebibytes = (bytes: number): string => `${(bytes / 1_048_576).toFixed(1)} MiB`;

test('ten opens cancelled after their read hold no more than ten completed ones @budgets', async () => {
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
