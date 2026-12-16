import { describe, expect, it } from 'vitest';

import {
  copiedTextOf,
  entryText,
  HASH_BYTE_LENGTH,
  menuGroupsOf,
  menuTargetAt,
  referenceOf,
  RefKind,
  UNKNOWN_INDEX,
} from './index';
import type { MenuAction, MenuGroups, MenuItem, MenuPage, MenuTarget, PointedLabel } from './index';

/**
 * A page of four commits written by hand, each object name one byte repeated
 * (`11`, `22`, `33`, `44`): row 0 is HEAD's commit with `main` and `origin/HEAD`
 * on it, row 1 an ordinary commit with a branch, its remote branch and a tag, row 2
 * a stash's own commit that a tag also names, and row 3 a commit with nothing on it.
 */
const SUBJECTS = ['tip of main', 'an ordinary commit', 'On main: wip', 'the root'];
const HASHES = ['11', '22', '33', '44'].map((pair) => pair.repeat(HASH_BYTE_LENGTH));

const REFS: readonly (readonly [RefKind, string, number])[] = [
  [RefKind.LocalHead, 'main', 0],
  [RefKind.RemoteSymbolicHead, 'origin/HEAD', 0],
  [RefKind.LocalHead, 'feature', 1],
  [RefKind.RemoteBranch, 'origin/feature', 1],
  [RefKind.Tag, 'v1', 1],
  [RefKind.Tag, 'on-the-stash', 2],
  [RefKind.Stash, 'stash@{0}', 2],
];

function pageOf(hasChanges: boolean): MenuPage {
  const offsets = [0];
  for (const subject of SUBJECTS) {
    offsets.push((offsets.at(-1) ?? 0) + subject.length);
  }
  const hashes = new Uint8Array(SUBJECTS.length * HASH_BYTE_LENGTH);
  for (const [row, hash] of HASHES.entries()) {
    hashes.fill(Number.parseInt(hash.slice(0, 2), 16), row * HASH_BYTE_LENGTH);
  }
  const nameOffsets = [0];
  for (const [, name] of REFS) {
    nameOffsets.push((nameOffsets.at(-1) ?? 0) + name.length);
  }
  return {
    commits: {
      count: SUBJECTS.length,
      hashes,
      parentOffsets: new Uint32Array(SUBJECTS.length + 1),
      parentIndices: new Uint32Array(0),
      authorId: new Uint32Array(SUBJECTS.length),
      committerId: new Uint32Array(SUBJECTS.length),
      authorTime: new Float64Array(SUBJECTS.length),
      commitTime: new Float64Array(SUBJECTS.length),
      authorTzMinutes: new Int16Array(SUBJECTS.length),
      commitTzMinutes: new Int16Array(SUBJECTS.length),
      subjectOffsets: Uint32Array.from(offsets),
      subjects: SUBJECTS.join(''),
      people: { names: ['Ada'], emails: ['ada@example.invalid'] },
    },
    refs: {
      count: REFS.length,
      kind: Uint8Array.from(REFS, ([kind]) => kind),
      commitIndex: Uint32Array.from(REFS, ([, , commit]) => commit),
      nameOffsets: Uint32Array.from(nameOffsets),
      names: REFS.map(([, name]) => name).join(''),
      flags: new Uint8Array(REFS.length),
    },
    workingTree: {
      hasChanges,
      changedFileCount: hasChanges ? 1 : 0,
      untrackedFileCount: 0,
      headCommitIndex: 0,
      headRefName: 'main',
      isDetached: false,
    },
  };
}

const CLEAN = pageOf(false);
const DIRTY = pageOf(true);

const label = (kind: RefKind, name: string, remote: string | null = null): PointedLabel => ({
  kind,
  name,
  remote,
});
const commit = (row: number): MenuTarget => ({
  kind: 'commit',
  hash: HASHES[row] ?? '',
  subject: SUBJECTS[row] ?? '',
});
const STASH_ROW: MenuTarget = { kind: 'stash', name: 'stash@{0}', hash: HASHES[2] ?? '' };
const unchecked = (): boolean => false;

type Case = readonly [string, MenuPage, number, PointedLabel | null, MenuTarget | null];

