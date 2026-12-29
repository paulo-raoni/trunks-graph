import { entryAt } from './column-read';
import { authorOf, hexHashOf, parentsOf, subjectOf } from './commit-columns';
import type { GraphPage } from './graph-page';
import { UNKNOWN_INDEX } from './indices';
import { RowFlag } from './layout';
import type { LayoutRows } from './layout';
import { refCommitOf, refFlagsOf, refKindOf, refNameOf } from './ref-list';
import { RefKind } from './refs';
import type { Refs } from './refs';
import { isCommitUrl, SNAPSHOT_REF_KINDS, SNAPSHOT_SCHEMA_VERSION } from './snapshot';
import type { Snapshot, SnapshotCommit, SnapshotRef, SnapshotSource } from './snapshot';

/** An index of the page as a snapshot spells it: -1 where there is none. */
function indexOf(index: number): number {
  return index === UNKNOWN_INDEX ? -1 : index;
}

/**
 * Refuse a page whose layout has rows and lines for what a snapshot never holds:
 * leaving those out would draw a wrong graph.
 *
 * @throws RangeError for an uncommitted row or a stash
 */
function assertRepresentable(page: GraphPage): void {
  const refused = RowFlag.Uncommitted | RowFlag.UncommittedAbove | RowFlag.Stash;
  if (
    page.workingTree.hasChanges ||
    page.refs.kind.includes(RefKind.Stash) ||
    page.layout.flags.some((flags) => (flags & refused) !== 0)
  ) {
    throw new RangeError('a snapshot holds no uncommitted row and no stash');
  }
}

/** The lines crossing `row`, three numbers to a line, in the order they are drawn. */
function linesOf(layout: LayoutRows, row: number): number[] {
  const lines: number[] = [];
  const end = entryAt(layout.segmentOffsets, row + 1);
  for (let at = entryAt(layout.segmentOffsets, row); at < end; at += 1) {
    lines.push(
      entryAt(layout.segmentFromLane, at),
      entryAt(layout.segmentToLane, at),
      entryAt(layout.segmentColour, at),
    );
  }
  return lines;
}

/** Commit `row`, adding its author's name to `authors` when it is new there. */
function commitOf(page: GraphPage, row: number, authors: Map<string, number>): SnapshotCommit {
  const { commits, layout } = page;
  const { name } = authorOf(commits, row);
  const author = authors.get(name) ?? authors.size;
  authors.set(name, author);
  const authored = entryAt(commits.authorTime, row);
  const committed = entryAt(commits.commitTime, row);
  const zone = entryAt(commits.authorTzMinutes, row);
  const commitZone = entryAt(commits.commitTzMinutes, row);
  const flags = entryAt(layout.flags, row);
  return {
    h: hexHashOf(commits, row),
    p: Array.from(parentsOf(commits, row), indexOf),
    a: author,
    t: authored,
    ...(committed === authored ? {} : { d: committed }),
    ...(zone === 0 ? {} : { z: zone }),
    ...(commitZone === zone ? {} : { w: commitZone }),
    s: subjectOf(commits, row),
    x: entryAt(layout.laneIndex, row),
    k: entryAt(layout.colourIndex, row),
    ...(flags === 0 ? {} : { f: flags }),
    e: linesOf(layout, row),
  };
}

/**
 * The references a snapshot lists: those on a commit of the window, and every
 * remote's symbolic HEAD, which is how the renderer learns the remotes' names.
 */
function refsOf(refs: Refs): SnapshotRef[] {
  const listed: SnapshotRef[] = [];
  for (let ref = 0; ref < refs.count; ref += 1) {
    const kind = refKindOf(refs, ref);
    const commit = refCommitOf(refs, ref);
    const name = SNAPSHOT_REF_KINDS[kind as Exclude<RefKind, typeof RefKind.Stash>];
    const flags = refFlagsOf(refs, ref);
    if (commit !== UNKNOWN_INDEX || kind === RefKind.RemoteSymbolicHead) {
      listed.push({
        n: refNameOf(refs, ref),
        k: name,
        c: indexOf(commit),
        ...(flags === 0 ? {} : { f: flags }),
      });
    }
  }
  return listed;
}

/**
 * The snapshot of `page`. `JSON.stringify` of it has the keys in the order of
 * `docs/INTEGRATION-WEB.md` §2, and the same bytes for the same input. No e-mail
 * address and nothing of the working tree but HEAD goes into it.
 *
 * @throws RangeError for a page with an uncommitted row or a stash, and for a
 * `commitUrl` the reader would refuse
 */
export function snapshotOf(page: GraphPage, source: SnapshotSource): Snapshot {
  assertRepresentable(page);
  const { generator, name, commitUrl } = source;
  if (commitUrl !== undefined && !isCommitUrl(commitUrl)) {
    throw new RangeError('commitUrl must start with http:// or https:// and contain {hash}');
  }
  const authors = new Map<string, number>();
  const commits = Array.from({ length: page.commits.count }, (_, row) =>
    commitOf(page, row, authors),
  );
  const { headRefName, headCommitIndex } = page.workingTree;
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    generator,
    repository: { name, ...(commitUrl === undefined ? {} : { commitUrl }) },
    window: { count: commits.length, truncated: page.hasMore },
    head: { n: headRefName, c: indexOf(headCommitIndex) },
    authors: [...authors.keys()],
    refs: refsOf(page.refs),
    commits,
  };
}
