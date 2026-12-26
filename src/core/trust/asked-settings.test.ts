import { describe, expect, it } from 'vitest';

import {
  askedSettings,
  isConditionalInclude,
  isExpandedByGit,
  isInclude,
  readsWorktreeSettings,
} from './asked-settings';
import type { ListedSetting } from './asked-settings';

/** A name between a section and a key that holds everything such a name may. */
const NAME = 'a.b c\rd';

/** Whether a setting of `key` and `value` is asked about. */
const asks = (key: string, value: string | null = 'program', ownWorktree = false): boolean =>
  askedSettings([{ key, value }], ownWorktree).length === 1;

/** Every line of the closed list, spelled out. */
const ASKED = [
  `hook.${NAME}.command`,
  `filter.${NAME}.clean`,
  `filter.${NAME}.smudge`,
  `filter.${NAME}.process`,
  `lfs.extension.${NAME}.clean`,
  `lfs.extension.${NAME}.smudge`,
  `lfs.customtransfer.${NAME}.path`,
  `lfs.customtransfer.${NAME}.args`,
  'lfs.standalonetransferagent',
  `lfs.https://host/${NAME}.standalonetransferagent`,
  'diff.tool',
  'diff.guitool',
  'merge.tool',
  'merge.guitool',
  `difftool.${NAME}.cmd`,
  `difftool.${NAME}.path`,
  `mergetool.${NAME}.cmd`,
  `mergetool.${NAME}.path`,
  `tar.${NAME}.command`,
  'gpg.program',
  `gpg.${NAME}.program`,
  `includeif.hasconfig:remote.*.url:${NAME}.path`,
  'core.worktree',
  'core.excludesfile',
  'core.attributesfile',
  'mailmap.file',
  'diff.orderfile',
  'lfs.storage',
];

/** Keys close to the list's that are not on it. */
const QUIET = [
  'filter.lfs.required',
  'filter.clean',
  'lfs.extension.clean',
  'lfs.url',
  'lfs.customtransfer',
  'diff.external',
  'diff.x.textconv',
  'merge.x.driver',
  'difftool.cmd',
  'difftool.prompt',
  'tar.command',
  'gpg.format',
  'includeif.gitdir:/x/.path',
  'include.path',
  'core.hookspath',
  'hook.x.event',
  'hook.command',
  'core.fsmonitor',
  'remote.origin.url',
  'branch.main.merge',
  'user.name',
  'extensions.worktreeconfig',
  'sometool.clean',
];

describe('the settings that are asked about', () => {
  it.each(ASKED)('asks about %j', (key) => {
    expect(asks(key)).toBe(true);
    expect(asks(key, null)).toBe(true);
  });

  it.each(ASKED)('is quiet about %j with one more character before it', (key) => {
    expect(asks(`x${key}`)).toBe(false);
  });

  it.each(ASKED.filter((key) => !key.startsWith('lfs.customtransfer.')))(
    'is quiet about %j with one more character after it',
    (key) => {
      expect(asks(`${key}x`)).toBe(false);
    },
  );

  it.each(QUIET)('is quiet about %j', (key) => {
    expect(asks(key)).toBe(false);
  });

  it('answers the asked entries alone, in the order listed', () => {
    const listed: ListedSetting[] = [
      { key: 'merge.tool', value: 'one' },
      { key: 'user.name', value: 'someone' },
      { key: 'diff.tool', value: 'two' },
      { key: 'diff.tool', value: 'three' },
    ];
    expect(askedSettings(listed, false)).toEqual([listed[0], listed[2], listed[3]]);
  });
});

describe('a rewrite of an address', () => {
  const keys = [`url.${NAME}.insteadof`, `url.${NAME}.pushinsteadof`];

  it.each(keys)('asks about %j when its value is a prefix of the word git-lfs is given', (key) => {
    for (const value of ['i', 'inval', 'invalid']) {
      expect(asks(key, value), value).toBe(true);
    }
  });

  it.each(keys)('is quiet about %j for any other value', (key) => {
    for (const value of ['', null, 'invalid/', 'invalidx', 'nvalid', 'https://host/']) {
      expect(asks(key, value), String(value)).toBe(false);
    }
  });

  it('reads the key whole', () => {
    expect(asks('xurl.a.insteadof', 'invalid')).toBe(false);
    expect(asks('url.a.insteadofx', 'invalid')).toBe(false);
    expect(asks('url.insteadof', 'invalid')).toBe(false);
  });
});

