import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import type { ChildProcess, ChildProcessWithoutNullStreams } from 'node:child_process';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';

/**
 * Running git once, reading what it says as it says it.
 *
 * Three properties of this module are the ones that matter, and each is a rule
 * of the task rather than a preference.
 *
 * **There is no command string anywhere.** `spawn` is given an argument array
 * and `shell: false`, so a repository path holding a space, a quotation mark, an
 * ampersand or a semicolon is one argument and never a second command.
 *
 * **Standard output is a stream.** Each chunk is handed to the caller as it
 * arrives and then forgotten, so git's whole output is never one string and
 * never one buffer (`docs/ADR-0002-architecture-and-performance.md`
 * decision 4). The largest single allocation on the path is one chunk, which is
 * the pipe's own high-water mark.
 *
 * **Standard error is kept, and it is what the user is shown.** `src/contracts/`
 * says a failure carries git's own message, because a friendlier sentence
 * written here is a sentence the user cannot act on.
 *
 * **One process is started and never ended by this application**: `startGit`, for
 * the diff tool of a commit's changes (E04-M02-S11). Git's folder for the tool is
 * removed by git alone, once the tool exits, and a git that is killed leaves it
 * behind; every other process here is awaited, and ended when its read is.
 */

/**
 * Variables that redirect which repository git reads.
 *
 * Everything else the user has set is left exactly as it is, which is the whole
 * reason `docs/ADR-0001-stack.md` chose the command-line interface. These are
 * removed because each one silently overrides the `-C <path>` this application
 * asked for: an application launched from a shell inside another repository would
 * otherwise read that one and say nothing. `GIT_CONFIG` overrides which file
 * `git config` reads, and with it set git refuses the read of a repository's own
 * settings, so no repository would open.
 */
const REDIRECTING = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
  'GIT_CONFIG',
];

/**
 * Variables set over whatever the person's environment holds, so that no read
 * contacts a network or waits for a person (E02-M04-S01).
 *
 * - `GIT_ALLOW_PROTOCOL=_` allows no transport. The value is a name no protocol
 *   has: on a git that does not know `GIT_NO_LAZY_FETCH`, the empty string and
 *   `none` were both got round through an alias, and `_` was not.
 * - `GIT_NO_LAZY_FETCH=1`: a missing object of a partial clone is not fetched.
 *   What needs it fails with git's own message.
 * - `GIT_TERMINAL_PROMPT=0`: git asks nothing on a terminal.
 *
 * A diff tool started by `startGit` inherits them, and so does any git it starts.
 */
const CLOSED: Readonly<Record<string, string>> = {
  GIT_ALLOW_PROTOCOL: '_',
  GIT_NO_LAZY_FETCH: '1',
  GIT_TERMINAL_PROMPT: '0',
};

/**
 * Bytes of standard error kept for the failure message.
 *
 * Git's diagnostics are a few lines. A bound is here because standard error is
 * the one stream that is accumulated, and an unbounded accumulation of something
 * a repository can make arbitrarily long is the shape of an out-of-memory bug.
 */
const STDERR_LIMIT = 64 * 1024;

/** What a run ended by a cancel answers. */
const ENDED = 'git was ended because the read it was part of was cancelled';

/**
 * The signal that ends every git process a piece of work starts, carried with
 * the work rather than passed to it (E07-M01-S06).
 *
 * Carried, because a page is read by `./git-page.ts` through the port's
 * `readPage`, which takes no signal and is not this module's to change, and the
 * read that has to be ended is five runs deep inside it. An `AsyncLocalStorage`
 * follows the work through every `await` it makes, so each run asks it, when it
 * starts, which signal it belongs to. Work that is given none runs as before.
 */
const ending = new AsyncLocalStorage<AbortSignal>();

/**
 * Do `work` so that every git process it starts, however deep, is ended when
 * `signal` aborts, and none is started once it has. A run ended this way
 * answers a `FailureKind.Cancelled` failure.
 *
 * Ending is `ChildProcess.kill` where that ends git, and on Windows
 * `taskkill /T /F` on the whole tree. The program `discoverGit` finds on `PATH`
 * there is Git for Windows' `cmd\git.exe`, which starts a second `git.exe` and
 * waits for it. The reviewer of E07-M01 round 04 measured on 2026-11-22 (Git
 * 2.56.0.windows.4) that after `kill` on the wrapper the inner `git.exe` and a
 * `core.fsmonitor` hook's `sh.exe` were still running 2 s and 6 s later, and that
 * a `git log` killed at its first chunk wrote 1 557 748 bytes before its pipe
 * closed; that contradicts S06's measurement of 2026-11-21, and why it held then
 * is not established. With `taskkill /T /F` both `git.exe` were gone 2 s and 6 s
 * after the end in a probe of E07-M01-FIX-04, but the `sleep.exe` of a hook stayed
 * until it exited. A run ended hands its `onOutput` nothing more, and settles only
 * once every holder of its output has closed it.
 */
