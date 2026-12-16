import { describe, expect, it } from 'vitest';

import {
  hiddenMenuActionsOf,
  MENU_ACTION_KEYS,
  menuActionText,
  menuGroupsOf,
  visibleGroupsOf,
  withMenuAction,
} from './index';
import type { MenuActionKey, MenuTarget } from './index';

const HASH = '0123456789abcdef0123456789abcdef01234567';
const NOT_CHECKED = (): boolean => false;
const CHECKED = (): boolean => true;
const COMMIT: MenuTarget = { kind: 'commit', hash: HASH, subject: 'Fix it' };
const BRANCH: MenuTarget = { kind: 'branch', name: 'topic' };
const REMOTE: MenuTarget = { kind: 'remote-branch', name: 'origin/main' };
const TAG: MenuTarget = { kind: 'tag', name: 'v1', annotated: true };
const LIGHT: MenuTarget = { kind: 'tag', name: 'light', annotated: false };
const STASH: MenuTarget = { kind: 'stash', name: 'stash@{0}', hash: HASH };

/** The actions of every line of `target`'s menu, group by group. */
function actionsOf(
  target: MenuTarget,
  hidden: readonly MenuActionKey[],
  isChecked = NOT_CHECKED,
): string[][] {
  return visibleGroupsOf(target, menuGroupsOf(target, isChecked), hidden).map((group) =>
    group.map(({ action }) => action),
  );
}

describe('MENU_ACTION_KEYS', () => {
  it('are exactly the entries the menus list, each menu in its own order', () => {
    const keys: string[] = [];
    const targets = [COMMIT, BRANCH, REMOTE, TAG, STASH];
    for (const target of targets) {
      for (const isChecked of [NOT_CHECKED, CHECKED]) {
        for (const group of menuGroupsOf(target, isChecked)) {
          for (const { action } of group) keys.push(`${target.kind}:${action}`);
        }
      }
    }
    expect([...new Set(keys)]).toEqual([...MENU_ACTION_KEYS]);
  });

  it('are thirteen, each once, and frozen', () => {
    expect(MENU_ACTION_KEYS).toHaveLength(13);
    expect(new Set(MENU_ACTION_KEYS).size).toBe(13);
    expect(Object.isFrozen(MENU_ACTION_KEYS)).toBe(true);
  });
});

describe('menuActionText', () => {
  it('is the text of the entry without the ellipsis of one that opens a dialog', () => {
    expect(menuActionText('create-archive')).toBe('Create Archive');
    expect(menuActionText('view-tag-details')).toBe('View Details');
    expect(menuActionText('copy-stash-hash')).toBe('Copy Stash Hash to Clipboard');
  });
});

describe('hiddenMenuActionsOf', () => {
  it('answers the keys it holds in the order of MENU_ACTION_KEYS, each once', () => {
    expect(
      hiddenMenuActionsOf([
        'stash:copy-stash-hash',
        'branch:create-archive',
        'stash:copy-stash-hash',
      ]),
    ).toEqual(['branch:create-archive', 'stash:copy-stash-hash']);
  });

  it('answers a new empty list for an empty list', () => {
    const given: string[] = [];
    const answer = hiddenMenuActionsOf(given);
    expect(answer).toEqual([]);
    expect(answer).not.toBe(given);
  });

  it('drops a string that is no key and keeps the rest', () => {
    expect(
      hiddenMenuActionsOf(['branch:delete-branch', 'tag:copy-tag-name', 'commit:create-archive']),
    ).toEqual(['tag:copy-tag-name']);
  });

  it.each([['a string'], [null], [undefined], [{ 0: 'tag:copy-tag-name' }], [7]])(
    'answers null for %j, which is not a list',
    (value) => {
      expect(hiddenMenuActionsOf(value)).toBeNull();
    },
  );

  it.each([[7], [null], [{}], [['x']]])('answers null for a list holding %j', (entry) => {
    expect(hiddenMenuActionsOf(['tag:copy-tag-name', entry])).toBeNull();
  });
});

