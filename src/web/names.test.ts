import { describe, expect, it } from 'vitest';

import { addressOf, isSnapshotName, snapshotNamesOf, startingSearch } from './names';

describe('a snapshot name', () => {
  it.each(['a', '0', 'trunks-graph', 'a.b_c-9', 'x..'])('is %j', (name) => {
    expect(isSnapshotName(name)).toBe(true);
  });

  it.each([
    '',
    '.',
    '..',
    '.a',
    '-a',
    '_a',
    'A',
    'aB',
    'a b',
    'a/b',
    '../a',
    'a/../b',
    'a%2f',
    'a?',
  ])('is not %j', (name) => {
    expect(isSnapshotName(name)).toBe(false);
  });

  it('is read from the list the build wrote, the first first, anything else left out', () => {
    expect(snapshotNamesOf('second a ../b  C')).toEqual(['second', 'a']);
    expect(snapshotNamesOf('')).toEqual([]);
    expect(snapshotNamesOf(null)).toEqual([]);
  });
});

/** The literal is held here: addresses are shared, so the parameter cannot change its name. */
describe('the address of a snapshot', () => {
  it('names it in the open parameter', () => {
    expect(addressOf('trunks')).toBe('?open=trunks');
  });

  it('is given the default when it names none, and keeps what else it says', () => {
    expect(startingSearch('', ['one', 'two'])).toBe('?open=one');
    expect(startingSearch('?open=', ['one'])).toBe('?open=one');
    expect(startingSearch('?a=1', ['one'])).toBe('?a=1&open=one');
  });

  it('is left alone when it names one, known or not, or there is none to name', () => {
    expect(startingSearch('?open=two', ['one', 'two'])).toBeNull();
    expect(startingSearch('?open=../x', ['one'])).toBeNull();
    expect(startingSearch('', [])).toBeNull();
  });
});
