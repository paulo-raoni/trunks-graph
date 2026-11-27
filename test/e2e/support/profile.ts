import type { ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

/**
 * How a launched application's process and its user-data directory are ended
 * and removed. Kept apart from `fixtures.ts`, which reads the fixture store when
 * it loads, so that a unit check can run these two functions on their own.
 */

/** How long {@link ended} waits, by default, for the application to exit before it stops it. */
const EXIT_WAIT_MS = 10_000;

/**
 * Settle once `child` has exited, stopping it, and every process it started,
 * if it has not within {@link EXIT_WAIT_MS}: it is this run's own process,
 * launched by `withOwnProfile` or by a suite that launches for itself, and its
 * profile is about to be removed.
 *
 * The process tree is stopped, not the main process alone, because a case that
 * ran out can leave Electron's own child processes holding a handle in the
 * profile (E04-M01 round 04, finding C-17). A tree that is gone is not enough to
 * remove the directory in the same instant either, which {@link removeProfile}
 * waits for.
 */
export async function ended(child: ChildProcess, within = EXIT_WAIT_MS): Promise<void> {
  const gone = (): boolean => child.exitCode !== null || child.signalCode !== null;
  const exit = (within: number): Promise<void> =>
    new Promise((resolve) => {
      if (gone()) {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, within);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  await exit(within);
  if (!gone()) {
    stopTree(child);
    await exit(within);
  }
}

/** Stop `child` and every process descended from it. */
function stopTree(child: ChildProcess): void {
  if (child.pid !== undefined && process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      return;
    } catch {
      // The tree was already gone, or could not be asked: fall through to the process alone.
    }
  }
  child.kill();
}

/** How long {@link removeProfile} waits for the directory to be free. */
const FREE_WAIT_MS = 30_000;
/** The pause between two attempts to remove the directory. */
const RETRY_MS = 100;

/** Errors a directory is removed again on: a handle somebody still holds in it. */
const HELD = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES']);

/**
 * Remove `directory`, trying again for as long as the error says a process
 * still holds something in it, until `within` milliseconds have passed.
 *
 * The condition is the removal itself succeeding: the wait is for whatever still
 * holds a file in the directory to let go, which a fixed count of retries beside
 * the removal (`removeDirectory` of `test/fixtures/shared-store.ts`: twenty tries
 * a hundred milliseconds apart) does not wait for. An error that is not a held
 * handle is thrown at once, and so is the last one when `within` has passed.
 */
export async function removeProfile(directory: string, within = FREE_WAIT_MS): Promise<void> {
  const until = Date.now() + within;
  for (;;) {
    try {
      rmSync(directory, { recursive: true, force: true });
      leftAtExit.delete(directory);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === undefined || !HELD.has(code) || Date.now() > until) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}

const trackedProcesses: ChildProcess[] = [];
const trackedDirectories: string[] = [];

/**
 * Every user-data directory a launch made that no {@link removeProfile} has removed yet,
 * with the process launched on it once there is one.
 *
 * **Why the removal does not rest on the case alone** (E07-M01's review, C-23). A case that
 * runs out of its time never reaches the `finally` that removes its directory: Playwright
 * fails it, stops the worker the case ran in, and the body's promise is left unsettled.
 * E04-M02-S03 planted a case that waits for ever under `withOwnProfile` and one under
 * `launchBudgeted`, each with a 20 s limit, on 2026-11-26: each left its directory in the
 * system's temporary directory with 16 entries, the application's whole profile. A case that
 * runs out while its application is still starting leaves the directory before anything is
 * written into it, empty: an inference from the order, the directory being made before the
 * launch. So a directory is remembered here as it is made, and whatever is still remembered
 * when the worker's process exits is removed then ({@link removeLeftAtExit}).
 */
const leftAtExit = new Map<string, ChildProcess | undefined>();

/** Remember `directory`, just made for a launch, until it is removed; return it. */
export function madeProfile(directory: string): string {
  leftAtExit.set(directory, undefined);
  return directory;
}

/** Remember `child` as the process launched on `directory`, made by {@link madeProfile}. */
export function launchedOn(directory: string, child: ChildProcess): void {
  if (leftAtExit.has(directory)) leftAtExit.set(directory, child);
}

/**
 * {@link removeProfile} without returning to the event loop, which an exit handler cannot
 * do: the pause between two attempts blocks. A directory that still cannot be removed is said
 * on the standard error, because an exit handler cannot fail.
 */
function removeNow(directory: string): void {
  const until = Date.now() + FREE_WAIT_MS;
  for (;;) {
    try {
      rmSync(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === undefined || !HELD.has(code) || Date.now() > until) {
        process.stderr.write(`could not remove ${directory} at exit: ${String(error)}\n`);
        return;
      }
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_MS);
  }
}

/**
 * Runs as the process exits: stop every process still running that was launched on a
 * remembered directory or handed to {@link tracked}, then remove every directory still
 * remembered.
 */
function removeLeftAtExit(): void {
  for (const child of [...leftAtExit.values(), ...trackedProcesses]) {
    if (child !== undefined && child.exitCode === null && child.signalCode === null) {
      stopTree(child);
    }
  }
  for (const directory of leftAtExit.keys()) removeNow(directory);
  leftAtExit.clear();
}

process.once('exit', removeLeftAtExit);

/** Remember `child` for {@link settleTracked}, and return it. */
export function tracked(child: ChildProcess): ChildProcess {
  trackedProcesses.push(child);
  return child;
}

/** Remember `directory` for {@link settleTracked}, and return it. */
export function trackedDirectory(directory: string): string {
  trackedDirectories.push(directory);
  return madeProfile(directory);
}

/**
 * Wait for every remembered process to end, then remove every remembered
 * directory. For an `afterAll` hook: a case that ran out leaves its application
 * running while that hook runs, and the directory goes only after the process.
 */
export async function settleTracked(): Promise<void> {
  for (const child of trackedProcesses.splice(0)) await ended(child);
  for (const directory of trackedDirectories.splice(0)) await removeProfile(directory);
}