export function endedBy<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return ending.run(signal, work);
}

/** One invocation. */
export interface GitRun {
  /** The git executable, as discovery found it. Never a bare name. */
  readonly executable: string;
  /** Its arguments, already separated. Never a string to be split. */
  readonly args: readonly string[];
  /** Where each chunk of standard output goes, as it arrives. */
  readonly onOutput?: ((chunk: Uint8Array) => void) | undefined;
  /**
   * Text written to git's standard input, which is then closed. Given when what
   * git is to read could outgrow a command line, which Windows refuses past
   * 32 767 characters; omitted, nothing is written and standard input is closed
   * all the same, so a command that reads it (`--stdin`) meets its end at once
   * and does not wait (E07-M01-S01, carried finding C-36).
   */
  readonly input?: string | undefined;
}

/** What the run collected while it was in flight. */
interface RunState {
  readonly errors: Uint8Array[];
  errorBytes: number;
  /** What the output handler threw, which ends the run and becomes its failure. */
  broke: Error | null;
  /** Whether the process could not be started at all. */
  missing: boolean;
  /** Whether the run was ended by the signal of {@link endedBy}. */
  ended: boolean;
}

/**
 * The environment git is given: the user's own, minus what redirects it, with
 * {@link CLOSED} over it.
 */
export function readingEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(source)) {
    if (!REDIRECTING.includes(name)) {
      environment[name] = value;
    }
  }
  return { ...environment, ...CLOSED };
}

/** Everything git wrote to standard error, as text, up to the limit kept. */
function saidOnError(state: RunState): string {
  return Buffer.concat(state.errors).toString('utf8').trim();
}

/** Hand one chunk to the caller, and stop the run if the caller throws. */
function takeOutput(run: GitRun, state: RunState, child: ChildProcess, chunk: Uint8Array): void {
  const sink = run.onOutput;
  if (sink === undefined || state.broke !== null || state.ended) {
    return;
  }
  try {
    sink(chunk);
  } catch (cause) {
    state.broke = cause instanceof Error ? cause : new Error(String(cause));
    child.kill();
  }
}

/**
 * Where Windows keeps `taskkill`: the `System32` folder of the Windows directory
 * `environment` names (`SystemRoot`, else `windir`), or `null` when it names none.
 * Never a bare name looked up on `PATH`, where a folder listed ahead of the
 * system's could hold another program of that name (E04-M02-S01, carried finding
 * C-31).
 */
export function taskkillPath(environment: NodeJS.ProcessEnv): string | null {
  const windows = environment['SystemRoot'] ?? environment['windir'];
  if (windows === undefined || windows === '') {
    return null;
  }
  return `${windows}\\System32\\taskkill.exe`;
}

/**
 * End a git process and every process it started, when the run is ended.
 *
 * On Windows `ChildProcess.kill` ends only the process it is given. The program
 * `discoverGit` finds there is Git for Windows' `cmd\git.exe`, which starts the
 * `git.exe` that reads and waits for it, and both outlived the kill in the
 * reviewer's probes of 2026-11-22 (E07-M01 review round 04, finding B-05). So the
 * tree is ended with the system's `taskkill /T /F` ({@link taskkillPath}); if that
 * cannot be found, cannot be run or fails, the process itself is killed as before
 * (`./git-process-ending.spec.ts`). Other platforms are unchanged.
 */
function endTree(child: ChildProcess): void {
  const taskkill = process.platform === 'win32' ? taskkillPath(process.env) : null;
  if (taskkill === null || child.pid === undefined) {
    child.kill();
    return;
  }
  const killer = spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], {
    windowsHide: true,
    shell: false,
    stdio: 'ignore',
  });
  killer.on('error', () => {
    child.kill();
  });
  killer.on('exit', (code) => {
    if (code !== 0) {
      child.kill();
    }
  });
}

/** Keep standard error for the message, up to {@link STDERR_LIMIT}. */
function takeError(state: RunState, chunk: Uint8Array): void {
  if (state.errorBytes >= STDERR_LIMIT) {
    return;
  }
  state.errors.push(chunk);
  state.errorBytes += chunk.length;
}

/** A failure that carries git's exit status only when git reached one. */
function failedWith(message: string, code: number | null): Result<void> {
  if (code === null) {
    return { ok: false, kind: FailureKind.GitFailed, message };
  }
  return { ok: false, kind: FailureKind.GitFailed, message, exitCode: code };
}