describe('the lfs filter', () => {
  const written = [
    'git-lfs clean -- %f',
    'git-lfs smudge -- %f',
    'git-lfs smudge --skip -- %f',
    'git-lfs filter-process',
    'git-lfs filter-process --skip',
  ];
  const keys = ['filter.lfs.clean', 'filter.lfs.smudge', 'filter.lfs.process'];

  it.each(written)('is quiet about %j', (value) => {
    for (const key of keys) {
      expect(asks(key, value), key).toBe(false);
    }
  });

  it.each(written)('asks about %j with one more character, before or after', (value) => {
    for (const key of keys) {
      expect(asks(key, `${value};`), key).toBe(true);
      expect(asks(key, ` ${value}`), key).toBe(true);
    }
  });

  it('asks about the same value under a filter of another name, and about no value', () => {
    expect(asks('filter.lfsx.clean', 'git-lfs clean -- %f')).toBe(true);
    expect(asks('filter.a.lfs.clean', 'git-lfs clean -- %f')).toBe(true);
    expect(asks('filter.lfs.clean', null)).toBe(true);
  });

  it('excepts no key that only holds one of the three inside it', () => {
    expect(asks('filter.a.filter.lfs.clean', 'git-lfs clean -- %f')).toBe(true);
    expect(asks('filter.lfs.clean.a.clean', 'git-lfs clean -- %f')).toBe(true);
  });

  it('keeps the exception to the three keys it is written for', () => {
    expect(asks('lfs.extension.x.clean', 'git-lfs clean -- %f')).toBe(true);
    expect(asks('xfilter.lfs.clean', 'git-lfs clean -- %f')).toBe(false);
  });
});

describe('core.worktree', () => {
  it('is quiet when git’s top level is the folder that holds the .git', () => {
    expect(asks('core.worktree', '../x', true)).toBe(false);
  });

  it('is asked about otherwise, and the flag excuses no other key', () => {
    expect(asks('core.worktree', '../x', false)).toBe(true);
    expect(asks('core.excludesfile', '../x', true)).toBe(true);
  });
});

describe('an include', () => {
  const unconditional = 'include.path';
  const conditional = ['includeif.gitdir:/x/.path', 'includeif.onbranch:a\rb.path'];
  const neither = [
    'includes.path',
    'include.paths',
    'ainclude.path',
    'include.x',
    'includeif.path',
    'x.include.path',
  ];

  it.each([unconditional, ...conditional])('is told from %j', (key) => {
    expect(isInclude(key)).toBe(true);
    expect(isConditionalInclude(key)).toBe(key !== unconditional);
  });

  it.each(neither)('is not %j', (key) => {
    expect([isInclude(key), isConditionalInclude(key)]).toEqual([false, false]);
  });

  const expanded = ['~name/x', '~name', '~', '%(prefix)/x', '%x'];
  const written = ['x', '../x', '/x', '~/x', 'a~b', 'a%b', ''];

  it.each(expanded)('asks where only git can expand %j', (value) => {
    expect(isExpandedByGit(value)).toBe(true);
    for (const key of [unconditional, ...conditional]) {
      expect(askedSettings([{ key, value }], true)).toHaveLength(1);
    }
    expect(askedSettings([{ key: 'user.name', value }], true)).toEqual([]);
  });

  it.each(written)('is quiet about the path %j, and about none', (value) => {
    expect(isExpandedByGit(value)).toBe(false);
    expect(askedSettings([{ key: unconditional, value }], true)).toEqual([]);
    expect(askedSettings([{ key: unconditional, value: null }], true)).toEqual([]);
  });
});

describe('whether the worktree’s own file is read', () => {
  const worktree = (value: string | null): ListedSetting => ({
    key: 'extensions.worktreeconfig',
    value,
  });

  it('is not without the extension', () => {
    expect(readsWorktreeSettings([])).toBe(false);
    expect(readsWorktreeSettings([{ key: 'core.bare', value: 'true' }])).toBe(false);
  });

  it.each(['true', 'TRUE', 'yes', 'on', '1', null])('is with the value %j', (value) => {
    expect(readsWorktreeSettings([worktree(value)])).toBe(true);
  });

  it.each(['false', 'False', 'no', 'off', '0', ''])('is not with the value %j', (value) => {
    expect(readsWorktreeSettings([worktree(value)])).toBe(false);
  });

  it('is when any one listed is true, whichever comes last', () => {
    expect(readsWorktreeSettings([worktree('true'), worktree('false')])).toBe(true);
    expect(readsWorktreeSettings([worktree('false'), worktree('true')])).toBe(true);
    expect(readsWorktreeSettings([worktree('false'), worktree('off')])).toBe(false);
  });
});
