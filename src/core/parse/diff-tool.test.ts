import { describe, expect, it } from 'vitest';

import { diffToolOf } from './diff-tool';

/** The output of `git config -z --get-regexp`, one entry for each `[key, value]`; `null` is a key with no value. */
function printed(...entries: readonly (readonly [string, string | null])[]): string {
  return entries
    .map(([key, value]) => (value === null ? `${key}\0` : `${key}\n${value}\0`))
    .join('');
}

const KEYS = ['diff.guitool', 'merge.guitool', 'diff.tool', 'merge.tool'] as const;
const NAMES = ['dg', 'mg', 'dt', 'mt'] as const;

describe('diffToolOf', () => {
  it('is null for no output, which is git config finding no key', () => {
    expect(diffToolOf('')).toBeNull();
  });

  it('is the value of each key set alone', () => {
    for (const [at, key] of KEYS.entries()) {
      expect(diffToolOf(printed([key, NAMES[at] ?? ''])), key).toBe(NAMES[at]);
    }
  });

  it('follows the order git --gui measured, over every pair and every larger combination', () => {
    for (let mask = 1; mask < 16; mask += 1) {
      const set = KEYS.map((key, at) => [key, NAMES[at] ?? ''] as const).filter(
        (_entry, at) => (mask & (1 << at)) !== 0,
      );
      // git ran the first of the four that was set, in the order of KEYS.
      expect(diffToolOf(printed(...set)), JSON.stringify(set)).toBe(set[0]?.[1]);
      // and the order the output lists them in changes nothing.
      expect(diffToolOf(printed(...[...set].reverse())), JSON.stringify(set)).toBe(set[0]?.[1]);
    }
  });

  it('prefers diff.guitool to diff.tool, and merge.guitool to diff.tool', () => {
    expect(diffToolOf(printed(['diff.tool', 'dt'], ['diff.guitool', 'dg']))).toBe('dg');
    expect(diffToolOf(printed(['diff.tool', 'dt'], ['merge.guitool', 'mg']))).toBe('mg');
  });

  it('falls to the next key when one is empty or has no value', () => {
    expect(diffToolOf(printed(['diff.guitool', ''], ['diff.tool', 'dt']))).toBe('dt');
    expect(diffToolOf(printed(['diff.guitool', null], ['diff.tool', 'dt']))).toBe('dt');
    expect(diffToolOf(printed(['diff.guitool', ''], ['merge.tool', 'mt']))).toBe('mt');
  });

  it('is null when every key set is empty or has no value', () => {
    expect(diffToolOf(printed(['diff.tool', ''], ['merge.tool', null]))).toBeNull();
  });

  it('takes the last value of a key printed twice', () => {
    expect(diffToolOf(printed(['diff.tool', 'a'], ['diff.tool', 'b']))).toBe('b');
  });

  it('counts a set value followed by an empty one as unset', () => {
    expect(diffToolOf(printed(['diff.guitool', 'dg'], ['diff.guitool', '']))).toBeNull();
    expect(
      diffToolOf(printed(['diff.guitool', 'dg'], ['diff.tool', 'dt'], ['diff.guitool', null])),
    ).toBe('dt');
  });

  it('counts an empty value followed by a set one as set', () => {
    expect(diffToolOf(printed(['diff.tool', ''], ['diff.tool', 'dt']))).toBe('dt');
  });

  it('keeps a value with spaces, or a line feed, whole', () => {
    expect(diffToolOf(printed(['diff.tool', 'my tool']))).toBe('my tool');
    expect(diffToolOf(printed(['diff.tool', 'a\nb']))).toBe('a\nb');
  });

  it('ignores a key it was not asked for', () => {
    expect(diffToolOf(printed(['difftool.x.cmd', 'sh'], ['diff.toolx', 'no']))).toBeNull();
  });
});