describe('withMenuAction', () => {
  it('adds the key of a box unchecked, in the canonical place', () => {
    expect(withMenuAction(['stash:copy-stash-name'], 'commit:copy-commit-hash', false)).toEqual([
      'commit:copy-commit-hash',
      'stash:copy-stash-name',
    ]);
  });

  it('removes the key of a box checked and keeps the others', () => {
    expect(
      withMenuAction(['branch:create-archive', 'tag:copy-tag-name'], 'branch:create-archive', true),
    ).toEqual(['tag:copy-tag-name']);
  });

  it('keeps each key once and changes nothing when the box already is as asked', () => {
    expect(withMenuAction(['tag:copy-tag-name'], 'tag:copy-tag-name', false)).toEqual([
      'tag:copy-tag-name',
    ]);
    expect(withMenuAction([], 'tag:copy-tag-name', true)).toEqual([]);
  });
});

describe('visibleGroupsOf', () => {
  it('lists every entry with nothing hidden', () => {
    expect(actionsOf(BRANCH, [])).toEqual([
      ['select-branch'],
      ['create-archive'],
      ['copy-branch-name'],
    ]);
    expect(actionsOf(TAG, [])).toEqual([['view-tag-details', 'create-archive'], ['copy-tag-name']]);
  });

  it('keeps the items of the groups it passes whole, and the label of each', () => {
    const groups = menuGroupsOf(BRANCH, CHECKED);
    expect(visibleGroupsOf(BRANCH, groups, ['branch:create-archive'])).toEqual([
      [groups[0]?.[0]],
      [groups[2]?.[0]],
    ]);
    expect(groups[0]?.[0]?.label).toBe('Unselect in Branches Dropdown');
  });

  it('leaves out one entry of the menu it names', () => {
    expect(actionsOf(COMMIT, ['commit:copy-commit-hash'])).toEqual([['copy-commit-subject']]);
    expect(actionsOf(STASH, ['stash:copy-stash-hash'])).toEqual([['copy-stash-name']]);
  });

  it('does not leave an entry out of another menu: a key names its menu', () => {
    expect(actionsOf(REMOTE, ['branch:create-archive'])).toEqual([
      ['select-branch'],
      ['create-archive'],
      ['copy-branch-name'],
    ]);
    expect(actionsOf(BRANCH, ['tag:create-archive', 'remote-branch:create-archive'])).toHaveLength(
      3,
    );
  });
});

describe('visibleGroupsOf, with groups left empty', () => {
  it('drops a group left empty, so no divider stands at an end', () => {
    expect(actionsOf(TAG, ['tag:view-tag-details', 'tag:create-archive'])).toEqual([
      ['copy-tag-name'],
    ]);
    expect(actionsOf(LIGHT, ['tag:create-archive'])).toEqual([['copy-tag-name']]);
    expect(actionsOf(BRANCH, ['branch:copy-branch-name', 'branch:select-branch'])).toEqual([
      ['create-archive'],
    ]);
  });

  it('drops the group between two, which leaves them one divider apart', () => {
    expect(actionsOf(BRANCH, ['branch:create-archive'])).toEqual([
      ['select-branch'],
      ['copy-branch-name'],
    ]);
  });

  it('answers nothing when every entry is hidden', () => {
    expect(actionsOf(STASH, ['stash:copy-stash-name', 'stash:copy-stash-hash'])).toEqual([]);
  });

  it('hides select-branch whichever way it reads', () => {
    expect(actionsOf(BRANCH, ['branch:select-branch'], CHECKED)).toEqual([
      ['create-archive'],
      ['copy-branch-name'],
    ]);
  });

  it('answers nothing for the uncommitted row, which has no menu', () => {
    expect(visibleGroupsOf({ kind: 'uncommitted' }, [], MENU_ACTION_KEYS)).toEqual([]);
  });
});
