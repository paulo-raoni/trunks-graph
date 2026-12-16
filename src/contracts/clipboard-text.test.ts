import { describe, expect, it } from 'vitest';

import { copyTextRequestOf } from './clipboard-text';

describe('copyTextRequestOf', () => {
  it('is an object holding a text', () => {
    expect(copyTextRequestOf({ text: 'feature' })).toEqual({ text: 'feature' });
    expect(copyTextRequestOf({ text: 'a' })).toEqual({ text: 'a' });
    expect(copyTextRequestOf({ text: ' ' })).toEqual({ text: ' ' });
  });

  it('refuses an empty text, which would clear the clipboard', () => {
    expect(copyTextRequestOf({ text: '' })).toBeNull();
  });

  it('refuses a text that is not a string', () => {
    for (const text of [undefined, null, 0, 7, true, ['a'], { length: 1 }]) {
      expect(copyTextRequestOf({ text }), JSON.stringify(text)).toBeNull();
    }
  });

  it('refuses a request with no text, and what is not an object', () => {
    for (const value of [{}, null, undefined, 'x', 3, true]) {
      expect(copyTextRequestOf(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('answers a new object holding the text alone, whatever else was sent', () => {
    const sent = { text: 'v1', path: '/etc/passwd', action: 'x' };
    const checked = copyTextRequestOf(sent);
    expect(checked).toEqual({ text: 'v1' });
    expect(Object.keys(checked ?? {})).toEqual(['text']);
    expect(checked).not.toBe(sent);
  });
});
