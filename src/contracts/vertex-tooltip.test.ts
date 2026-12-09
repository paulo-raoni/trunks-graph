import { describe, expect, it } from 'vitest';

import { reachingMarks, tooltipMaxWidth, tooltipPlace, vertexTooltipOf } from './vertex-tooltip';
import { RefFlag, RefKind, UNKNOWN_INDEX } from './index';
import type { GraphPage, Refs } from './index';

const UNLOADED = UNKNOWN_INDEX;

/** The commits of a page written by hand: the parent list of each, as commit indices or `UNLOADED`. */
function commitsOf(parents: readonly (readonly number[])[]): GraphPage['commits'] {
  const offsets = [0];
  for (const list of parents) {
    offsets.push((offsets.at(-1) ?? 0) + list.length);
  }
  // Commit `i` is `deadbe0i` followed by `ff` bytes: its first eight characters are not its first nine.
  const hashes = new Uint8Array(parents.length * 20).fill(0xff);
  for (let commit = 0; commit < parents.length; commit += 1) {
    hashes.set([0xde, 0xad, 0xbe, commit], commit * 20);
  }
  return {
    count: parents.length,
    hashes,
    parentOffsets: Uint32Array.from(offsets),
    parentIndices: Uint32Array.from(parents.flat()),
    authorId: new Uint32Array(parents.length),
    committerId: new Uint32Array(parents.length),
    authorTime: new Float64Array(parents.length),
    commitTime: new Float64Array(parents.length),
    authorTzMinutes: new Int16Array(parents.length),
    commitTzMinutes: new Int16Array(parents.length),
    subjectOffsets: new Uint32Array(parents.length + 1),
    subjects: '',
    people: { names: [], emails: [] },
  };
}

/** One reference of a block written by hand. */
type Ref = readonly [kind: RefKind, name: string, commit: number, checkedOut?: boolean];

/** The block of `refs`, in the order given. */
function refsOf(refs: readonly Ref[]): Refs {
  const offsets = [0];
  for (const [, name] of refs) {
    offsets.push((offsets.at(-1) ?? 0) + name.length);
  }
  return {
    count: refs.length,
    kind: Uint8Array.from(refs.map(([kind]) => kind)),
    commitIndex: Uint32Array.from(refs.map(([, , commit]) => commit)),
    nameOffsets: Uint32Array.from(offsets),
    names: refs.map(([, name]) => name).join(''),
    flags: Uint8Array.from(refs.map(([, , , out]) => (out === true ? RefFlag.CheckedOut : 0))),
  };
}

/** A page of these commits and references, HEAD on commit `head`. */
function pageOf(
  parents: readonly (readonly number[])[],
  refs: readonly Ref[],
  head: number,
): GraphPage {
  return {
    commits: commitsOf(parents),
    refs: refsOf(refs),
    workingTree: {
      hasChanges: false,
      changedFileCount: 0,
      untrackedFileCount: 0,
      headCommitIndex: head,
      headRefName: null,
      isDetached: false,
    },
    layout: {
      rowCount: parents.length,
      laneIndex: new Uint16Array(parents.length),
      colourIndex: new Uint8Array(parents.length),
      flags: new Uint8Array(parents.length),
      maxLane: 0,
      segmentOffsets: new Uint32Array(parents.length + 1),
      segmentFromLane: new Uint16Array(0),
      segmentToLane: new Uint16Array(0),
      segmentColour: new Uint8Array(0),
    },
    hasMore: false,
  };
}

/** The marks of `commit` as a plain list. */
function marksOf(parents: readonly (readonly number[])[], commit: number): number[] {
  return Array.from(reachingMarks(commitsOf(parents), commit));
}

