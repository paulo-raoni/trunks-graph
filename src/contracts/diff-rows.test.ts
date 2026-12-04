import { describe, expect, it } from 'vitest';

import type { DetailsTarget, FileStatus } from './commit-details';
import {
  diffNotesOf,
  diffRowsOf,
  diffTitleOf,
  fileDiffRequestFor,
  fileViewsOf,
  placeInForce,
} from './diff-rows';
import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from './file-diff';
import type { DiffHunk, DiffLine, FileCompare, FileDiff } from './file-diff';

const line = (kind: DiffLine['kind'], text: string): DiffLine => ({ kind, text });
const hunk = (
  oldStart: number,
  oldLines: number,
  newStart: number,
  newLines: number,
  lines: DiffLine[],
): DiffHunk => ({ oldStart, oldLines, newStart, newLines, lines });
const diff = (over: Partial<FileDiff> = {}): FileDiff => ({
  path: 'a.txt',
  oldPath: null,
  binary: false,
  hunks: [],
  oldLacksFinalNewline: false,
  newLacksFinalNewline: false,
  truncated: false,
  ...over,
});
const rowsOf = (over: Partial<FileDiff>, compare: FileCompare = 'changes'): unknown[][] =>
  diffRowsOf(diff(over), compare).map((r) => [r.kind, r.oldNumber, r.newNumber, r.text]);
const notesOf = (over: Partial<FileDiff>, compare: FileCompare = 'changes'): readonly string[] =>
  diffNotesOf(diff(over), compare);

const commit: DetailsTarget = { kind: 'commit', hash: 'abcdef0123456789'.repeat(2) + 'abcdef01' };
const uncommitted: DetailsTarget = { kind: 'uncommitted' };
const statuses: FileStatus[] = [
  'added',
  'modified',
  'deleted',
  'renamed',
  'copied',
  'type-changed',
  'untracked',
];

describe('fileDiffRequestFor', () => {
  it.each(statuses)('makes the request of a %s row', (status) => {
    const oldPath = status === 'renamed' ? 'o' : null;
    expect(
      fileDiffRequestFor(commit, { path: 'n', oldPath, status }, 'changes', 'shift_jis'),
    ).toEqual({
      target: commit,
      path: 'n',
      oldPath,
      untracked: status === 'untracked',
      compare: 'changes',
      encoding: 'shift_jis',
    });
  });

  it.each(['at-revision', 'with-working-file'] as const)(
    'leaves the old path out of the request for %s, and keeps an untracked row untracked',
    (compare) => {
      const renamed = { path: 'n', oldPath: 'o', status: 'renamed' } as const;
      expect(fileDiffRequestFor(commit, renamed, compare, 'big5')).toEqual({
        target: commit,
        path: 'n',
        oldPath: null,
        untracked: false,
        compare,
        encoding: 'big5',
      });
      const row = { path: 'u', oldPath: null, status: 'untracked' } as const;
      expect(fileDiffRequestFor(commit, row, compare, 'utf-8').untracked).toBe(true);
    },
  );
});

describe('fileViewsOf', () => {
  const all = ['changes', 'at-revision', 'with-working-file'];

  it.each(statuses.filter((status) => status !== 'deleted'))(
    'offers all three for a %s file of a commit, the changes first',
    (status) => {
      expect(fileViewsOf(commit, { status })).toEqual(all);
    },
  );

  it.each(statuses)(
    'offers the changes alone for a %s file of the uncommitted changes',
    (status) => {
      expect(fileViewsOf(uncommitted, { status })).toEqual(['changes']);
    },
  );

  it('offers the changes alone for a deleted file of a commit', () => {
    expect(fileViewsOf(commit, { status: 'deleted' })).toEqual(['changes']);
  });
});

