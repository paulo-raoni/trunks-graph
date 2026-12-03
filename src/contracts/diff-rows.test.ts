import { describe, expect, it } from 'vitest';

import type { DetailsTarget, FileStatus } from './commit-details';
import {
  diffNotesOf,
  diffRowsOf,
  diffTitleOf,
  fileDiffRequestFor,
  placeInForce,
} from './diff-rows';
import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from './file-diff';
import type { DiffHunk, DiffLine, FileDiff } from './file-diff';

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

describe('fileDiffRequestFor', () => {
  const target: DetailsTarget = { kind: 'commit', hash: 'a'.repeat(40) };
  const statuses: FileStatus[] = [
    'added',
    'modified',
    'deleted',
    'renamed',
    'copied',
    'type-changed',
    'untracked',
  ];
  it.each(statuses)('makes the request of a %s row', (status) => {
    const oldPath = status === 'renamed' ? 'o' : null;
    expect(fileDiffRequestFor(target, { path: 'n', oldPath, status })).toEqual({
      target,
      path: 'n',
      oldPath,
      untracked: status === 'untracked',
    });
  });
});

describe('diffRowsOf', () => {
  it('counts both columns from each hunk own starts, across two hunks', () => {
    const rows = diffRowsOf(
      diff({
        hunks: [
          hunk(3, 3, 5, 4, [
            line('context', 'a'),
            line('removed', 'b'),
            line('added', 'c'),
            line('added', 'd'),
            line('context', 'e'),
          ]),
          hunk(20, 2, 30, 1, [line('removed', 'f'), line('context', 'g'), line('added', 'h')]),
        ],
      }),
    );
    expect(rows.map((r) => [r.kind, r.oldNumber, r.newNumber, r.text])).toEqual([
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
    const rows = diffRowsOf(
      diff({
        hunks: [
          hunk(0, 0, 1, 2, [line('added', 'x'), line('added', 'y')]),
          hunk(1, 2, 0, 0, [line('removed', 'x'), line('removed', 'y')]),
        ],
      }),
    );
    expect(rows.map((r) => [r.kind, r.oldNumber, r.newNumber, r.text])).toEqual([
      ['hunk', null, null, '@@ -0,0 +1,2 @@'],
      ['added', null, 1, 'x'],
      ['added', null, 2, 'y'],
      ['hunk', null, null, '@@ -1,2 +0,0 @@'],
      ['removed', 1, null, 'x'],
      ['removed', 2, null, 'y'],
    ]);
  });

  it('numbers a truncated reply by the lines it holds, and gives no row to a reply without hunks', () => {
    const rows = diffRowsOf(
      diff({ truncated: true, hunks: [hunk(7, 9, 7, 9, [line('context', 'only')])] }),
    );
    expect(rows.map((r) => [r.oldNumber, r.newNumber])).toEqual([
      [null, null],
      [7, 7],
    ]);
    expect(diffRowsOf(diff())).toEqual([]);
  });
});

describe('diffNotesOf', () => {
  const NO_CHANGE = 'No line of this file changed.';
  const OLD = 'The old file does not end with a line feed.';
  const NEW = 'The new file does not end with a line feed.';
  const some = [hunk(1, 1, 1, 1, [line('context', 'x')])];

  it('says nothing for an ordinary diff', () => {
    expect(diffNotesOf(diff({ hunks: some }))).toEqual([]);
  });

  it('says the binary sentence alone, whatever else the reply holds', () => {
    expect(
      diffNotesOf(
        diff({
          binary: true,
          oldLacksFinalNewline: true,
          newLacksFinalNewline: true,
          truncated: true,
        }),
      ),
    ).toEqual(['Binary file: its content is not shown.']);
  });

  it('says no line changed for a reply with no hunk that is not truncated', () => {
    expect(diffNotesOf(diff())).toEqual([NO_CHANGE]);
    expect(diffNotesOf(diff({ truncated: true }))).not.toContain(NO_CHANGE);
  });

  it('says each missing final line feed, and both in order', () => {
    expect(diffNotesOf(diff({ hunks: some, oldLacksFinalNewline: true }))).toEqual([OLD]);
    expect(diffNotesOf(diff({ hunks: some, newLacksFinalNewline: true }))).toEqual([NEW]);
    expect(
      diffNotesOf(diff({ hunks: some, oldLacksFinalNewline: true, newLacksFinalNewline: true })),
    ).toEqual([OLD, NEW]);
  });

  it('puts the no-change sentence before the line feed sentences', () => {
    expect(diffNotesOf(diff({ oldLacksFinalNewline: true }))).toEqual([NO_CHANGE, OLD]);
  });

  it('names both limits in the truncation sentence, last', () => {
    const notes = diffNotesOf(
      diff({ truncated: true, oldLacksFinalNewline: true, newLacksFinalNewline: true }),
    );
    expect(notes).toHaveLength(3);
    expect(notes.slice(0, 2)).toEqual([OLD, NEW]);
    expect(notes[2]).toBe(
      `Only the first part of the diff is shown: it stops at ${String(FILE_DIFF_LINE_LIMIT)} lines or ${String(FILE_DIFF_BYTE_LIMIT)} bytes.`,
    );
    expect(notes[2]).toContain('5000');
    expect(notes[2]).toContain('1048576');
  });
});

describe('diffTitleOf', () => {
  it('is the path, or the old path and an arrow before it', () => {
    expect(diffTitleOf({ path: 'a/b.txt', oldPath: null })).toBe('a/b.txt');
    expect(diffTitleOf({ path: 'n.txt', oldPath: 'o.txt' })).toBe('o.txt → n.txt');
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
