import { describe, expect, it } from 'vitest';

import { RefKind, combineLabels, trackingRemote } from './index';
import type { BranchLabel, CombinedLabel } from './index';

const label = (kind: RefKind, name: string, checkedOut = false): BranchLabel => ({
  kind,
  name,
  checkedOut,
});
const local = (name: string, checkedOut = false): BranchLabel =>
  label(RefKind.LocalHead, name, checkedOut);
const remote = (name: string): BranchLabel => label(RefKind.RemoteBranch, name);
const tag = (name: string): BranchLabel => label(RefKind.Tag, name);
const stash = (name: string): BranchLabel => label(RefKind.Stash, name);
const solo = (given: BranchLabel): CombinedLabel => ({ ...given, remotes: [] });

describe('trackingRemote', () => {
  it.each([
    ['side', 'origin/side', 'origin'],
    ['side', 'a/b/side', 'a/b'],
    ['b/side', 'a/b/side', 'a'],
    ['side', 'x/side', 'x'],
  ])('answers the remote of %s in %s', (name, remoteName, answer) => {
    expect(trackingRemote(name, remoteName)).toBe(answer);
  });

  it.each([
    ['a remote name that only ends with the local name', 'side', 'origin/xside'],
    ['the same name', 'side', 'side'],
    ['an empty remote', 'side', '/side'],
    ['another name', 'side', 'origin/main'],
    ['a longer local name', 'a/side', 'side'],
  ])('answers null for %s', (_why, name, remoteName) => {
    expect(trackingRemote(name, remoteName)).toBeNull();
  });
});

describe('combineLabels', () => {
  it('joins a remote to the local of its name', () => {
    expect(combineLabels([local('side'), remote('origin/side')], ['origin'])).toEqual([
      { kind: RefKind.LocalHead, name: 'side', checkedOut: false, remotes: ['origin'] },
    ]);
  });

  it('answers nothing for no labels', () => {
    expect(combineLabels([], ['origin'])).toEqual([]);
  });

  it('leaves a local alone when its remote is not on the row', () => {
    expect(combineLabels([local('side')], ['origin'])).toEqual([solo(local('side'))]);
  });

  it('leaves a remote with no local as its own label', () => {
    expect(combineLabels([local('main'), remote('origin/side')], ['origin'])).toEqual([
      solo(local('main')),
      solo(remote('origin/side')),
    ]);
  });

  it('adds two remotes of one local, in the order given', () => {
    const labels = [local('side'), remote('upstream/side'), remote('origin/side')];
    expect(combineLabels(labels, ['origin', 'upstream'])).toEqual([
      { ...local('side'), remotes: ['upstream', 'origin'] },
    ]);
  });

  it('does not join a remote whose name only ends with the local name', () => {
    expect(combineLabels([local('side'), remote('origin/xside')], ['origin'])).toEqual([
      solo(local('side')),
      solo(remote('origin/xside')),
    ]);
    expect(combineLabels([local('side'), remote('origin/xside')], [])).toEqual([
      solo(local('side')),
      solo(remote('origin/xside')),
    ]);
  });
});

describe('combineLabels, with names that look alike', () => {
  it('does not join a local named like the remote name whole', () => {
    expect(combineLabels([local('origin/side'), remote('origin/side')], ['origin'])).toEqual([
      solo(local('origin/side')),
      solo(remote('origin/side')),
    ]);
  });

  it('does not join a local named like a remote name whole when no remote is known', () => {
    expect(combineLabels([local('side'), remote('side')], [])).toEqual([
      solo(local('side')),
      solo(remote('side')),
    ]);
  });

  it('joins a name with a slash on the local side', () => {
    expect(combineLabels([local('fix/a'), remote('origin/fix/a')], ['origin'])).toEqual([
      { ...local('fix/a'), remotes: ['origin'] },
    ]);
  });
});

