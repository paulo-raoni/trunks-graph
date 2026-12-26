import { HASH_BYTE_LENGTH } from './commits';
import type { CommitColumns } from './commits';
import { UNKNOWN_INDEX } from './indices';
import type { LayoutRows } from './layout';
import type { Refs } from './refs';
import { FailureKind } from './result';
import type { Failure, Result } from './result';
import { SNAPSHOT_REF_KINDS, SNAPSHOT_SCHEMA_VERSION } from './snapshot';
import type { Snapshot, SnapshotCommit, SnapshotRead, SnapshotRef } from './snapshot';
import { isFields, wrongPathOf } from './snapshot-check';

function indexOf(index: number): number {
  return index === -1 ? UNKNOWN_INDEX : index;
}

/** The offsets of consecutive runs of these lengths: one more entry than runs. */
function offsetsOf(runs: readonly { readonly length: number }[]): Uint32Array {
  const offsets = new Uint32Array(runs.length + 1);
  let end = 0;
  runs.forEach((run, at) => {
    end += run.length;
    offsets[at + 1] = end;
  });
  return offsets;
}

function hashesOf(commits: readonly SnapshotCommit[]): Uint8Array {
  const hex = commits.map(({ h }) => h).join('');
  return Uint8Array.from({ length: commits.length * HASH_BYTE_LENGTH }, (_, at) =>
    Number.parseInt(hex.slice(2 * at, 2 * at + 2), 16),
  );
}

/** The commit columns. A snapshot names no committer, so the author is it. */
function commitsOf({ commits, authors }: Snapshot): CommitColumns {
  const authorId = Uint32Array.from(commits, ({ a }) => a);
  const subjects = commits.map(({ s }) => s);
  return {
    count: commits.length,
    hashes: hashesOf(commits),
    parentOffsets: offsetsOf(commits.map(({ p }) => p)),
    parentIndices: Uint32Array.from(
      commits.flatMap(({ p }) => p),
      indexOf,
    ),
    authorId,
    committerId: authorId.slice(),
    authorTime: Float64Array.from(commits, ({ t }) => t),
    commitTime: Float64Array.from(commits, ({ t, d = t }) => d),
    authorTzMinutes: Int16Array.from(commits, ({ z = 0 }) => z),
    commitTzMinutes: Int16Array.from(commits, ({ z = 0, w = z }) => w),
    subjectOffsets: offsetsOf(subjects),
    subjects: subjects.join(''),
    people: { names: [...authors], emails: authors.map(() => '') },
  };
}

function layoutOf({ commits }: Snapshot): LayoutRows {
  const laneIndex = Uint16Array.from(commits, ({ x }) => x);
  const lines = commits.flatMap(({ e }) => e);
  const column = (part: number): number[] => lines.filter((_, at) => at % 3 === part);
  const segmentFromLane = Uint16Array.from(column(0));
  const segmentToLane = Uint16Array.from(column(1));
  const widest = (lanes: Uint16Array, start: number): number =>
    lanes.reduce((most, lane) => Math.max(most, lane), start);
  return {
    rowCount: commits.length,
    laneIndex,
    colourIndex: Uint8Array.from(commits, ({ k }) => k),
    flags: Uint8Array.from(commits, ({ f = 0 }) => f),
    maxLane: widest(segmentToLane, widest(segmentFromLane, widest(laneIndex, 0))),
    segmentOffsets: offsetsOf(commits.map(({ e }) => ({ length: e.length / 3 }))),
    segmentFromLane,
    segmentToLane,
    segmentColour: Uint8Array.from(column(2)),
  };
}

function refsOf(refs: readonly SnapshotRef[]): Refs {
  const names = refs.map(({ n }) => n);
  return {
    count: refs.length,
    kind: Uint8Array.from(refs, ({ k }) => SNAPSHOT_REF_KINDS.indexOf(k)),
    commitIndex: Uint32Array.from(refs, ({ c }) => indexOf(c)),
    nameOffsets: offsetsOf(names),
    names: names.join(''),
    flags: Uint8Array.from(refs, ({ f = 0 }) => f),
  };
}

function readOf(snapshot: Snapshot): SnapshotRead {
  const { generator, repository, head, window } = snapshot;
  const { name, commitUrl } = repository;
  return {
    generator,
    name,
    ...(commitUrl === undefined ? {} : { commitUrl }),
    page: {
      commits: commitsOf(snapshot),
      refs: refsOf(snapshot.refs),
      workingTree: {
        hasChanges: false,
        changedFileCount: 0,
        untrackedFileCount: 0,
        headCommitIndex: indexOf(head.c),
        headRefName: head.n,
        isDetached: head.n === null,
      },
      layout: layoutOf(snapshot),
      hasMore: window.truncated,
    },
  };
}

function refused(message: string): Failure {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/**
 * The version a value says it is, for the message that refuses it. Only a number
 * or a string is spelled out: spelling any JSON value could exhaust the stack.
 */
function versionText(version: unknown): string {
  if (typeof version === 'number') {
    return String(version);
  }
  if (typeof version === 'string') {
    return JSON.stringify(version);
  }
  return version === undefined ? 'missing' : 'not a number';
}

/**
 * The page a snapshot holds, from what `JSON.parse` returned. A value that is not
 * a snapshot of the version read answers a `BadRequest` failure that names the
 * version found, or the path of a wrong key. Keys §2 does not list are ignored.
 */
export function readSnapshot(value: unknown): Result<SnapshotRead> {
  if (!isFields(value)) {
    return refused('not a snapshot: the value is not an object');
  }
  const version = value['schemaVersion'];
  if (version !== SNAPSHOT_SCHEMA_VERSION) {
    return refused(
      `not a snapshot this reads: schemaVersion is ${versionText(version)}, ` +
        `and version ${String(SNAPSHOT_SCHEMA_VERSION)} is the one read`,
    );
  }
  const wrong = wrongPathOf(value);
  if (wrong !== undefined) {
    return refused(`not a snapshot: ${wrong} is wrong`);
  }
  return { ok: true, value: readOf(value as unknown as Snapshot) };
}