describe('diffRowsOf', () => {
  it('counts both columns from each hunk own starts, across two hunks', () => {
    const [a, b] = [
      hunk(3, 3, 5, 4, [
        line('context', 'a'),
        line('removed', 'b'),
        line('added', 'c'),
        line('added', 'd'),
        line('context', 'e'),
      ]),
      hunk(20, 2, 30, 1, [line('removed', 'f'), line('context', 'g'), line('added', 'h')]),
    ];
    expect(rowsOf({ hunks: [a, b] })).toEqual([
      ['hunk', null, null, '@@ -3,3 +5,4 @@'],
      ['context', 3, 5, 'a'],
      ['removed', 4, null, 'b'],
      ['added', null, 6, 'c'],
      ['added', null, 7, 'd'],
      ['context', 5, 8, 'e'],
      ['hunk', null, null, '@@ -20,2 +30,1 @@'],
      ['removed', 20, null, 'f'],
      ['context', 21, 30, 'g'],
      ['added', null, 31, 'h'],
    ]);
  });
});

describe('diffRowsOf, the empty sides', () => {
  it('numbers an added-only hunk and a removed-only hunk, whose empty side starts at 0', () => {
    const hunks = [
      hunk(0, 0, 1, 2, [line('added', 'x'), line('added', 'y')]),
      hunk(1, 2, 0, 0, [line('removed', 'x'), line('removed', 'y')]),
    ];
    expect(rowsOf({ hunks })).toEqual([
      ['hunk', null, null, '@@ -0,0 +1,2 @@'],
      ['added', null, 1, 'x'],
      ['added', null, 2, 'y'],
      ['hunk', null, null, '@@ -1,2 +0,0 @@'],
      ['removed', 1, null, 'x'],
      ['removed', 2, null, 'y'],
    ]);
  });

  it('numbers a truncated reply by the lines it holds, and gives no row to a reply without hunks', () => {
    const hunks = [hunk(7, 9, 7, 9, [line('context', 'only')])];
    expect(rowsOf({ truncated: true, hunks }).map((r) => [r[1], r[2]])).toEqual([
      [null, null],
      [7, 7],
    ]);
    expect(rowsOf({})).toEqual([]);
    expect(rowsOf({}, 'with-working-file')).toEqual([]);
  });
});

describe('diffRowsOf, a file at a revision', () => {
  it('is its lines of every hunk in order, numbered from 1, each a context row and no hunk row', () => {
    const hunks = [
      hunk(0, 0, 1, 2, [line('added', 'one'), line('added', '')]),
      hunk(0, 0, 1, 1, [line('added', 'three')]),
    ];
    expect(rowsOf({ hunks }, 'at-revision')).toEqual([
      ['context', null, 1, 'one'],
      ['context', null, 2, ''],
      ['context', null, 3, 'three'],
    ]);
    expect(rowsOf({}, 'at-revision')).toEqual([]);
    expect(rowsOf({ binary: true }, 'at-revision')).toEqual([]);
  });
});

const LIMITS = `${String(FILE_DIFF_LINE_LIMIT)} lines or ${String(FILE_DIFF_BYTE_LIMIT)} bytes.`;

describe('diffNotesOf', () => {
  const NO_CHANGE = 'No line of this file changed.';
  const OLD = 'The old file does not end with a line feed.';
  const NEW = 'The new file does not end with a line feed.';
  const some = [hunk(1, 1, 1, 1, [line('context', 'x')])];
  const [old, added] = [{ oldLacksFinalNewline: true }, { newLacksFinalNewline: true }];

  it('says nothing for an ordinary diff', () => {
    expect(notesOf({ hunks: some })).toEqual([]);
  });

  it('says the binary sentence alone, whatever else the reply holds and whichever way it is read', () => {
    const binary = { binary: true, truncated: true, ...old, ...added };
    for (const compare of ['changes', 'at-revision', 'with-working-file'] as const) {
      expect(notesOf(binary, compare), compare).toEqual(['Binary file: its content is not shown.']);
    }
  });

  it('says no line changed for a reply with no hunk that is not truncated', () => {
    expect(notesOf({})).toEqual([NO_CHANGE]);
    expect(notesOf({ truncated: true })).not.toContain(NO_CHANGE);
  });

  it('says each missing final line feed, and both in order', () => {
    expect(notesOf({ hunks: some, ...old })).toEqual([OLD]);
    expect(notesOf({ hunks: some, ...added })).toEqual([NEW]);
    expect(notesOf({ hunks: some, ...old, ...added })).toEqual([OLD, NEW]);
  });

  it('puts the no-change sentence before the line feed sentences', () => {
    expect(notesOf(old)).toEqual([NO_CHANGE, OLD]);
  });

  it('names both limits in the truncation sentence, last', () => {
    const notes = notesOf({ truncated: true, ...old, ...added });
    expect(notes).toEqual([
      OLD,
      NEW,
      `Only the first part of the diff is shown: it stops at ${LIMITS}`,
    ]);
    expect(notes[2]).toContain('5000');
    expect(notes[2]).toContain('1048576');
  });
});

