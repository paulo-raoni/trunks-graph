import { devNull } from 'node:os';

/**
 * The configuration every git invocation of this application starts with, and the
 * words every argument list of `./git-commands.ts` begins with.
 */

/**
 * Configuration overridden for every invocation so that the output keeps the shape
 * the parsers read (`./git-commands.ts` says why each is there).
 */
export const PARSING_CONFIGURATION: readonly string[] = [
  '-c',
  'log.showSignature=false',
  '-c',
  'i18n.logOutputEncoding=UTF-8',
  '-c',
  'color.diff=never',
];

/**
 * Configuration overridden for every invocation so that reading a repository runs
 * no program it names and contacts no address it names (E02-M04-S01):
 *
 * - `core.fsmonitor=`, the empty value, so that no file-system monitor is run on
 *   any git from the floor up; `false` is not a substitute;
 * - `safe.bareRepository=explicit`: a folder inside a working tree that is shaped
 *   as a bare repository is not opened as one. Git before 2.38 does not know it;
 * - `lfs.url=invalid`: the address git-lfs would take from a committed
 *   `.lfsconfig` is replaced by one it cannot reach. Not `none:`, which git-lfs
 *   reads as an ssh host;
 * - `core.hooksPath`: the null device is given as the hooks path, so that no hook
 *   in a repository's hooks folder runs, for any read and for a diff tool the
 *   application starts (the directory diff's case is in `./git-reading.spec.ts`).
 *   A diff tool, and any git it starts, inherits it with the rest.
 */
export const SAFE_CONFIGURATION: readonly string[] = [
  '-c',
  'core.fsmonitor=',
  '-c',
  'safe.bareRepository=explicit',
  '-c',
  'lfs.url=invalid',
  '-c',
  `core.hooksPath=${devNull}`,
];

/**
 * What every invocation starts with.
 *
 * `--no-optional-locks` keeps a read from writing to the repository: `git status`
 * otherwise refreshes the index.
 */
export function baseArgs(repositoryPath: string): string[] {
  return [
    '--no-pager',
    '--no-optional-locks',
    '-C',
    repositoryPath,
    ...PARSING_CONFIGURATION,
    ...SAFE_CONFIGURATION,
  ];
}
