import { describe, expect, it } from 'vitest';

import { tagDetailsRequestOf } from './index';

describe('tagDetailsRequestOf', () => {
  it('accepts an object with a name, and answers a new object holding the name alone', () => {
    const value = { name: 'v1.0', extra: 'x' };
    const request = tagDetailsRequestOf(value);
    expect(request).toEqual({ name: 'v1.0' });
    expect(request).not.toBe(value);
    expect(Object.keys(request ?? {})).toEqual(['name']);
  });

  it('accepts a name of one character', () => {
    expect(tagDetailsRequestOf({ name: 'a' })).toEqual({ name: 'a' });
  });

  it.each<readonly [string, unknown]>([
    ['an empty name', { name: '' }],
    ['a name that is not a string', { name: 7 }],
    ['no name', {}],
    ['null', null],
    ['undefined', undefined],
    ['a string', 'v1'],
    ['a number', 3],
  ])('refuses %s', (_what, value) => {
    expect(tagDetailsRequestOf(value)).toBeNull();
  });
});
