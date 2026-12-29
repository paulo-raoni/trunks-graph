import { describe, expect, it } from 'vitest';

import {
  authorOf,
  committerOf,
  FailureKind,
  hexHashOf,
  parentsOf,
  readSnapshot,
  SNAPSHOT_SCHEMA_VERSION,
  snapshotOf,
  subjectOf,
  UNKNOWN_INDEX,
} from './index';
import type { Snapshot, SnapshotRead } from './index';

/**
 * Reading a snapshot, over one written by hand so that what each key becomes is
 * said here and not taken from the writer.
 */
const HASHES = [`0a${'0'.repeat(36)}ff`, '1'.repeat(40), '9abcdef012'.repeat(4)] as const;

const SAMPLE: Snapshot = {
  schemaVersion: 1,
  generator: 'trunks-graph 0.0.0',
  repository: { name: 'sample', commitUrl: 'https://example.invalid/c/{hash}' },
  window: { count: 3, truncated: true },
  head: { n: 'main', c: 0 },
  authors: ['Ada', 'Grace'],
  refs: [
    { n: 'main', k: 'branch', c: 0, f: 1 },
    { n: 'origin/HEAD', k: 'remote-head', c: -1 },
    { n: 'v1', k: 'tag', c: 2, f: 2 },
    { n: 'origin/main', k: 'remote', c: 1 },
  ],
  commits: [
    { h: HASHES[0], p: [1, 2], a: 0, t: 100, s: 'merge', x: 0, k: 0, f: 21, e: [0, 0, 0, 0, 1, 1] },
    {
      h: HASHES[1],
      p: [-1],
      a: 1,
      t: 90,
      d: 95,
      z: -180,
      w: 60,
      s: 'two',
      x: 0,
      k: 0,
      e: [0, 0, 0, 1, 1, 1],
    },
    { h: HASHES[2], p: [], a: 0, t: 80, z: 330, s: 'três', x: 1, k: 1, f: 32, e: [1, 1, 1] },
  ],
};

type Holder = Record<string, unknown>;

/** The sample with the key at `path` set to `value`, or removed for `undefined`. */
function changed(path: string, value: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(SAMPLE)) as Holder;
  const keys = path.split(/[.[\]]+/).filter((key) => key !== '');
  const last = keys.pop() ?? '';
  const holder = keys.reduce((at, key) => at[key] as Holder, copy);
  if (value === undefined) {
    Reflect.deleteProperty(holder, last);
  } else {
    holder[last] = value;
  }
  return copy;
}

