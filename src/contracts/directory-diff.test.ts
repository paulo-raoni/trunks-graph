import { describe, expect, it } from 'vitest';

import { directoryDiffRequestOf } from './directory-diff';

const HASH = 'ab'.repeat(20);
const commit = { kind: 'commit', hash: HASH } as const;

describe('directoryDiffRequestOf', () => {
  it('is a commit named by its full object name, SHA-1 or SHA-256', () => {
    expect(directoryDiffRequestOf({ target: commit })).toEqual({ target: commit });
    const long = { kind: 'commit', hash: 'cd'.repeat(32) };
    expect(directoryDiffRequestOf({ target: long })).toEqual({ target: long });
  });

  it('refuses the uncommitted changes, which have no commit to open', () => {
    expect(directoryDiffRequestOf({ target: { kind: 'uncommitted' } })).toBeNull();
  });

  it('refuses a hash that is not a full object name', () => {
    for (const hash of ['HEAD', '--output=x', 'ab'.repeat(19), 'AB'.repeat(20), `${HASH};x`, 7]) {
      expect(directoryDiffRequestOf({ target: { kind: 'commit', hash } }), String(hash)).toBeNull();
    }
  });

  it('refuses a request with no target, and what is not an object', () => {
    for (const value of [{}, { target: null }, { target: 'commit' }, null, undefined, 'x', 3, []]) {
      expect(directoryDiffRequestOf(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('answers a new object holding the target alone, whatever else was sent', () => {
    const sent = { target: { ...commit, extra: '/etc' }, path: '/etc/passwd', tool: 'x' };
    const checked = directoryDiffRequestOf(sent);
    expect(checked).toEqual({ target: commit });
    expect(Object.keys(checked ?? {})).toEqual(['target']);
    expect(Object.keys(checked?.target ?? {})).toEqual(['kind', 'hash']);
    expect(checked?.target).not.toBe(sent.target);
  });
});