describe('reachingMarks', () => {
  it('marks every commit of a straight line above the one asked for, and it', () => {
    const line = [[1], [2], [3], []];
    expect(marksOf(line, 2)).toEqual([1, 1, 1]);
    expect(marksOf(line, 3)).toEqual([1, 1, 1, 1]);
    expect(marksOf(line, 0)).toEqual([1]);
  });

  it('reaches a commit through a merge`s second parent alone', () => {
    // 0 is a merge of 1 and 2; 1 and 2 both sit on 3.
    const merge = [[1, 2], [3], [3], []];
    expect(marksOf(merge, 2)).toEqual([1, 0, 1]);
    expect(marksOf(merge, 1)).toEqual([1, 1]);
    expect(marksOf(merge, 3)).toEqual([1, 1, 1, 1]);
  });

  it('leaves a commit that does not reach it at 0', () => {
    // 1 and 2 are siblings on 3.
    const siblings = [[1], [3], [3], []];
    expect(marksOf(siblings, 2)).toEqual([0, 0, 1]);
  });

  it('skips a parent that is not loaded', () => {
    expect(marksOf([[UNLOADED], []], 1)).toEqual([0, 1]);
  });

  it('skips a parent after the commit asked for and keeps the others of that commit', () => {
    // 0 has parents 3 (after commit 1) and 1.
    expect(marksOf([[3, 1], [2], [3], []], 1)).toEqual([1, 1]);
    expect(marksOf([[3], [2], [3], []], 1)).toEqual([0, 1]);
  });

  it('does not follow a parent listed above its child', () => {
    // 1's parent is 0, above it, and 0's is 2: 1 truly reaches 2 only through the entry that is not followed.
    expect(marksOf([[2], [0], []], 2)).toEqual([1, 0, 1]);
  });

  it('does not take the first parent entry of the next commit for its own', () => {
    // Commit 0 has no parents; commit 1's only parent is 2.
    expect(marksOf([[], [2], []], 2)).toEqual([0, 1, 1]);
  });

  it('refuses a commit outside the page', () => {
    const commits = commitsOf([[1], []]);
    expect(() => reachingMarks(commits, -1)).toThrow(RangeError);
    expect(() => reachingMarks(commits, 2)).toThrow(/commit 2 is not one of a page of 2/);
    expect(() => reachingMarks(commits, 0.5)).toThrow(RangeError);
  });
});

/**
 * A history with a merge, a stash, a branch tip off the main line and every kind of
 * reference. HEAD is commit 2, the merge, on `main`.
 *
 *     0 stash        parent 2
 *     1 z            parent 4
 *     2 m   (HEAD)   parents 3 and 4
 *     3 a            parent 5
 *     4 b            parent 5
 *     5 root
 */
const HISTORY = [[2], [4], [3, 4], [5], [5], []];

const REFS: readonly Ref[] = [
  [RefKind.LocalHead, 'main', 2, true],
  [RefKind.LocalHead, 'side', 4],
  [RefKind.RemoteBranch, 'origin/main', 3],
  [RefKind.RemoteSymbolicHead, 'origin/HEAD', 3],
  [RefKind.RemoteBranch, 'origin/side', 4],
  [RefKind.Tag, 'v1', 4],
  [RefKind.Tag, 'ghost', UNLOADED],
  [RefKind.Stash, 'stash@{0}', 0],
  [RefKind.LocalHead, 'late', 1],
  [RefKind.RemoteBranch, 'origin/late', 3],
  [RefKind.RemoteBranch, 'origin/solo', 3],
];

const PAGE = pageOf(HISTORY, REFS, 2);
const COMBINED = {
  branchLabels: 'combined',
  showRemoteHeads: true,
  onlyFollowFirstParent: false,
} as const;
const SEPARATE = { ...COMBINED, branchLabels: 'separate' } as const;
const FIRST_PARENT = { ...COMBINED, onlyFollowFirstParent: true } as const;

/** The chip of a branch as the labels of a row hold it. */
function chip(kind: RefKind, name: string, remotes: string[] = [], checkedOut = false): object {
  return { kind, name, checkedOut, remotes };
}

