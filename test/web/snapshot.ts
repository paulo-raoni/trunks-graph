import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder under test, and what the snapshot in it says (E08-M01-S04). */

export const folder = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist-web');

export interface Commit {
  /** The full hash. */
  readonly h: string;
  /** The index of its author. */
  readonly a: number;
  /** The author time, Unix seconds. */
  readonly t: number;
  /** The author's offset from UTC in minutes, absent when 0. */
  readonly z?: number;
  readonly s: string;
}

/** The keys of `docs/INTEGRATION-WEB.md` §2 the cases read. */
export interface Snapshot {
  readonly repository: { readonly commitUrl: string };
  readonly authors: readonly string[];
  readonly commits: readonly Commit[];
}

/** The one snapshot the folder ships. */
export function shipped(): Snapshot {
  const snapshots = join(folder, 'snapshots');
  const files = readdirSync(snapshots).filter((file) => file.endsWith('.json'));
  const [file] = files;
  if (files.length !== 1 || file === undefined) {
    throw new Error(`${snapshots} holds ${String(files.length)} snapshots, not one`);
  }
  return JSON.parse(readFileSync(join(snapshots, file), 'utf8')) as Snapshot;
}

/** The commit at `row`, newest first. */
export function commitAt(snapshot: Snapshot, row: number): Commit {
  const commit = snapshot.commits.at(row);
  if (commit === undefined) throw new Error(`the snapshot holds no commit ${String(row)}`);
  return commit;
}
