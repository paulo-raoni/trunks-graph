import { describe, expect, it } from 'vitest';

import {
  archiveFileNameOf,
  archiveFormatOf,
  archiveRequestOf,
  archiveWriteRequestOf,
} from './index';

describe('archiveRequestOf', () => {
  it.each(['refs/heads/topic', 'refs/remotes/origin/main', 'refs/tags/v1', 'refs/heads/a'])(
    'accepts %s, and answers a new object holding the reference alone',
    (reference) => {
      const value = { reference, extra: 'x' };
      const request = archiveRequestOf(value);
      expect(request).toEqual({ reference });
      expect(request).not.toBe(value);
      expect(Object.keys(request ?? {})).toEqual(['reference']);
    },
  );

  it.each<readonly [string, unknown]>([
    ['a note reference', { reference: 'refs/notes/x' }],
    ['the head', { reference: 'HEAD' }],
    ['a bare name', { reference: 'topic' }],
    ['a prefix with nothing after it, heads', { reference: 'refs/heads/' }],
    ['a prefix with nothing after it, remotes', { reference: 'refs/remotes/' }],
    ['a prefix with nothing after it, tags', { reference: 'refs/tags/' }],
    ['a prefix that does not begin the name', { reference: 'x/refs/heads/topic' }],
    ['a reference that is not a string', { reference: 7 }],
    ['no reference', {}],
    ['null', null],
    ['undefined', undefined],
    ['a string', 'refs/heads/topic'],
    ['a number', 3],
  ])('refuses %s', (_what, value) => {
    expect(archiveRequestOf(value)).toBeNull();
  });
});

describe('archiveWriteRequestOf', () => {
  it('accepts a reference and an output, and answers a new object holding the two alone', () => {
    const value = { reference: 'refs/tags/v1', output: '/tmp/v1.zip', extra: 'x' };
    const request = archiveWriteRequestOf(value);
    expect(request).toEqual({ reference: 'refs/tags/v1', output: '/tmp/v1.zip' });
    expect(request).not.toBe(value);
    expect(Object.keys(request ?? {}).sort()).toEqual(['output', 'reference']);
  });

  it('accepts an output of one character', () => {
    expect(archiveWriteRequestOf({ reference: 'refs/heads/a', output: 'x' })).toEqual({
      reference: 'refs/heads/a',
      output: 'x',
    });
  });

  it.each<readonly [string, unknown]>([
    ['an empty output', { reference: 'refs/heads/a', output: '' }],
    ['an output that is not a string', { reference: 'refs/heads/a', output: 7 }],
    ['no output', { reference: 'refs/heads/a' }],
    ['a reference outside the three prefixes', { reference: 'refs/notes/x', output: '/a.tar' }],
    ['a prefix with nothing after it', { reference: 'refs/tags/', output: '/a.tar' }],
    ['no reference', { output: '/a.tar' }],
    ['null', null],
    ['undefined', undefined],
    ['a string', '/a.tar'],
  ])('refuses %s', (_what, value) => {
    expect(archiveWriteRequestOf(value)).toBeNull();
  });
});

describe('archiveFileNameOf', () => {
  it.each<readonly [string, string]>([
    ['refs/heads/topic', 'topic.tar'],
    ['refs/remotes/origin/main', 'origin-main.tar'],
    ['refs/tags/v1-annotated', 'v1-annotated.tar'],
    ['refs/heads/feature/deep/x', 'feature-deep-x.tar'],
    ['refs/tags/a\\b/c:d*e?f"g<h>i|j', 'a-b-c-d-e-f-g-h-i-j.tar'],
    ['refs/heads/refs/tags/x', 'refs-tags-x.tar'],
    ['plain', 'plain.tar'],
  ])('names the file of %s %s', (reference, name) => {
    expect(archiveFileNameOf(reference)).toBe(name);
  });
});

describe('archiveFormatOf', () => {
  it.each<readonly [string, 'tar' | 'zip']>([
    ['/a/topic.tar', 'tar'],
    ['/a/topic.zip', 'zip'],
    ['C:\\a\\topic.TAR', 'tar'],
    ['/a/topic.Zip', 'zip'],
    ['.tar', 'tar'],
    ['/a/topic.zip.tar', 'tar'],
    ['/a/topic.tar.zip', 'zip'],
  ])('reads the format of %s as %s', (path, format) => {
    expect(archiveFormatOf(path)).toBe(format);
  });

  it.each([
    '/a/topic.tar.gz',
    '/a/topic.zip ',
    '/a/topic',
    '/a/topic.txt',
    '/a/tar',
    '/a/ziptar',
    '',
  ])('reads no format in %j', (path) => {
    expect(archiveFormatOf(path)).toBeNull();
  });
});
