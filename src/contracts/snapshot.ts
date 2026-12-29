import type { GraphPage } from './graph-page';

/**
 * A snapshot: a window of a repository's history as one JSON value, the layout
 * already computed. `docs/INTEGRATION-WEB.md` §2 is the format and says what
 * each key holds; the keys below are declared in the order it lists them, which
 * is the order the writer writes them in.
 */

/** The one version the writer writes and the reader reads. */
export const SNAPSHOT_SCHEMA_VERSION = 1;

/**
 * The kind of a listed reference, at the index that is its `RefKind`. A stash
 * has no entry, because a snapshot lists none.
 */
export const SNAPSHOT_REF_KINDS = ['branch', 'remote', 'tag', 'remote-head'] as const;

export interface SnapshotRef {
  readonly n: string;
  readonly k: (typeof SNAPSHOT_REF_KINDS)[number];
  readonly c: number;
  readonly f?: number;
}

export interface SnapshotCommit {
  readonly h: string;
  readonly p: readonly number[];
  readonly a: number;
  readonly t: number;
  readonly d?: number;
  readonly z?: number;
  readonly w?: number;
  readonly s: string;
  readonly x: number;
  readonly k: number;
  readonly f?: number;
  readonly e: readonly number[];
}

export interface Snapshot {
  readonly schemaVersion: number;
  readonly generator: string;
  readonly repository: { readonly name: string; readonly commitUrl?: string };
  readonly window: { readonly count: number; readonly truncated: boolean };
  readonly head: { readonly n: string | null; readonly c: number };
  readonly authors: readonly string[];
  readonly refs: readonly SnapshotRef[];
  readonly commits: readonly SnapshotCommit[];
}

/** What a snapshot says that a page does not hold. */
export interface SnapshotSource {
  readonly generator: string;
  readonly name: string;
  readonly commitUrl?: string;
}

export interface SnapshotRead extends SnapshotSource {
  readonly page: GraphPage;
}

/** Whether `url` is a commit address template §2 allows. */
export function isCommitUrl(url: string): boolean {
  return /^https?:\/\//.test(url) && url.includes('{hash}');
}