const ROW_CASES: readonly Case[] = [
  ['an ordinary commit', CLEAN, 1, null, commit(1)],
  ["HEAD's commit, whatever labels sit on it", CLEAN, 0, null, commit(0)],
  ['the last commit of the page', CLEAN, 3, null, commit(3)],
  ['a stash row, which is a stash and not a commit', CLEAN, 2, null, STASH_ROW],
  ['the uncommitted row', DIRTY, 0, null, { kind: 'uncommitted' }],
  ['the first commit, one row down under an uncommitted row', DIRTY, 1, null, commit(0)],
  ['a stash row under an uncommitted row', DIRTY, 3, null, STASH_ROW],
  ['the last commit under an uncommitted row', DIRTY, 4, null, commit(3)],
  ['a row before the first', CLEAN, -1, null, null],
  ['a row after the last', CLEAN, 4, null, null],
  ['a row before the first, under an uncommitted row', DIRTY, -1, null, null],
  ['a row after the last, under an uncommitted row', DIRTY, 5, null, null],
];

const LABEL_CASES: readonly Case[] = [
  [
    'a local branch',
    CLEAN,
    1,
    label(RefKind.LocalHead, 'feature'),
    { kind: 'branch', name: 'feature' },
  ],
  ["HEAD's branch", CLEAN, 0, label(RefKind.LocalHead, 'main'), { kind: 'branch', name: 'main' }],
  [
    'a remote branch',
    CLEAN,
    1,
    label(RefKind.RemoteBranch, 'origin/feature'),
    { kind: 'remote-branch', name: 'origin/feature' },
  ],
  [
    "a remote's HEAD",
    CLEAN,
    0,
    label(RefKind.RemoteSymbolicHead, 'origin/HEAD'),
    { kind: 'remote-branch', name: 'origin/HEAD' },
  ],
  [
    "a combined label's remote section",
    CLEAN,
    1,
    label(RefKind.LocalHead, 'feature', 'origin'),
    { kind: 'remote-branch', name: 'origin/feature' },
  ],
  [
    "a combined label's remote section whose remote holds a slash",
    CLEAN,
    1,
    label(RefKind.LocalHead, 'feature', 'up/stream'),
    { kind: 'remote-branch', name: 'up/stream/feature' },
  ],
  ['a tag', CLEAN, 1, label(RefKind.Tag, 'v1'), { kind: 'tag', name: 'v1', annotated: false }],
  [
    'a tag on a stash row, which stays a tag',
    CLEAN,
    2,
    label(RefKind.Tag, 'on-the-stash'),
    { kind: 'tag', name: 'on-the-stash', annotated: false },
  ],
  [
    "a stash's label, by the label's name and the row's commit",
    DIRTY,
    3,
    label(RefKind.Stash, 'stash@{7}'),
    { kind: 'stash', name: 'stash@{7}', hash: HASHES[2] ?? '' },
  ],
  [
    'a label on the uncommitted row',
    DIRTY,
    0,
    label(RefKind.LocalHead, 'main'),
    { kind: 'uncommitted' },
  ],
  ['a label on a row the page does not have', CLEAN, 9, label(RefKind.LocalHead, 'main'), null],
];

describe('menuTargetAt', () => {
  it.each([...ROW_CASES, ...LABEL_CASES])('names %s', (_what, page, row, pointed, expected) => {
    expect(menuTargetAt(page, row, pointed)).toEqual(expected);
  });

  it('names a row a commit when no stash stands on its commit', () => {
    const noStash = { ...CLEAN.refs, commitIndex: Uint32Array.from(REFS, () => UNKNOWN_INDEX) };
    expect(menuTargetAt({ ...CLEAN, refs: noStash }, 2, null)).toEqual(commit(2));
  });
});

const BRANCH: MenuTarget = { kind: 'branch', name: 'feature' };
const REMOTE: MenuTarget = { kind: 'remote-branch', name: 'origin/feature' };
const TAG: MenuTarget = { kind: 'tag', name: 'v1', annotated: false };
const COMMIT: MenuTarget = { kind: 'commit', hash: 'ab'.repeat(20), subject: 'Fix it' };
const STASH: MenuTarget = { kind: 'stash', name: 'stash@{0}', hash: 'cd'.repeat(20) };
const UNCOMMITTED: MenuTarget = { kind: 'uncommitted' };

