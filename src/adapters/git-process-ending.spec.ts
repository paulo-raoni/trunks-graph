import type * as ChildProcesses from 'node:child_process';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { FailureKind } from '../contracts/index';

import { endedBy, runGit, taskkillPath } from './git-process';

/**
 * How a cancelled run ends its process: the `taskkill` it runs, what it does when
 * that cannot be run or fails, and what it does once the process has exited
 * (E04-M02-S01, carried finding C-31).
 *
 * The process ended is not git but Node, given a script, so that a case can say
 * exactly when it writes, sleeps and exits. `spawn` is wrapped so that each case
 * sees every process the run starts, and can put another program in the place of
 * `taskkill`. In its own file, because the wrapper would otherwise sit under the
 * other cases of `runGit` too.
 */

const { spawned, replacing } = vi.hoisted(() => ({
  /** Every process started through `spawn`, in order. */
  spawned: [] as { command: string; args: readonly string[]; child: ChildProcess }[],
  /** What to start in place of a command, when a case asks. */
  replacing: new Map<string, { command: string; args: readonly string[] }>(),
}));

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  const spawn = (command: string, args: readonly string[], options: SpawnOptions): ChildProcess => {
    const instead = replacing.get(command);
    const child = actual.spawn(instead?.command ?? command, [...(instead?.args ?? args)], options);
    spawned.push({ command, args, child });
    return child;
  };
  return { ...actual, spawn };
});

const windows = process.platform === 'win32';

const ended = {
  ok: false,
  kind: FailureKind.Cancelled,
  message: 'git was ended because the read it was part of was cancelled',
};

/** Far longer than any case waits: a process left running is seen as a case that never ends. */
const SLEEPS_MS = 120_000;

/** A process that says it is ready, then sleeps {@link SLEEPS_MS}. */
const SLEEPER = `process.stdout.write('ready\\n'); setTimeout(() => undefined, ${String(SLEEPS_MS)});`;

/**
 * A process that says it is ready, starts a second that holds its output for
 * `holdMs`, and exits soon after: the shape of a git whose hook outlives it.
 */
function exitingEarly(holdMs: number): string {
  return (
    `const { spawn } = require('node:child_process');` +
    `spawn(process.execPath, ['-e', 'setTimeout(() => undefined, ${String(holdMs)})'], ` +
    `{ stdio: ['ignore', 'inherit', 'inherit'], detached: true, windowsHide: true });` +
    `process.stdout.write('ready\\n'); setTimeout(() => process.exit(0), 100);`
  );
}

/** The processes started as `taskkill`, by the path they were started by. */
function killers(): string[] {
  return spawned.map((each) => each.command).filter((command) => /taskkill/i.test(command));
}

/** Run `script` inside work whose signal `onReady` may abort, and say how long it took to settle. */
async function runEnded(
  script: string,
  onReady: (abort: () => void, child: ChildProcess) => void,
): Promise<{ outcome: unknown; settledMs: number }> {
  const controller = new AbortController();
  const started = Date.now();
  let ready = false;
  const outcome = await endedBy(controller.signal, () =>
    runGit({
      executable: process.execPath,
      args: ['-e', script],
      onOutput: () => {
        if (ready) return;
        ready = true;
        const child = spawned.at(-1)?.child;
        if (child === undefined) throw new Error('the run started no process');
        onReady(() => {
          controller.abort();
        }, child);
      },
    }),
  );
  return { outcome, settledMs: Date.now() - started };
}

afterEach(() => {
  spawned.length = 0;
  replacing.clear();
});

describe('taskkillPath', () => {
  it('is the System32 folder of the Windows directory the environment names', () => {
    expect(taskkillPath({ SystemRoot: 'C:\\Windows' })).toBe('C:\\Windows\\System32\\taskkill.exe');
    expect(taskkillPath({ windir: 'D:\\Win' })).toBe('D:\\Win\\System32\\taskkill.exe');
    expect(taskkillPath({ SystemRoot: 'C:\\Windows', windir: 'D:\\Win' })).toBe(
      'C:\\Windows\\System32\\taskkill.exe',
    );
  });

  it('is nothing when the environment names no Windows directory', () => {
    expect(taskkillPath({})).toBeNull();
    expect(taskkillPath({ SystemRoot: '' })).toBeNull();
  });
});

describe('a run ended by its signal', () => {
  it('ends its process with the taskkill of the system folder, never one found on PATH', async () => {
    const { outcome, settledMs } = await runEnded(SLEEPER, (abort) => {
      abort();
    });
    expect(outcome).toEqual(ended);
    expect(settledMs).toBeLessThan(15_000);
    expect(killers()).toEqual(windows ? [taskkillPath(process.env)] : []);
  });

  it('kills its process alone when taskkill cannot be run', async () => {
    const path = taskkillPath(process.env) ?? '';
    replacing.set(path, { command: join(tmpdir(), 'git-graphical-no-taskkill.exe'), args: [] });
    const { outcome, settledMs } = await runEnded(SLEEPER, (abort) => {
      abort();
    });
    expect(outcome).toEqual(ended);
    expect(settledMs).toBeLessThan(15_000);
    expect(killers()).toEqual(windows ? [path] : []);
  });

  it('kills its process alone when taskkill runs and fails', async () => {
    const path = taskkillPath(process.env) ?? '';
    replacing.set(path, { command: process.execPath, args: ['-e', 'process.exit(1)'] });
    const { outcome, settledMs } = await runEnded(SLEEPER, (abort) => {
      abort();
    });
    expect(outcome).toEqual(ended);
    expect(settledMs).toBeLessThan(15_000);
    expect(killers()).toEqual(windows ? [path] : []);
  });

  it('kills nothing by its process id once its process has exited', async () => {
    const holdMs = 3_000;
    const { outcome, settledMs } = await runEnded(exitingEarly(holdMs), (abort, child) => {
      if (child.exitCode !== null) {
        abort();
        return;
      }
      child.once('exit', () => {
        abort();
      });
    });
    expect(outcome).toEqual(ended);
    // The run settles when the second process lets go of the output, not before.
    expect(settledMs).toBeGreaterThanOrEqual(holdMs - 500);
    expect(killers()).toEqual([]);
  });
});
