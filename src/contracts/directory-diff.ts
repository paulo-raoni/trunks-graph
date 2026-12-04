import { detailsTargetOf } from './commit-details';
import type { DetailsTarget } from './commit-details';
import type { Result } from './result';

/**
 * A commit's changes opened in the diff tool configured for git (E04-M02-S11), and
 * the one place a request for it is checked before anything of it reaches git.
 *
 * The feature is `docs/PLAN.md` §2's: "a directory diff opens in the user's
 * `diff.tool` or `diff.guitool`". Which tool git would run is read in the utility
 * process (`src/core/parse/diff-tool.ts`) and git is told to run it; this
 * application draws nothing of it and waits for nothing of it.
 */

/** Open the changes of a commit, against its first parent, in the diff tool. */
export interface DirectoryDiffRequest {
  readonly target: Extract<DetailsTarget, { readonly kind: 'commit' }>;
}

/** What was started. */
export interface DirectoryDiffOpened {
  /** The tool git was told to run (`--tool=`). */
  readonly tool: string;
}

/** The tool git was started with, or why nothing was started. */
export type DirectoryDiffResponse = Result<DirectoryDiffOpened>;

/**
 * The request `value` is, or `null` when it is not one: an object whose `target`
 * {@link detailsTargetOf} accepts as a commit. The answer is a new object holding
 * `target` alone, so a field the page added never travels on.
 */
export function directoryDiffRequestOf(value: unknown): DirectoryDiffRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const target = detailsTargetOf((value as { readonly target?: unknown }).target);
  return target?.kind === 'commit' ? { target } : null;
}
