import { describe, expect, it } from 'vitest';

import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT, fileDiffRequestOf } from './file-diff';

const HASH = 'cd'.repeat(20);
const commit = { kind: 'commit', hash: HASH } as const;
const uncommitted = { kind: 'uncommitted' } as const;

describe('fileDiffRequestOf, accepting', () => {
  it('is a tracked file of a commit and of the uncommitted changes, with no old path', () => {
    for (const target of [commit, uncommitted]) {
      expect(
        fileDiffRequestOf({ target, path: 'a/b.txt', oldPath: null, untracked: false }),
      ).toEqual({ target, path: 'a/b.txt', oldPath: null, untracked: false });
    }
  });

  it('is a renamed file with the path it came from', () => {
    expect(
      fileDiffRequestOf({
        target: commit,
        path: 'new.txt',
        oldPath: 'old/one.txt',
        untracked: false,
      }),
    ).toEqual({ target: commit, path: 'new.txt', oldPath: 'old/one.txt', untracked: false });
  });

  it('is an untracked file of a commit and of the uncommitted changes', () => {
    for (const target of [commit, uncommitted]) {
      expect(fileDiffRequestOf({ target, path: 'u.txt', oldPath: null, untracked: true })).toEqual({
        target,
        path: 'u.txt',
        oldPath: null,
        untracked: true,
      });
    }
  });

  it('answers a new object with the four fields alone and the target checked', () => {
    const given = {
      target: { kind: 'commit', hash: HASH, extra: 1 },
      path: 'a',
      oldPath: null,
      untracked: false,
      more: 'x',
    };
    const request = fileDiffRequestOf(given);
    expect(request).toEqual({ target: commit, path: 'a', oldPath: null, untracked: false });
    expect(request).not.toBe(given);
    expect(Object.keys(request ?? {})).toEqual(['target', 'path', 'oldPath', 'untracked']);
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
      expect(
        fileDiffRequestOf({ target, path: 'a', oldPath: null, untracked: false }),
        JSON.stringify(target),
      ).toBeNull();
    }
  });
});

describe('fileDiffRequestOf, on paths', () => {
  it('accepts a path that would be an option or a magic pathspec on a command line, as a name', () => {
    // A file may be named so; the adapter puts it after `--`, as a literal pathspec.
    for (const path of ['--output=x', ':(top)x']) {
      expect(fileDiffRequestOf({ target: commit, path, oldPath: null, untracked: false })).toEqual({
        target: commit,
        path,
        oldPath: null,
        untracked: false,
      });
    }
  });

  it('refuses a path isRelativeFilePath refuses', () => {
    for (const path of ['../x', 'a\\b', '', '/a', 'a//b', 'a/./b', 1, null, undefined]) {
      expect(
        fileDiffRequestOf({ target: commit, path, oldPath: null, untracked: false }),
        JSON.stringify(path),
      ).toBeNull();
    }
  });

  it('refuses an old path that is neither null nor a path isRelativeFilePath accepts', () => {
    for (const oldPath of [1, undefined, '', '../x', 'a\\b', {}, false]) {
      expect(
        fileDiffRequestOf({ target: commit, path: 'a', oldPath, untracked: false }),
        JSON.stringify(oldPath),
      ).toBeNull();
    }
  });

  it('refuses an untracked file that names a path it came from', () => {
    expect(
      fileDiffRequestOf({ target: uncommitted, path: 'a', oldPath: 'b', untracked: true }),
    ).toBeNull();
  });

  it('refuses an untracked that is not a boolean', () => {
    for (const untracked of [undefined, null, 0, 1, 'true', 'false']) {
      expect(
        fileDiffRequestOf({ target: commit, path: 'a', oldPath: null, untracked }),
        JSON.stringify(untracked),
      ).toBeNull();
    }
  });

  it('refuses what is not an object', () => {
    for (const value of [undefined, null, 'a', 1, true]) {
      expect(fileDiffRequestOf(value)).toBeNull();
    }
  });
});

describe('the bound', () => {
  it('is five thousand lines and one mebibyte of output', () => {
    expect(FILE_DIFF_LINE_LIMIT).toBe(5000);
    expect(FILE_DIFF_BYTE_LIMIT).toBe(1024 * 1024);
  });
});