describe('diffNotesOf, a diff with the working file', () => {
  const some = [hunk(1, 1, 1, 1, [line('context', 'x')])];
  const [old, added] = [{ oldLacksFinalNewline: true }, { newLacksFinalNewline: true }];

  it('says the working file is the same when there is no line, and nothing for a diff with lines', () => {
    expect(notesOf({ hunks: some }, 'with-working-file')).toEqual([]);
    expect(notesOf({}, 'with-working-file')).toEqual([
      'The working file is the same as at this revision.',
    ]);
  });

  it('names the file at the revision as the old side and the working file as the new one', () => {
    expect(
      notesOf({ hunks: some, ...old, ...added, truncated: true }, 'with-working-file'),
    ).toEqual([
      'The file at this revision does not end with a line feed.',
      'The working file does not end with a line feed.',
      `Only the first part of the diff is shown: it stops at ${LIMITS}`,
    ]);
  });
});

describe('diffNotesOf, a file at a revision', () => {
  const some = [hunk(0, 0, 1, 1, [line('added', 'x')])];

  it('says nothing for a file that has lines and ends with a line feed', () => {
    expect(notesOf({ hunks: some }, 'at-revision')).toEqual([]);
  });

  it('says the file is empty when it has no line and was not cut short', () => {
    expect(notesOf({}, 'at-revision')).toEqual(['The file is empty.']);
    expect(notesOf({ truncated: true }, 'at-revision')).not.toContain('The file is empty.');
  });

  it('says the file lacks a final line feed by the new side alone, and that only its first part is shown', () => {
    expect(notesOf({ hunks: some, newLacksFinalNewline: true }, 'at-revision')).toEqual([
      'The file does not end with a line feed.',
    ]);
    expect(notesOf({ hunks: some, oldLacksFinalNewline: true }, 'at-revision')).toEqual([]);
    expect(notesOf({ truncated: true, newLacksFinalNewline: true }, 'at-revision')).toEqual([
      'The file does not end with a line feed.',
      `Only the first part of the file is shown: it stops at ${LIMITS}`,
    ]);
  });
});

describe('diffTitleOf', () => {
  const title = (
    compare: FileCompare,
    oldPath: string | null = null,
    target: DetailsTarget = commit,
  ): string => diffTitleOf({ target, path: 'a/b.txt', oldPath, compare });

  it('is the path, or the old path and an arrow before it', () => {
    expect(title('changes')).toBe('a/b.txt');
    expect(title('changes', 'o.txt')).toBe('o.txt → a/b.txt');
    expect(title('changes', null, uncommitted)).toBe('a/b.txt');
  });

  it('names the file and the first seven characters of the hash for a file at a revision', () => {
    expect(title('at-revision')).toBe('a/b.txt at abcdef0');
    expect(title('at-revision', null, uncommitted)).toBe('a/b.txt');
  });

  it('names the same seven characters and the working file for a diff with it', () => {
    expect(title('with-working-file')).toBe('a/b.txt: abcdef0 against the working file');
  });
});

describe('placeInForce', () => {
  it('is docked while a diff is shown and the chosen place otherwise', () => {
    expect(placeInForce('inline', true)).toBe('docked');
    expect(placeInForce('docked', true)).toBe('docked');
    expect(placeInForce('inline', false)).toBe('inline');
    expect(placeInForce('docked', false)).toBe('docked');
  });
});