const entry = (action: MenuAction, text: string): MenuItem => ({
  action,
  label: text,
  opensDialog: false,
});
const COPY_BRANCH = entry('copy-branch-name', 'Copy Branch Name to Clipboard');
const SELECT = entry('select-branch', 'Select in Branches Dropdown');
const UNSELECT = entry('select-branch', 'Unselect in Branches Dropdown');
const ARCHIVE: MenuItem = {
  action: 'create-archive',
  label: 'Create Archive...',
  opensDialog: true,
};

describe('menuGroupsOf', () => {
  it.each<readonly [MenuTarget, MenuGroups]>([
    [
      COMMIT,
      [
        [
          entry('copy-commit-hash', 'Copy Commit Hash to Clipboard'),
          entry('copy-commit-subject', 'Copy Commit Subject to Clipboard'),
        ],
      ],
    ],
    [BRANCH, [[SELECT], [ARCHIVE], [COPY_BRANCH]]],
    [REMOTE, [[SELECT], [ARCHIVE], [COPY_BRANCH]]],
    [TAG, [[ARCHIVE], [entry('copy-tag-name', 'Copy Tag Name to Clipboard')]]],
    [
      STASH,
      [
        [
          entry('copy-stash-name', 'Copy Stash Name to Clipboard'),
          entry('copy-stash-hash', 'Copy Stash Hash to Clipboard'),
        ],
      ],
    ],
    [UNCOMMITTED, []],
  ])('lists the entries of %j in order, in groups', (target, groups) => {
    expect(menuGroupsOf(target, unchecked)).toEqual(groups);
  });

  it('says Unselect when the dropdown has the branch checked, asking by its full reference name', () => {
    const asked: string[] = [];
    const only =
      (checked: string): ((reference: string) => boolean) =>
      (reference) => {
        asked.push(reference);
        return reference === checked;
      };
    expect(menuGroupsOf(BRANCH, only('refs/heads/feature'))[0]).toEqual([UNSELECT]);
    expect(menuGroupsOf(REMOTE, only('refs/remotes/origin/feature'))[0]).toEqual([UNSELECT]);
    expect(menuGroupsOf(BRANCH, only('refs/remotes/origin/feature'))[0]).toEqual([SELECT]);
    expect(menuGroupsOf(REMOTE, only('refs/heads/origin/feature'))[0]).toEqual([SELECT]);
    expect(asked).toEqual([
      'refs/heads/feature',
      'refs/remotes/origin/feature',
      'refs/heads/feature',
      'refs/remotes/origin/feature',
    ]);
  });
});

describe('entryText', () => {
  it('ends the text of an entry that opens a dialog in an ellipsis, and no other', () => {
    expect(entryText('Create Tag', true)).toBe('Create Tag...');
    expect(entryText('Create Tag', false)).toBe('Create Tag');
    expect(entryText('', true)).toBe('...');
  });
});

describe('referenceOf', () => {
  it('names a branch as the Branches dropdown lists it, and nothing else', () => {
    expect(referenceOf(BRANCH)).toBe('refs/heads/feature');
    expect(referenceOf(REMOTE)).toBe('refs/remotes/origin/feature');
    for (const target of [COMMIT, TAG, STASH, UNCOMMITTED]) {
      expect(referenceOf(target), target.kind).toBeNull();
    }
  });
});

const ACTIONS: readonly MenuAction[] = [
  'copy-commit-hash',
  'copy-commit-subject',
  'select-branch',
  'copy-branch-name',
  'create-archive',
  'view-tag-details',
  'copy-tag-name',
  'copy-stash-name',
  'copy-stash-hash',
];

describe('copiedTextOf', () => {
  it.each<readonly [MenuTarget, Partial<Record<MenuAction, string>>]>([
    [COMMIT, { 'copy-commit-hash': 'ab'.repeat(20), 'copy-commit-subject': 'Fix it' }],
    [BRANCH, { 'copy-branch-name': 'feature' }],
    [REMOTE, { 'copy-branch-name': 'origin/feature' }],
    [TAG, { 'copy-tag-name': 'v1' }],
    [STASH, { 'copy-stash-name': 'stash@{0}', 'copy-stash-hash': 'cd'.repeat(20) }],
    [UNCOMMITTED, {}],
  ])(
    'puts on the clipboard, for %j, the text of its own copies and of no other',
    (target, texts) => {
      for (const action of ACTIONS) {
        expect(copiedTextOf(target, action), `${target.kind} ${action}`).toBe(
          texts[action] ?? null,
        );
      }
    },
  );
});