/** What the run amounts to, once the process has closed. */
function outcomeOf(run: GitRun, state: RunState, code: number | null): Result<void> {
  if (state.ended) {
    return { ok: false, kind: FailureKind.Cancelled, message: ENDED };
  }
  if (state.broke !== null) {
    return failedWith(`git output could not be read: ${state.broke.message}`, code);
  }
  if (state.missing) {
    return {
      ok: false,
      kind: FailureKind.GitMissing,
      message: `${run.executable} could not be started`,
    };
  }
  if (code === 0) {
    return { ok: true, value: undefined };
  }
  const said = saidOnError(state);
  return failedWith(said.length > 0 ? said : `git exited with status ${String(code)}`, code);
}

/**
 * Run git to completion.
 *
 * The promise settles on `close` and on nothing else, so the process is awaited
 * on every path: a clean exit, a non-zero exit, a failure to start, and the
 * early termination that follows an output handler throwing. `close` is the
 * event that fires once the streams are done as well as the process, which is
 * what makes "awaited and cleaned up" true rather than likely.
 *
 * A `spawn` that throws, as it does with `ENAMETOOLONG` for a command line the
 * system refuses, is answered as a failure value too, and never as a rejection.
 * So is a run inside {@link endedBy} whose signal has aborted, which starts no
 * process at all.
 */
export function runGit(run: GitRun): Promise<Result<void>> {
  const signal = ending.getStore();
  return new Promise<Result<void>>((settle) => {
    const state: RunState = {
      errors: [],
      errorBytes: 0,
      broke: null,
      missing: false,
      ended: false,
    };
    if (signal?.aborted === true) {
      state.ended = true;
      settle(outcomeOf(run, state, null));
      return;
    }
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(run.executable, [...run.args], {
        env: readingEnvironment(process.env),
        windowsHide: true,
        shell: false,
      });
    } catch (cause) {
      const said = cause instanceof Error ? cause.message : String(cause);
      settle(failedWith(`git could not be started: ${said}`, null));
      return;
    }
    watch(run, state, child, signal, settle);
  });
}

/**
 * Feed the run's input, collect what it says, end it if `signal` aborts, and
 * settle once it has closed.
 */
function watch(
  run: GitRun,
  state: RunState,
  child: ChildProcessWithoutNullStreams,
  signal: AbortSignal | undefined,
  settle: (outcome: Result<void>) => void,
): void {
  child.stdin.on('error', () => {
    // git may exit before it has read its input; its exit status says why.
  });
  child.stdin.end(run.input);
  child.stdout.on('data', (chunk: Uint8Array) => {
    takeOutput(run, state, child, chunk);
  });
  child.stderr.on('data', (chunk: Uint8Array) => {
    takeError(state, chunk);
  });
  child.on('error', (cause: NodeJS.ErrnoException) => {
    if (cause.code === 'ENOENT') {
      state.missing = true;
      return;
    }
    state.broke ??= cause;
  });
  const end = (): void => {
    state.ended = true;
    // Once git has exited, a program it started may still hold its output, and
    // its process id is free for the system to give to another process: nothing
    // is killed by that id then (E04-M02-S01, carried finding C-31).
    if (child.exitCode === null && child.signalCode === null) {
      endTree(child);
    }
  };
  signal?.addEventListener('abort', end, { once: true });
  child.on('close', (code: number | null) => {
    signal?.removeEventListener('abort', end);
    settle(outcomeOf(run, state, code));
  });
}

/**
 * Start git and leave it: answer once it has started, never wait for it, and
 * never end it (E04-M02-S11).
 *
 * This is the one process the application starts and does not end. It is a
 * diff tool's `git difftool`, which stays as long as the person keeps the tool
 * open, and **killing it leaves the folder it made in the temporary directory
 * behind** (measured on 2026-12-04, git 2.56.0.windows.4): only git removes that
 * folder, once the tool exits. So the process is detached, its standard input,
 * output and error are ignored, it is `unref`ed so that it never keeps this
 * process alive, and it is started outside {@link endedBy}, so that a cancelled
 * read, a refresh, a closed window or the application's quit never ends it. The
 * environment is {@link readingEnvironment}'s, like every other run.
 *
 * Answered `{ ok: true }` on git's `spawn` event; a git that could not be
 * started is answered as {@link runGit} answers it.
 */
export function startGit(executable: string, args: readonly string[]): Promise<Result<void>> {
  return new Promise<Result<void>>((settle) => {
    let child: ChildProcess;
    try {
      child = spawn(executable, [...args], {
        env: readingEnvironment(process.env),
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
    } catch (cause) {
      const said = cause instanceof Error ? cause.message : String(cause);
      settle(failedWith(`git could not be started: ${said}`, null));
      return;
    }
    child.on('error', (cause: NodeJS.ErrnoException) => {
      settle(
        cause.code === 'ENOENT'
          ? {
              ok: false,
              kind: FailureKind.GitMissing,
              message: `${executable} could not be started`,
            }
          : failedWith(`git could not be started: ${cause.message}`, null),
      );
    });
    child.once('spawn', () => {
      child.unref();
      settle({ ok: true, value: undefined });
    });
  });
}