describe('vertexTooltipOf: the title and the HEAD line', () => {
  it('abbreviates the object name to its first eight characters', () => {
    expect(vertexTooltipOf(PAGE, 5, COMBINED).abbreviatedHash).toBe('deadbe05');
  });

  it('says included for HEAD`s own commit, its ancestors and a commit reached by a second parent', () => {
    expect(vertexTooltipOf(PAGE, 2, COMBINED).inHead).toBe(true);
    expect(vertexTooltipOf(PAGE, 5, COMBINED).inHead).toBe(true);
    expect(vertexTooltipOf(PAGE, 4, COMBINED).inHead).toBe(true);
  });

  it('says not included for a commit HEAD cannot reach, and nothing under first parents only', () => {
    expect(vertexTooltipOf(PAGE, 0, COMBINED).inHead).toBe(false);
    expect(vertexTooltipOf(PAGE, 1, COMBINED).inHead).toBe(false);
    expect(vertexTooltipOf(PAGE, 0, FIRST_PARENT).inHead).toBeNull();
    expect(vertexTooltipOf(PAGE, 5, FIRST_PARENT).inHead).toBe(true);
  });

  it('says nothing about HEAD when its commit is not on the page, with or without the option', () => {
    const away = pageOf(HISTORY, REFS, UNLOADED);
    expect(vertexTooltipOf(away, 5, COMBINED).inHead).toBeNull();
    expect(vertexTooltipOf(away, 5, FIRST_PARENT).inHead).toBeNull();
  });

  it('says nothing under first parents only when HEAD is reached through a parent the view does not list', () => {
    // HEAD is commit 0, a merge whose later parent is not loaded: commit 2 may be reached through it.
    const unlisted = pageOf([[1, UNLOADED], [], []], [], 0);
    expect(vertexTooltipOf(unlisted, 2, FIRST_PARENT).inHead).toBeNull();
    expect(vertexTooltipOf(unlisted, 2, COMBINED).inHead).toBe(false);
    expect(vertexTooltipOf(unlisted, 1, FIRST_PARENT).inHead).toBe(true);
  });
});

describe('vertexTooltipOf: the sections', () => {
  it('names the branches, tags and stashes that reach the root, and no reference not loaded', () => {
    expect(vertexTooltipOf(PAGE, 5, COMBINED)).toEqual({
      abbreviatedHash: 'deadbe05',
      inHead: true,
      branches: [
        chip(RefKind.LocalHead, 'main', ['origin'], true),
        chip(RefKind.LocalHead, 'side', ['origin']),
        chip(RefKind.LocalHead, 'late', ['origin']),
        chip(RefKind.RemoteSymbolicHead, 'origin/HEAD'),
        chip(RefKind.RemoteBranch, 'origin/solo'),
      ],
      tags: ['v1'],
      stashes: ['stash@{0}'],
    });
  });

  it('combines a local branch and a remote one that sit on different commits when both reach', () => {
    // `main` is on 2 and `origin/main` on 3: both reach 5, one chip. `late` is on 1, which does not reach 3,
    // so `origin/late` is a chip of its own, and a reference after the commit is not named.
    expect(vertexTooltipOf(PAGE, 3, COMBINED)).toEqual({
      abbreviatedHash: 'deadbe03',
      inHead: true,
      branches: [
        chip(RefKind.LocalHead, 'main', ['origin'], true),
        chip(RefKind.RemoteSymbolicHead, 'origin/HEAD'),
        chip(RefKind.RemoteBranch, 'origin/late'),
        chip(RefKind.RemoteBranch, 'origin/solo'),
      ],
      tags: [],
      stashes: ['stash@{0}'],
    });
  });

  it('names a stash only on the stash`s own vertex and what it is made on', () => {
    expect(vertexTooltipOf(PAGE, 0, COMBINED)).toEqual({
      abbreviatedHash: 'deadbe00',
      inHead: false,
      branches: [],
      tags: [],
      stashes: ['stash@{0}'],
    });
  });

  it('names a branch off the main line only where it reaches, and a tag on its own commit', () => {
    const tooltip = vertexTooltipOf(PAGE, 4, COMBINED);
    expect(tooltip.branches.map((label) => label.name)).toEqual(['main', 'side', 'late']);
    expect(tooltip.tags).toEqual(['v1']);
    expect(vertexTooltipOf(PAGE, 1, COMBINED).tags).toEqual([]);
  });
});

