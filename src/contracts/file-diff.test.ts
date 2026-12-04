import { describe, expect, it } from 'vitest';

import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT, fileDiffRequestOf } from './file-diff';
import type { FileCompare } from './file-diff';
import { FILE_ENCODINGS } from './file-encoding';

const HASH = 'cd'.repeat(20);
const commit = { kind: 'commit', hash: HASH } as const;
const uncommitted = { kind: 'uncommitted' } as const;
const compares: FileCompare[] = ['changes', 'at-revision', 'with-working-file'];

/** A request as the page could send it, with `over` replacing what it names. */
const asked = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  target: commit,
  path: 'a/b.txt',
  oldPath: null,
  untracked: false,
  compare: 'changes',
  encoding: 'utf-8',
  ...over,
});

describe('fileDiffRequestOf, accepting', () => {
  it('is a tracked file of a commit and of the uncommitted changes, with no old path', () => {
    for (const target of [commit, uncommitted]) {
      expect(fileDiffRequestOf(asked({ target }))).toEqual(asked({ target }));
    }
  });

  it('is a renamed file with the path it came from', () => {
    expect(fileDiffRequestOf(asked({ path: 'new.txt', oldPath: 'old/one.txt' }))).toEqual(
      asked({ path: 'new.txt', oldPath: 'old/one.txt' }),
    );
  });

  it('is an untracked file of a commit and of the uncommitted changes', () => {
    for (const target of [commit, uncommitted]) {
      expect(fileDiffRequestOf(asked({ target, path: 'u.txt', untracked: true }))).toEqual(
        asked({ target, path: 'u.txt', untracked: true }),
      );
    }
  });

  it('answers a new object with the six fields alone and the target checked', () => {
    const given = {
      ...asked({ target: { kind: 'commit', hash: HASH, extra: 1 }, path: 'a' }),
      more: 'x',
    };
    const request = fileDiffRequestOf(given);
    expect(request).toEqual(asked({ path: 'a' }));
    expect(request).not.toBe(given);
    expect(Object.keys(request ?? {})).toEqual([
      'target',
      'path',
      'oldPath',
      'untracked',
      'compare',
      'encoding',
    ]);
    expect(Object.keys(request?.target ?? {})).toEqual(['kind', 'hash']);
  });
});

describe('fileDiffRequestOf, refusing', () => {
  it('refuses a target detailsTargetOf refuses', () => {
    for (const target of [
      { kind: 'commit', hash: 'HEAD~1' },
      { kind: 'commit', hash: '--output=x' },
      { kind: 'stash' },
      undefined,
      null,
    ]) {
      expect(fileDiffRequestOf(asked({ target })), JSON.stringify(target)).toBeNull();
    }
  });
});

describe('fileDiffRequestOf, on paths', () => {
  it('accepts a path that would be an option or a magic pathspec on a command line, as a name', () => {
    // A file may be named so; the adapter puts it after `--`, as a literal pathspec.
    for (const path of ['--output=x', ':(top)x']) {
      expect(fileDiffRequestOf(asked({ path }))).toEqual(asked({ path }));
    }
  });

  it('refuses a path isRelativeFilePath refuses', () => {
    for (const path of ['../x', 'a\\b', '', '/a', 'a//b', 'a/./b', 1, null, undefined]) {
      expect(fileDiffRequestOf(asked({ path })), JSON.stringify(path)).toBeNull();
    }
  });

  it('refuses an old path that is neither null nor a path isRelativeFilePath accepts', () => {
    for (const oldPath of [1, undefined, '', '../x', 'a\\b', {}, false]) {
      expect(fileDiffRequestOf(asked({ oldPath })), JSON.stringify(oldPath)).toBeNull();
    }
  });

  it('refuses an untracked file that names a path it came from', () => {
    expect(
      fileDiffRequestOf(asked({ target: uncommitted, path: 'a', oldPath: 'b', untracked: true })),
    ).toBeNull();
  });

  it('refuses an untracked that is not a boolean', () => {
    for (const untracked of [undefined, null, 0, 1, 'true', 'false']) {
      expect(fileDiffRequestOf(asked({ untracked })), JSON.stringify(untracked)).toBeNull();
    }
  });

  it('refuses what is not an object', () => {
    for (const value of [undefined, null, 'a', 1, true]) {
      expect(fileDiffRequestOf(value)).toBeNull();
    }
  });
});

describe('fileDiffRequestOf, on what to show', () => {
  it('accepts each of the three for a commit, with no old path', () => {
    for (const compare of compares) {
      expect(fileDiffRequestOf(asked({ compare })), compare).toEqual(asked({ compare }));
    }
  });

  it('accepts each of the three for a commit holding an untracked file, as a stash does', () => {
    for (const compare of compares) {
      expect(fileDiffRequestOf(asked({ compare, untracked: true })), compare).toEqual(
        asked({ compare, untracked: true }),
      );
    }
  });

  it('accepts only the changes for the uncommitted changes', () => {
    expect(fileDiffRequestOf(asked({ target: uncommitted, compare: 'changes' }))).not.toBeNull();
    for (const compare of ['at-revision', 'with-working-file']) {
      for (const untracked of [false, true]) {
        expect(
          fileDiffRequestOf(asked({ target: uncommitted, compare, untracked })),
          `${compare} ${String(untracked)}`,
        ).toBeNull();
      }
    }
  });

  it('accepts only the changes for a file that names a path it came from', () => {
    expect(fileDiffRequestOf(asked({ oldPath: 'o', compare: 'changes' }))).not.toBeNull();
    for (const compare of ['at-revision', 'with-working-file']) {
      expect(fileDiffRequestOf(asked({ oldPath: 'o', compare })), compare).toBeNull();
    }
  });

  it('refuses a compare that is none of the three, and a request with none', () => {
    for (const compare of ['', 'change', 'CHANGES', 'at_revision', 1, null, undefined, {}]) {
      expect(fileDiffRequestOf(asked({ compare })), JSON.stringify(compare)).toBeNull();
    }
    const without = Object.fromEntries(
      Object.entries(asked()).filter(([key]) => key !== 'compare'),
    );
    expect(fileDiffRequestOf(without)).toBeNull();
  });
});

describe('fileDiffRequestOf, on the encoding', () => {
  it.each(FILE_ENCODINGS)('accepts %s and answers it', (encoding) => {
    expect(fileDiffRequestOf(asked({ encoding }))).toEqual(asked({ encoding }));
  });

  it('refuses an encoding that is none of the eight, and a request with none', () => {
    for (const encoding of ['', 'latin1', 'iso-8859-1', 'UTF-8', 'utf-16le', 8, null, undefined]) {
      expect(fileDiffRequestOf(asked({ encoding })), JSON.stringify(encoding)).toBeNull();
    }
    const without = Object.fromEntries(
      Object.entries(asked()).filter(([key]) => key !== 'encoding'),
    );
    expect(fileDiffRequestOf(without)).toBeNull();
  });

  it('refuses a bad encoding of a renamed file too', () => {
    expect(fileDiffRequestOf(asked({ oldPath: 'o', encoding: 'latin1' }))).toBeNull();
    expect(fileDiffRequestOf(asked({ oldPath: 'o', encoding: 'big5' }))).not.toBeNull();
  });
});

describe('the bound', () => {
  it('is five thousand lines and one mebibyte of output', () => {
    expect(FILE_DIFF_LINE_LIMIT).toBe(5000);
    expect(FILE_DIFF_BYTE_LIMIT).toBe(1024 * 1024);
  });
});
