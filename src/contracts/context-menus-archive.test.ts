import { describe, expect, it } from 'vitest';

import { archiveReferenceOf, menuGroupsOf } from './index';
import type { MenuItem, MenuTarget } from './index';

/**
 * The archive entry of the menus (E05-M01-S04): which reference a target is archived
 * by, and where *Create Archive...* sits in the four menus that have it. A tag and a
 * branch of one name, and a remote branch whose name begins with a local branch's, are
 * the targets, so that a swapped prefix or a swapped kind is told apart.
 */
const BRANCH: MenuTarget = { kind: 'branch', name: 'topic' };
const TAG: MenuTarget = { kind: 'tag', name: 'topic', annotated: false };
const REMOTE: MenuTarget = { kind: 'remote-branch', name: 'topic/main' };
const ANNOTATED: MenuTarget = { kind: 'tag', name: 'v1', annotated: true };

describe('archiveReferenceOf', () => {
  it.each<readonly [string, MenuTarget, string]>([
    ['a local branch', BRANCH, 'refs/heads/topic'],
    [
      'a remote branch whose name begins with a local branch name',
      REMOTE,
      'refs/remotes/topic/main',
    ],
    ['a lightweight tag named like a branch', TAG, 'refs/tags/topic'],
    ['an annotated tag', ANNOTATED, 'refs/tags/v1'],
  ])('names %s by its full reference', (_what, target, reference) => {
    expect(archiveReferenceOf(target)).toBe(reference);
  });

  it.each<MenuTarget>([
    { kind: 'commit', hash: 'ab'.repeat(20), subject: 'Fix it' },
    { kind: 'stash', name: 'stash@{0}', hash: 'cd'.repeat(20) },
    { kind: 'uncommitted' },
  ])('names nothing for a $kind', (target) => {
    expect(archiveReferenceOf(target)).toBeNull();
  });
});

const entry = (action: MenuItem['action'], label: string, opensDialog: boolean): MenuItem => ({
  action,
  label,
  opensDialog,
});
const ARCHIVE = entry('create-archive', 'Create Archive...', true);
const SELECT = entry('select-branch', 'Select in Branches Dropdown', false);
const UNSELECT = entry('select-branch', 'Unselect in Branches Dropdown', false);
const COPY_BRANCH = entry('copy-branch-name', 'Copy Branch Name to Clipboard', false);
const COPY_TAG = entry('copy-tag-name', 'Copy Tag Name to Clipboard', false);
const DETAILS = entry('view-tag-details', 'View Details...', true);

describe('menuGroupsOf with Create Archive', () => {
  it.each<readonly [string, MenuTarget, readonly (readonly MenuItem[])[]]>([
    ['a local branch', BRANCH, [[SELECT], [ARCHIVE], [COPY_BRANCH]]],
    ['a remote branch', REMOTE, [[SELECT], [ARCHIVE], [COPY_BRANCH]]],
    ['an annotated tag', ANNOTATED, [[DETAILS, ARCHIVE], [COPY_TAG]]],
    ['a lightweight tag', TAG, [[ARCHIVE], [COPY_TAG]]],
  ])('places it in the menu of %s', (_what, target, groups) => {
    expect(menuGroupsOf(target, () => false)).toEqual(groups);
  });

  it('keeps it after Unselect in the menu of a checked branch', () => {
    expect(menuGroupsOf(BRANCH, () => true)).toEqual([[UNSELECT], [ARCHIVE], [COPY_BRANCH]]);
  });

  it.each<MenuTarget>([
    { kind: 'commit', hash: 'ab'.repeat(20), subject: 'Fix it' },
    { kind: 'stash', name: 'stash@{0}', hash: 'cd'.repeat(20) },
  ])('leaves it out of the menu of a $kind', (target) => {
    const actions = menuGroupsOf(target, () => false)
      .flat()
      .map((item) => item.action);
    expect(actions).not.toContain('create-archive');
  });
});
