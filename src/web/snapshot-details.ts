import { authorOf, hexHashOf, parentsOf, subjectOf, UNKNOWN_INDEX } from '../contracts/index';
import type { SnapshotDetails, SnapshotRead } from '../contracts/index';

/** The details of the commit `hash` as `snapshot` holds them, or `null` when it lists no such commit. */
export function detailsOf(snapshot: SnapshotRead, hash: string): SnapshotDetails | null {
  const { commits } = snapshot.page;
  const rows = Array.from({ length: commits.count }, (_, row) => row);
  const row = rows.find((each) => hexHashOf(commits, each) === hash);
  if (row === undefined) {
    return null;
  }
  return {
    hash,
    parents: Array.from(parentsOf(commits, row), (parent) =>
      parent === UNKNOWN_INDEX ? null : hexHashOf(commits, parent),
    ),
    author: {
      name: authorOf(commits, row).name,
      time: commits.authorTime[row] ?? 0,
      offsetMinutes: commits.authorTzMinutes[row] ?? 0,
    },
    subject: subjectOf(commits, row),
    address: snapshot.commitUrl?.replaceAll('{hash}', hash) ?? null,
  };
}
