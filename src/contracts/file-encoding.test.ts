import { describe, expect, it } from 'vitest';

import { DEFAULT_FILE_ENCODING, FILE_ENCODINGS, fileEncodingOf } from './file-encoding';

describe('the encodings', () => {
  it('are the eight WHATWG labels, in the order the select lists them', () => {
    expect(FILE_ENCODINGS).toEqual([
      'utf-8',
      'windows-1252',
      'windows-1250',
      'windows-1251',
      'shift_jis',
      'gb18030',
      'big5',
      'euc-kr',
    ]);
    expect(Object.isFrozen(FILE_ENCODINGS)).toBe(true);
  });

  it('default to utf-8', () => {
    expect(DEFAULT_FILE_ENCODING).toBe('utf-8');
  });
});

describe('fileEncodingOf', () => {
  it.each(FILE_ENCODINGS)('answers %s', (encoding) => {
    expect(fileEncodingOf(encoding)).toBe(encoding);
  });

  it.each(['iso-8859-1', 'latin1', 'UTF-8', 'utf-16le', ' utf-8', '', null, undefined, 8, {}, []])(
    'answers null for %j',
    (value) => {
      expect(fileEncodingOf(value)).toBeNull();
    },
  );
});
