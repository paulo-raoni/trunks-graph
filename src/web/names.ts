import { STARTUP_PATH_PARAMETER } from '../contracts/ipc';

/**
 * Snapshot names and the page's address (E08-M01-S03). A snapshot is a
 * repository to the renderer, and its name, the file's without `.json`, is its
 * path. `scripts/web.js` bundles {@link isSnapshotName} to judge the files it is
 * given, so the build and the page hold one rule.
 */

/** Lower-case letters, digits, `.`, `_` and `-`, beginning with a letter or a digit. */
const SNAPSHOT_NAME = /^[a-z0-9][a-z0-9._-]*$/;

export function isSnapshotName(text: string): boolean {
  return SNAPSHOT_NAME.test(text);
}

/** The names in the content of the page's `snapshots` meta element, the first the default. */
export function snapshotNamesOf(content: string | null): readonly string[] {
  return (content ?? '').split(' ').filter(isSnapshotName);
}

/** The address, relative to the page, that opens `name`. */
export function addressOf(name: string): string {
  return `?${STARTUP_PATH_PARAMETER}=${name}`;
}

/**
 * The query the page's address is given before the renderer reads it, naming the
 * default snapshot, or `null` to leave the address as it is: it names one
 * already, or the build ships none.
 */
export function startingSearch(search: string, names: readonly string[]): string | null {
  const parameters = new URLSearchParams(search);
  const [first] = names;
  const named = parameters.get(STARTUP_PATH_PARAMETER) ?? '';
  if (named !== '' || first === undefined) {
    return null;
  }
  parameters.set(STARTUP_PATH_PARAMETER, first);
  return `?${parameters.toString()}`;
}