function read(value: unknown): SnapshotRead {
  const result = readSnapshot(value);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

function messageOf(value: unknown): string {
  const result = readSnapshot(value);
  if (result.ok) {
    return 'read';
  }
  expect(result.kind).toBe(FailureKind.BadRequest);
  return result.message;
}

describe('a snapshot read back as a page', () => {
  it('gives what the page does not hold', () => {
    const { page, ...source } = read(SAMPLE);
    expect(page.commits.count).toBe(3);
    expect(source).toEqual({
      generator: 'trunks-graph 0.0.0',
      name: 'sample',
      commitUrl: 'https://example.invalid/c/{hash}',
    });
  });

  it('gives no commit address when the snapshot has none', () => {
    const without = read(changed('repository.commitUrl', undefined));
    expect(without).not.toHaveProperty('commitUrl');
  });

  it('decodes the commits, the committer being the author and no address known', () => {
    const { page } = read(SAMPLE);
    const { commits } = page;
    expect(commits.count).toBe(3);
    expect([0, 1, 2].map((row) => hexHashOf(commits, row))).toEqual(HASHES);
    expect([0, 1, 2].map((row) => [...parentsOf(commits, row)])).toEqual([
      [1, 2],
      [UNKNOWN_INDEX],
      [],
    ]);
    expect([0, 1, 2].map((row) => subjectOf(commits, row))).toEqual(['merge', 'two', 'três']);
    expect(commits.subjects).toBe('mergetwotrês');
    expect([0, 1, 2].map((row) => authorOf(commits, row))).toEqual([
      { name: 'Ada', email: '' },
      { name: 'Grace', email: '' },
      { name: 'Ada', email: '' },
    ]);
    expect(committerOf(commits, 1)).toEqual({ name: 'Grace', email: '' });
    // Two buffers, as a page that is transferred between processes must have.
    expect(commits.committerId.buffer).not.toBe(commits.authorId.buffer);
    expect([...commits.authorTime]).toEqual([100, 90, 80]);
    expect([...commits.commitTime]).toEqual([100, 95, 80]);
    expect([...commits.authorTzMinutes]).toEqual([0, -180, 330]);
    expect([...commits.commitTzMinutes]).toEqual([0, 60, 330]);
  });
});

describe('the layout, the references and the head read back', () => {
  it('rebuilds the layout, its offsets and its widest lane', () => {
    const { page } = read(SAMPLE);
    expect(page.layout).toEqual({
      rowCount: 3,
      laneIndex: Uint16Array.of(0, 0, 1),
      colourIndex: Uint8Array.of(0, 0, 1),
      flags: Uint8Array.of(21, 0, 32),
      maxLane: 1,
      segmentOffsets: Uint32Array.of(0, 2, 4, 5),
      segmentFromLane: Uint16Array.of(0, 0, 0, 1, 1),
      segmentToLane: Uint16Array.of(0, 1, 0, 1, 1),
      segmentColour: Uint8Array.of(0, 1, 0, 1, 1),
    });
  });

  it('decodes the references, one outside the window included', () => {
    const { page } = read(SAMPLE);
    expect(page.refs).toEqual({
      count: 4,
      kind: Uint8Array.of(0, 3, 2, 1),
      commitIndex: Uint32Array.of(0, UNKNOWN_INDEX, 2, 1),
      nameOffsets: Uint32Array.of(0, 4, 15, 17, 28),
      names: 'mainorigin/HEADv1origin/main',
      flags: Uint8Array.of(1, 0, 2, 0),
    });
  });

  it('gives a clean working tree with the head, and whether older commits exist', () => {
    const { page } = read(SAMPLE);
    expect(page.workingTree).toEqual({
      hasChanges: false,
      changedFileCount: 0,
      untrackedFileCount: 0,
      headCommitIndex: 0,
      headRefName: 'main',
      isDetached: false,
    });
    expect(page.hasMore).toBe(true);
    expect(read(changed('window.truncated', false)).page.hasMore).toBe(false);
  });

  it('is detached exactly when the head names no branch', () => {
    const detached = read(changed('head.n', null)).page.workingTree;
    expect(detached.headRefName).toBeNull();
    expect(detached.isDetached).toBe(true);
  });
});

/** For each path, values that key must not take. The message names the path. */
const WRONG: Readonly<Record<string, readonly unknown[]>> = {
  generator: [undefined, 1],
  repository: [undefined, null, 'sample', []],
  'repository.name': [undefined, null],
  'repository.commitUrl': [
    null,
    ['https://{hash}'],
    ['https://example.invalid', '{hash}'],
    'ftp://example.invalid/{hash}',
    'see https://example.invalid/{hash}',
    'https://example.invalid/commit',
  ],
  window: [undefined],
  'window.count': [2, 4, '3'],
  'window.truncated': [0],
  head: [undefined],
  'head.n': [undefined, 0],
  'head.c': [undefined, 3, -2],
  authors: [undefined, 'Ada'],
  'authors[1]': [7],
  refs: [undefined, {}],
  'refs[0]': [null],
  'refs[2].n': [undefined],
  'refs[0].k': ['stash', 0],
  'refs[0].c': [3, -1],
  'refs[1].c': [-2],
  'refs[0].f': [8, -1, null],
  commits: [undefined, {}],
  'commits[2]': [3],
  'commits[0].h': [
    undefined,
    '1'.repeat(39),
    '1'.repeat(41),
    '1'.repeat(64),
    'A'.repeat(40),
    `g${'1'.repeat(39)}`,
    ['1'.repeat(40)],
  ],
  'commits[0].p': [undefined],
  'commits[0].p[0]': [3, 1.5],
  'commits[0].p[1]': [-2],
  'commits[0].a': [2, -1],
  'commits[0].t': [undefined, 1.5, '100', 2 ** 53],
  'commits[1].d': [1.5],
  'commits[1].z': [32768, -32769],
  'commits[1].w': [32768, -32769],
  'commits[0].s': [undefined, 5],
  'commits[0].x': [undefined, -1, 65536],
  'commits[0].k': [-1, 255],
  // The sample's flags are 21, none and 32. Each of these breaks one rule.
  'commits[0].f': [23, 29, 85, 20, 17],
  'commits[1].f': [64, -1, 2 ** 32, '0', 1, 32, 4],
  'commits[2].f': [0],
  'commits[0].e': [undefined, 'abc', [0, 0], [0, 0, 0, 0]],
  'commits[0].e[0]': [-1],
  'commits[0].e[1]': [65536],
  'commits[0].e[2]': [255, -1],
  'commits[0].e[3]': [65536],
  'commits[0].e[5]': [255],
};

const REFUSED = Object.entries(WRONG).flatMap(([path, values]) =>
  values.map((value) => [path, value] as const),
);

describe('a value that is not a snapshot', () => {
  it.each(REFUSED)('is refused naming the key: %s set to %j', (path, value) => {
    expect(messageOf(changed(path, value))).toBe(`not a snapshot: ${path} is wrong`);
  });

  it.each([null, 3, 'snapshot', true, [], [SAMPLE]])('is refused when it is %j', (value) => {
    expect(messageOf(value)).toBe('not a snapshot: the value is not an object');
  });

  it.each([
    [2, '2'],
    [0, '0'],
    ['1', '"1"'],
    [undefined, 'missing'],
    [null, 'not a number'],
    [{}, 'not a number'],
  ] as const)('says which version it found: %j', (version, found) => {
    expect(messageOf(changed('schemaVersion', version))).toBe(
      `not a snapshot this reads: schemaVersion is ${found}, and version 1 is the one read`,
    );
  });

  it('judges the version before anything else', () => {
    expect(messageOf({ schemaVersion: 2 })).toContain('schemaVersion is 2');
    expect(SNAPSHOT_SCHEMA_VERSION).toBe(1);
  });

  it('does not exhaust the stack on a deeply nested value', () => {
    const deep = JSON.parse(`${'['.repeat(100_000)}${']'.repeat(100_000)}`) as unknown;
    expect(messageOf(changed('schemaVersion', deep))).toContain('not a number');
    expect(messageOf(changed('commits[0].s', deep))).toContain('commits[0].s');
  });
});

/** Values at the edge of what each key allows. */
const ALLOWED: readonly (readonly [string, unknown])[] = [
  ['repository.commitUrl', 'http://example.invalid/{hash}'],
  ['refs[0].f', 7],
  ['refs[0].f', 0],
  ['commits[0].t', -(2 ** 53 - 1)],
  ['commits[1].d', 2 ** 53 - 1],
  ['commits[1].z', -32768],
  ['commits[1].z', 32767],
  ['commits[1].w', -32768],
  ['commits[1].w', 32767],
  ['commits[0].x', 65535],
  ['commits[0].k', 254],
  ['commits[0].e[0]', 65535],
  ['commits[0].e[1]', 65535],
  ['commits[0].e[2]', 254],
  ['commits[1].e', []],
  ['commits[1].f', 0],
  ['commits[1].f', 16],
  ['commits[0].f', 5],
];

describe('a snapshot at the edge of what is allowed', () => {
  it.each(ALLOWED)('is read with %s set to %j', (path, value) => {
    expect(messageOf(changed(path, value))).toBe('read');
  });

  it('ignores keys it does not list', () => {
    const extended = changed('commits[0].later', { any: 1 }) as Holder;
    extended['later'] = true;
    expect(read(extended)).toEqual(read(SAMPLE));
  });

  it('reads an absent key as the value its absence stands for', () => {
    const spelled = JSON.parse(JSON.stringify(SAMPLE)) as { commits: Holder[] };
    Object.assign(spelled.commits[0] ?? {}, { d: 100, z: 0, w: 0 });
    expect(read(spelled)).toEqual(read(SAMPLE));
  });

  it('takes the widest lane from a vertex or from either end of a line', () => {
    for (const path of ['commits[2].x', 'commits[1].e[3]', 'commits[1].e[4]']) {
      expect(read(changed(path, 9)).page.layout.maxLane).toBe(9);
    }
  });

  it('is written again as the same bytes', () => {
    const { page, ...source } = read(SAMPLE);
    expect(JSON.stringify(snapshotOf(page, source))).toBe(JSON.stringify(SAMPLE));
  });
});
