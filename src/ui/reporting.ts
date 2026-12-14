import { FailureKind } from '../contracts/index';
import type { Failure, Result } from '../contracts/index';

import type { Shell } from './shell';

/**
 * How the renderer shows what went wrong, moved out of `./renderer.ts` unchanged
 * to leave it room (E01-M02-S04): a failure shown unless it is a cancellation, a
 * rejection let reach the window, and a keeping that says why it could not.
 */

/**
 * Show a failure, except a cancellation.
 *
 * A dismissed folder chooser is an outcome and not an error
 * (`src/contracts/result.ts`), so it leaves the window exactly as it was.
 */
export function report(shell: Shell, failure: Failure): void {
  if (failure.kind !== FailureKind.Cancelled) shell.showFailure(failure);
}

/**
 * Let a rejection reach the window instead of the void.
 *
 * The bridge resolves every failure the user could be told about as a value, so
 * a rejection means the bridge itself is broken — which is still something the
 * window has to be able to say, and an unhandled rejection says it only to a
 * console nobody has open.
 */
export function run(shell: Shell, work: Promise<void>): void {
  void work.catch((error: unknown) => {
    shell.showFailure({
      ok: false,
      kind: FailureKind.GitFailed,
      message: error instanceof Error ? error.message : String(error),
    });
  });
}

/** Ask the main process to keep something, and show why it could not, if it could not. */
export function keeping(shell: Shell, work: Promise<Result<unknown>>): void {
  run(
    shell,
    work.then((reply) => {
      if (!reply.ok) report(shell, reply);
    }),
  );
}
