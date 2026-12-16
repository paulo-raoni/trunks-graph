import { describe, expect, it } from 'vitest';

import { DEFAULT_GRAPH_OPTIONS, keptGraphOptions } from './index';

describe('keptGraphOptions, with hidden menu entries', () => {
  it('has nothing hidden by default', () => {
    expect(DEFAULT_GRAPH_OPTIONS.hiddenMenuActions).toEqual([]);
  });

  it('reads an absent field as nothing hidden and keeps the rest of the record', () => {
    expect(keptGraphOptions({ dateType: 'commit' })).toMatchObject({
      dateType: 'commit',
      hiddenMenuActions: [],
    });
  });

  it('keeps the entries it holds', () => {
    expect(keptGraphOptions({ hiddenMenuActions: ['tag:create-archive'] })).toMatchObject({
      hiddenMenuActions: ['tag:create-archive'],
    });
  });

  it('drops a key it does not know and keeps the rest of the list', () => {
    expect(
      keptGraphOptions({ hiddenMenuActions: ['branch:delete-branch', 'branch:create-archive'] }),
    ).toMatchObject({ hiddenMenuActions: ['branch:create-archive'] });
  });

  it('folds duplicates and puts the keys in their canonical order', () => {
    expect(
      keptGraphOptions({
        hiddenMenuActions: [
          'stash:copy-stash-name',
          'commit:copy-commit-hash',
          'stash:copy-stash-name',
        ],
      }),
    ).toMatchObject({ hiddenMenuActions: ['commit:copy-commit-hash', 'stash:copy-stash-name'] });
  });

  it.each([['tag:create-archive'], [{ 0: 'tag:create-archive' }], [null], [3]])(
    'refuses the whole record when the field is %j, which is not a list',
    (value) => {
      expect(keptGraphOptions({ dateType: 'commit', hiddenMenuActions: value })).toBeNull();
    },
  );

  it('refuses the whole record when the list holds a value that is not a string', () => {
    expect(keptGraphOptions({ hiddenMenuActions: ['tag:create-archive', 4] })).toBeNull();
  });
});
