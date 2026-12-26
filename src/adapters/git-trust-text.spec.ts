import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createGitRepositoryReader } from './git-repository-reader';
import { pageOutcome, quiet, scratch } from './git-reading.spec-support';
import type { Scratch } from './git-reading.spec-support';
import { checkedReader, digestOf, settingsText } from './git-trust';

/**
 * The text a refusal carries, which is what the person is shown and what an
 * answer is kept for (E02-M04-S01): one line a setting, and one-to-one with the
 * list.
 */

const reader = checkedReader(createGitRepositoryReader(), () => undefined);

let made: Scratch;

beforeAll(() => {
  made = scratch();
});

afterAll(() => {
  made.remove();
});

describe('what the person is shown', () => {
  /** `text` as the bytes git would print it, one character a byte. */
  const bytes = (text: string): string => Buffer.from(text, 'utf8').toString('latin1');

  it('is one line a setting, with a key that has no value alone', () => {
    expect(
      settingsText([
        { key: 'diff.tool', value: 'mine' },
        { key: 'gpg.program', value: null },
      ]),
    ).toBe('diff.tool = mine\ngpg.program');
  });

  it.each([
    ['a line feed in a value', 'k', 'a\nb', 'k = a\\u{a}b'],
    ['a backslash, so that the escape itself cannot be written', 'k', 'a\\u{a}b', 'k = a\\\\u{a}b'],
    ['a character that reorders text', 'k', bytes('a\u202eb'), 'k = a\\u{202e}b'],
    [
      'a zero-width space and line separators',
      'k',
      bytes('\u200b\u2028\u2029'),
      'k = \\u{200b}\\u{2028}\\u{2029}',
    ],
    ['a byte that is not UTF-8', 'k', 'a\xffb\xc3', 'k = a\\xffb\\xc3'],
    ['letters beyond ASCII', 'k', bytes('é€𝕏'), 'k = é€𝕏'],
    ['a byte-order mark', 'k', bytes('\ufeffa'), 'k = \\u{feff}a'],
    ['a key with a space and an equals sign', 'a.b = c', 'd', '"a.b = c" = d'],
    ['a quote in a quoted key', 'a."b', 'd', '"a.\\"b" = d'],
  ])('escapes %s', (_name, key, value, shown) => {
    expect(settingsText([{ key, value }])).toBe(shown);
  });

  it('is kept as the digest of the whole of it', () => {
    expect(digestOf('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
    expect(digestOf('a\n')).not.toBe(digestOf('a'));
  });
});

describe('an include written for git to expand', () => {
  it.each(['%(prefix)/none', '~nobody-of-this-name/none'])('is asked about: %s', async (value) => {
    const [where] = quiet(made, `expanded-${String(value.length)}`);
    made.git(where, 'config', 'includeIf.onbranch:none.path', value);
    expect(await pageOutcome(reader, where)).toBe(`includeif.onbranch:none.path = ${value}`);
  });
});

describe('a value that holds a line feed', () => {
  it('is reported whole', async () => {
    const [where] = quiet(made, 'two-lines');
    made.git(where, 'config', 'diff.tool', 'one\ntwo = three');
    expect(await pageOutcome(reader, where)).toBe('diff.tool = one\\u{a}two = three');
  });
});
