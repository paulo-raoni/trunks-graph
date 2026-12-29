import { describe, expect, it } from 'vitest';

import { RefFlag, RefKind, RowFlag, snapshotOf, UNKNOWN_INDEX } from './index';
import type { GraphPage, Refs } from './index';

/** Writing a page, over a page written by hand. */

const NAMES = ['main', 'origin/HEAD', 'gone', 'origin/main', 'v1'];

function refsOf(kinds: number[], commits: number[], flags: number[]): Refs {
  const names = NAMES.slice(0, kinds.length);
  let end = 0;
  return {
    count: kinds.length,
    kind: Uint8Array.from(kinds),
    commitIndex: Uint32Array.from(commits),
    nameOffsets: Uint32Array.from([0, ...names.map((name) => (end += name.length))]),
    names: names.join(''),
    flags: Uint8Array.from(flags),
  };
}

const PAGE: GraphPage = {
  commits: {
    count: 2,
    hashes: Uint8Array.from({ length: 40 }, (_, at) => (at < 20 ? 0x0a : 0xf1)),
    parentOffsets: Uint32Array.of(0, 2, 2),
    parentIndices: Uint32Array.of(1, UNKNOWN_INDEX),
    authorId: Uint32Array.of(1, 0),
    committerId: Uint32Array.of(0, 0),
    authorTime: Float64Array.of(100, 80),
    commitTime: Float64Array.of(105, 80),
    authorTzMinutes: Int16Array.of(-180, 0),
    commitTzMinutes: Int16Array.of(0, 0),
    subjectOffsets: Uint32Array.of(0, 5, 8),
    subjects: 'mergeone',
    people: { names: ['Ada', 'Grace'], emails: ['ada@example.invalid', 'grace@example.invalid'] },
  },
  refs: refsOf(
    [RefKind.LocalHead, RefKind.RemoteSymbolicHead, RefKind.Tag, RefKind.RemoteBranch, RefKind.Tag],
    [0, UNKNOWN_INDEX, UNKNOWN_INDEX, 1, 1],
    [RefFlag.CheckedOut, 0, 0, 0, RefFlag.AnnotatedTag],
  ),
  workingTree: {
    hasChanges: false,
    changedFileCount: 0,
    untrackedFileCount: 0,
    headCommitIndex: 0,
    headRefName: 'main',
    isDetached: false,
  },
  layout: {
    rowCount: 2,
    laneIndex: Uint16Array.of(0, 1),
    colourIndex: Uint8Array.of(0, 3),
    flags: Uint8Array.of(RowFlag.Merge | RowFlag.Head | RowFlag.ClipAboveVertex, 0),
    maxLane: 1,
    segmentOffsets: Uint32Array.of(0, 2, 3),
    segmentFromLane: Uint16Array.of(0, 0, 1),
    segmentToLane: Uint16Array.of(0, 1, 1),
    segmentColour: Uint8Array.of(0, 3, 3),
  },
  hasMore: true,
};

const SOURCE = { generator: 'test', name: 'sample' };

describe('the snapshot of a page', () => {
  it('has the keys of the format, in its order, and no address', () => {
    const commitUrl = 'http://example.invalid/{hash}';
    expect(JSON.stringify(snapshotOf(PAGE, { ...SOURCE, commitUrl }))).toBe(
      '{"schemaVersion":1,"generator":"test",' +
        '"repository":{"name":"sample","commitUrl":"http://example.invalid/{hash}"},' +
        '"window":{"count":2,"truncated":true},"head":{"n":"main","c":0},' +
        '"authors":["Grace","Ada"],' +
        '"refs":[{"n":"main","k":"branch","c":0,"f":1},' +
        '{"n":"origin/HEAD","k":"remote-head","c":-1},' +
        '{"n":"origin/main","k":"remote","c":1},{"n":"v1","k":"tag","c":1,"f":2}],' +
        `"commits":[{"h":"${'0a'.repeat(20)}","p":[1,-1],"a":0,"t":100,"d":105,"z":-180,"w":0,` +
        '"s":"merge","x":0,"k":0,"f":21,"e":[0,0,0,0,1,3]},' +
        `{"h":"${'f1'.repeat(20)}","p":[],"a":1,"t":80,"s":"one","x":1,"k":3,"e":[1,1,3]}]}`,
    );
  });

  it('leaves out the commit address when none is given', () => {
    expect(snapshotOf(PAGE, SOURCE).repository).toStrictEqual({ name: 'sample' });
  });

  it('lists once a name that two people share', () => {
    const people = {
      names: ['Ada', 'Ada'],
      emails: ['one@example.invalid', 'two@example.invalid'],
    };
    const snapshot = snapshotOf({ ...PAGE, commits: { ...PAGE.commits, people } }, SOURCE);
    expect(snapshot.authors).toEqual(['Ada']);
    expect(snapshot.commits.map(({ a }) => a)).toEqual([0, 0]);
    expect(JSON.stringify(snapshot)).not.toContain('@');
  });

  it('spells a head outside the window, detached, as null and -1', () => {
    const workingTree = {
      ...PAGE.workingTree,
      headCommitIndex: UNKNOWN_INDEX,
      headRefName: null,
      isDetached: true,
    };
    expect(snapshotOf({ ...PAGE, workingTree }, SOURCE).head).toEqual({ n: null, c: -1 });
  });
});

const UNCOMMITTED = 'a snapshot holds no uncommitted row and no stash';

/** The page with one row's flags replaced. */
function flagged(flags: number): GraphPage {
  return { ...PAGE, layout: { ...PAGE.layout, flags: Uint8Array.of(0, flags) } };
}

describe('a page a snapshot cannot hold', () => {
  it.each([RowFlag.Uncommitted, RowFlag.UncommittedAbove, RowFlag.Stash])(
    'is refused for a row flagged %i',
    (flags) => {
      expect(() => snapshotOf(flagged(flags), SOURCE)).toThrow(new RangeError(UNCOMMITTED));
    },
  );

  it('is refused for a stash reference, on a commit or outside the window', () => {
    for (const commit of [0, UNKNOWN_INDEX]) {
      const page = { ...PAGE, refs: refsOf([RefKind.Stash], [commit], [0]) };
      expect(() => snapshotOf(page, SOURCE)).toThrow(new RangeError(UNCOMMITTED));
    }
  });

  it('is refused for a working tree with changes', () => {
    const page = { ...PAGE, workingTree: { ...PAGE.workingTree, hasChanges: true } };
    expect(() => snapshotOf(page, SOURCE)).toThrow(new RangeError(UNCOMMITTED));
  });

  it.each(['', 'https://example.invalid/', 'git://example.invalid/{hash}'])(
    'is refused with the commit address "%s"',
    (commitUrl) => {
      expect(() => snapshotOf(PAGE, { ...SOURCE, commitUrl })).toThrow(
        new RangeError('commitUrl must start with http:// or https:// and contain {hash}'),
      );
    },
  );
});