describe('vertexTooltipOf: the options', () => {
  it('keeps a local branch and its remote apart when the labels are separate', () => {
    expect(vertexTooltipOf(PAGE, 3, SEPARATE).branches).toEqual([
      chip(RefKind.LocalHead, 'main', [], true),
      chip(RefKind.RemoteSymbolicHead, 'origin/HEAD'),
      chip(RefKind.RemoteBranch, 'origin/main'),
      chip(RefKind.RemoteBranch, 'origin/late'),
      chip(RefKind.RemoteBranch, 'origin/solo'),
    ]);
  });

  it('leaves remote HEADs out when they are hidden', () => {
    const hidden = { ...COMBINED, showRemoteHeads: false };
    expect(vertexTooltipOf(PAGE, 3, hidden).branches.map((label) => label.name)).toEqual([
      'main',
      'origin/late',
      'origin/solo',
    ]);
  });
});

/** `dev` and `stream/dev` on commit 0 and `up/stream/dev` on commit 1, then `last`. */
const slashed = (last: Ref): GraphPage =>
  pageOf(
    [[1], []],
    [
      [RefKind.LocalHead, 'dev', 0],
      [RefKind.LocalHead, 'stream/dev', 0],
      [RefKind.RemoteBranch, 'up/stream/dev', 1],
      last,
    ],
    0,
  );

describe('vertexTooltipOf: which remote a branch belongs to', () => {
  it('knows a remote from its symbolic HEAD, shown or hidden', () => {
    const page = slashed([RefKind.RemoteSymbolicHead, 'up/stream/HEAD', 1]);
    const hidden = { ...COMBINED, showRemoteHeads: false };
    expect(vertexTooltipOf(page, 1, hidden).branches).toEqual([
      chip(RefKind.LocalHead, 'dev', ['up/stream']),
      chip(RefKind.LocalHead, 'stream/dev'),
    ]);
  });

  it('knows a remote from its symbolic HEAD alone, whatever the other references are called', () => {
    // A tag called `up/stream` and five more characters would be a remote if it were a HEAD.
    const page = slashed([RefKind.Tag, 'up/streamabcde', 1]);
    expect(vertexTooltipOf(page, 1, COMBINED).branches).toEqual([
      chip(RefKind.LocalHead, 'dev'),
      chip(RefKind.LocalHead, 'stream/dev', ['up']),
    ]);
  });
});

describe('the box`s place', () => {
  it('is 400 wide where there is room, and the room less a margin where there is less', () => {
    expect(tooltipMaxWidth(100, 5, 800)).toBe(400);
    expect(tooltipMaxWidth(100, 5, 521)).toBe(400);
    expect(tooltipMaxWidth(100, 5, 300)).toBe(179);
  });

  it('is not negative in a view the vertex is almost at the edge of', () => {
    expect(tooltipMaxWidth(100, 5, 100)).toBe(0);
  });
});

describe('the box`s place beside a vertex', () => {
  const view = { width: 800, height: 500 };
  const box = { width: 200, height: 100 };
  const placeAt = (y: number, height = 100): ReturnType<typeof tooltipPlace> =>
    tooltipPlace(100, y, 5, { width: 200, height }, view);

  it('centres on the vertex when the box fits', () => {
    expect(placeAt(60)).toEqual({ left: 113, top: 10, lineTop: 50, maxHeight: 484 });
  });

  it('is pushed down from the top edge, down to the margin', () => {
    expect(placeAt(20)).toEqual({ left: 113, top: 8, lineTop: 12, maxHeight: 484 });
    expect([placeAt(58).top, placeAt(59).top]).toEqual([8, 9]);
  });

  it('is pushed up from the bottom edge, up to the margin', () => {
    expect(placeAt(480)).toEqual({ left: 113, top: 392, lineTop: 88, maxHeight: 484 });
    expect([placeAt(442).top, placeAt(441).top]).toEqual([392, 391]);
  });

  it('is cut at the view`s height less two margins when it is taller', () => {
    expect(placeAt(300, 700)).toEqual({ left: 113, top: 8, lineTop: 292, maxHeight: 484 });
    expect([placeAt(250, 484).top, placeAt(250, 483).top]).toEqual([8, 8.5]);
  });

  it('has no height in a view shorter than two margins', () => {
    const short = { width: 800, height: 10 };
    expect(tooltipPlace(100, 5, 5, box, short)).toEqual({
      left: 113,
      top: 8,
      lineTop: -3,
      maxHeight: 0,
    });
  });
});