describe('combineLabels, with a name that holds a slash', () => {
  it('lets a known remote decide: a/b is known, so a/b/c joins c and not b/c', () => {
    const labels = [local('b/c'), local('c'), remote('a/b/c')];
    expect(combineLabels(labels, ['a/b'])).toEqual([
      solo(local('b/c')),
      { ...local('c'), remotes: ['a/b'] },
    ]);
  });

  it('lets a known remote decide when it is a, so a/b/c joins b/c', () => {
    const labels = [local('c'), local('b/c'), remote('a/b/c')];
    expect(combineLabels(labels, ['a'])).toEqual([
      solo(local('c')),
      { ...local('b/c'), remotes: ['a'] },
    ]);
  });

  it('leaves a remote its own label when the rest after a known remote has no local', () => {
    const labels = [local('b/c'), remote('a/b/c')];
    expect(combineLabels(labels, ['a/b'])).toEqual([solo(local('b/c')), solo(remote('a/b/c'))]);
  });

  it('does not take a known remote for a prefix without its slash', () => {
    const labels = [local('c'), remote('ab/c')];
    expect(combineLabels(labels, ['a'])).toEqual([{ ...local('c'), remotes: ['ab'] }]);
  });

  it('takes the longest of two known remotes that both prefix the name', () => {
    const labels = [local('c'), local('b/c'), remote('a/b/c')];
    const expected = [{ ...local('c'), remotes: ['a/b'] }, solo(local('b/c'))];
    expect(combineLabels(labels, ['a', 'a/b'])).toEqual(expected);
    expect(combineLabels(labels, ['a/b', 'a'])).toEqual(expected);
  });
});

describe('combineLabels, with several candidates', () => {
  it('takes the longest local when no remote is known and two could match', () => {
    const shortFirst = [local('c'), local('b/c'), remote('a/b/c')];
    expect(combineLabels(shortFirst, [])).toEqual([
      solo(local('c')),
      { ...local('b/c'), remotes: ['a'] },
    ]);
    const longFirst = [local('b/c'), local('c'), remote('a/b/c')];
    expect(combineLabels(longFirst, [])).toEqual([
      { ...local('b/c'), remotes: ['a'] },
      solo(local('c')),
    ]);
  });

  it('joins each remote to at most one local', () => {
    const labels = [local('c'), local('b/c'), remote('a/b/c'), remote('x/c')];
    expect(combineLabels(labels, [])).toEqual([
      { ...local('c'), remotes: ['x'] },
      { ...local('b/c'), remotes: ['a'] },
    ]);
  });
});

describe('combineLabels, with what is left', () => {
  it('keeps a checked-out local checked out', () => {
    expect(combineLabels([local('main', true), remote('origin/main')], ['origin'])).toEqual([
      { ...local('main', true), remotes: ['origin'] },
    ]);
  });

  it('never combines a tag or a stash, and joins nothing to a tag of the same name', () => {
    const labels = [
      stash('stash@{0}'),
      local('v1'),
      tag('v1'),
      tag('origin/v1'),
      remote('origin/v1'),
    ];
    expect(combineLabels(labels, ['origin'])).toEqual([
      solo(stash('stash@{0}')),
      { ...local('v1'), remotes: ['origin'] },
      solo(tag('v1')),
      solo(tag('origin/v1')),
    ]);
  });
});

describe('combineLabels, with tags and stashes', () => {
  it('joins a remote to a local and not to a tag or a stash of the same name', () => {
    const labels = [stash('side'), local('side'), tag('side'), remote('origin/side')];
    const expected = [
      solo(stash('side')),
      { ...local('side'), remotes: ['origin'] },
      solo(tag('side')),
    ];
    expect(combineLabels(labels, ['origin'])).toEqual(expected);
    expect(combineLabels(labels, [])).toEqual(expected);
  });

  it('leaves a remote its own label when only a tag or a stash has its name', () => {
    const labels = [stash('side'), tag('side'), remote('origin/side')];
    const expected = [...labels.map(solo)];
    expect(combineLabels(labels, ['origin'])).toEqual(expected);
    expect(combineLabels(labels, [])).toEqual(expected);
  });

  it('keeps the order of what is left', () => {
    const labels = [stash('s'), local('a'), local('b'), remote('o/a'), remote('o/z'), tag('t')];
    expect(combineLabels(labels, ['o']).map((label) => label.name)).toEqual([
      's',
      'a',
      'b',
      'o/z',
      't',
    ]);
  });

  it('does not change the labels it was given', () => {
    const labels = [local('side'), remote('origin/side')];
    combineLabels(labels, ['origin']);
    expect(labels).toEqual([local('side'), remote('origin/side')]);
  });
});
