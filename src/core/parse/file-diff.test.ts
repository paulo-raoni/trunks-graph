import { describe, expect, it } from 'vitest';

import { FILE_DIFF_BYTE_LIMIT as BYTES } from '../../contracts/file-diff';
import { FILE_DIFF_LINE_LIMIT as LINES } from '../../contracts/file-diff';
import type { DiffHunk, DiffLine, FileDiff } from '../../contracts/index';

import {
  createAddedFileParser,
  createFileDiffParser,
  diffPairOf,
  diffPlaceOf,
  fileDiffPathspecs,
  finishAddedFile,
  finishFileDiff,
  literalPathspecsOn,
  pushFileDiff,
} from './file-diff';
import type { FileDiffParser } from './file-diff';
import { EMPTY_TREE } from './uncommitted-files';

/**
 * The patches here are written as git 2.56.0 printed them for `git diff` on
 * scratch repositories (the slice document): a `diff --git` line, the section's
 * header, then each hunk's header and lines. Every reply is asserted whole.
 */

/** The UTF-8 bytes of `text`, from its URI escape, which writes every byte outside ASCII as `%XX`. */
function utf8Of(text: string): Uint8Array {
  if (/^[\0-\x7f]*$/.test(text)) {
    // ASCII is its own UTF-8, and the escape is too slow for the bound's megabyte.
    const bytes = new Uint8Array(text.length);
    for (let at = 0; at < text.length; at += 1) {
      bytes[at] = text.charCodeAt(at);
    }
    return bytes;
  }
  const parts = encodeURIComponent(text).match(/%[0-9A-F]{2}|[^%]/g) ?? [];
  return Uint8Array.from(parts, (part) =>
    part.length === 3 ? Number.parseInt(part.slice(1), 16) : part.charCodeAt(0),
  );
}

const PATHS: { path: string; oldPath: string | null } = { path: 'b/new.txt', oldPath: null };

function feed(parser: FileDiffParser, bytes: Uint8Array, size = bytes.length): void {
  for (let at = 0; at < bytes.length; at += size) {
    pushFileDiff(parser, bytes.subarray(at, at + size));
  }
}

/** A patch read whole, in chunks of `size`. */
function patch(text: string | Uint8Array, size?: number, paths = PATHS): FileDiff | null {
  const parser = createFileDiffParser();
  feed(parser, typeof text === 'string' ? utf8Of(text) : text, size);
  return finishFileDiff(parser, paths);
}

/** The hunks of a patch, or of an untracked file's diff. */
const hunksOf = (reply: FileDiff | null): readonly DiffHunk[] => reply?.hunks ?? [];

/** An untracked file read whole, in chunks of `size`. */
function added(bytes: Uint8Array | string, size?: number, unread = false): FileDiff {
  const parser = createAddedFileParser();
  feed(parser, typeof bytes === 'string' ? utf8Of(bytes) : bytes, size);
  return finishAddedFile(parser, PATHS, unread);
}

const KINDS: Record<string, DiffLine['kind']> = { ' ': 'context', '-': 'removed', '+': 'added' };
/** A line written as git writes it, its kind's character first. */
const line = (written: string): DiffLine => ({
  kind: KINDS[written.charAt(0)] ?? 'context',
  text: written.slice(1),
});
function hunk(
  [oldStart = 0, oldLines = 0, newStart = 0, newLines = 0]: number[],
  ...written: string[]
): DiffHunk {
  return { oldStart, oldLines, newStart, newLines, lines: written.map(line) };
}
const FLAGS = { oldLacksFinalNewline: false, newLacksFinalNewline: false, truncated: false };
function diff(fields: Partial<FileDiff>): FileDiff {
  return { ...PATHS, binary: false, hunks: [], ...FLAGS, ...fields };
}
const NO_NEWLINE = '\\ No newline at end of file\n';
const HEADER = 'diff --git a/n b/n\nindex 1111111..2222222 100644\n--- a/n\n+++ b/n\n';
const ONE = '@@ -1 +1 @@';

describe('what git is asked', () => {
  it('reads the top level, then every object name, one a line', () => {
    const [one, two] = ['a'.repeat(40), 'b'.repeat(64)];
    expect(diffPlaceOf(`C:/t\n${one}\n${two}\n`)).toEqual({ top: 'C:/t', revisions: [one, two] });
    expect(diffPlaceOf('/a dir/x\n')).toEqual({ top: '/a dir/x', revisions: [] });
    expect(diffPlaceOf('/top')).toEqual({ top: '/top', revisions: [] });
    // And refuses output with no top level, or a line that is not an object name.
    expect(() => diffPlaceOf('')).toThrow(new SyntaxError('git printed no top level'));
    expect(() => diffPlaceOf('\n\n')).toThrow(new SyntaxError('git printed no top level'));
    const name = new SyntaxError('git printed "HEAD" where an object name belongs');
    expect(() => diffPlaceOf('/top\nHEAD\n')).toThrow(name);
  });

  const hash = 'c'.repeat(40);
  const [first = '', second = '', third = ''] = ['1', '2', '3'].map((digit) => digit.repeat(40));
  const commit = { kind: 'commit', hash } as const;
  const uncommitted = { kind: 'uncommitted' } as const;

  it('reads a commit against its first parent, a root commit against the empty tree', () => {
    expect(diffPairOf(commit, false, [first, second])).toEqual({ base: first, revision: hash });
    expect(diffPairOf(commit, false, [])).toEqual({ base: EMPTY_TREE, revision: hash });
    // A commit's untracked file is read from its third parent, and there is none without one.
    const three = [first, second, third];
    expect(diffPairOf(commit, true, three)).toEqual({ base: EMPTY_TREE, revision: third });
    expect(diffPairOf(commit, true, [first, second])).toBeNull();
    expect(diffPairOf(commit, true, [])).toBeNull();
    // The uncommitted changes are read against HEAD's commit, or the empty tree.
    expect(diffPairOf(uncommitted, false, [first])).toEqual({ base: first, revision: null });
    expect(diffPairOf(uncommitted, false, [])).toEqual({ base: EMPTY_TREE, revision: null });
  });

  it('reads GIT_LITERAL_PATHSPECS as git 2.56.0 did, and leaves out what is below each path', () => {
    for (const value of ['1', 'true', 'TRUE', 'TrUe', 'yes', 'On', '2', '-1', '0x1', ' 1', '+1']) {
      expect(literalPathspecsOn(value), value).toBe(true);
    }
    for (const value of ['0', 'false', 'no', 'off', '', undefined, 'bogus', 'NaN', 'Infinity']) {
      expect(literalPathspecsOn(value), String(value)).toBe(false);
    }
    // Git read 1k, 1K and 2m as true and 0k as false (REVIEW-04, C-30); this reads all four as false.
    expect(['1k', '1K', '2m', '0k'].some((value) => literalPathspecsOn(value))).toBe(false);
    // Written short: `!` is an exclusion, `:(exclude,glob)`.
    const specs = (paths: string[], beside: string[] = []): string =>
      fileDiffPathspecs(paths, false, beside).join(' ').replaceAll(':(exclude,glob)', '!');
    expect(specs(['x', 'xy'])).toBe(':(literal)x :(literal)xy !x/** !xy/**');
    // x/a is below x, so x keeps its files: a rename into a folder is read from both paths. A glob's
    // own characters are each a class of one, so the folder is matched by its name alone.
    // What else the commit changed below x is left out by name, as the path it is, not a pattern.
    expect(specs(['x', 'x/a*?[c'], ['x/b*'])).toBe(
      ':(literal)x :(literal)x/a*?[c !x/a[*][?][[]c/** :(exclude,literal)x/b*',
    );
    // Where every pathspec is literal already no exclusion exists, siblings or not.
    expect(fileDiffPathspecs(['a/b*?[c', 'x'], true, ['y'])).toEqual(['a/b*?[c', 'x']);
  });
});

describe('a patch of one section', () => {
  it('reads context, removed and added lines, and each hunk’s numbers', () => {
    const lines = [' one', '-two', '+TWO', '+2', ' three', ' four'];
    const text = `${HEADER}@@ -12,4 +34,5 @@ f\n${lines.join('\n')}\n@@ -100,2 +101 @@\n-x\n y\n`;
    const hunks = [hunk([12, 4, 34, 5], ...lines), hunk([100, 2, 101, 1], '-x', ' y')];
    expect(patch(text)).toEqual(diff({ hunks }));
    expect(hunksOf(patch(`${HEADER}@@ -7 +9 @@\n-a\n+b\n`))).toEqual([
      hunk([7, 1, 9, 1], '-a', '+b'),
    ]);
  });

  it('reads lines that look like a header as lines, while the hunk owes them', () => {
    const lines = ['--- a/x', ' diff --git a b', '+++ b/y', ` ${ONE}`, '+Binary files a'];
    const text = `${HEADER}@@ -1,3 +1,4 @@\n${lines.join('\n')}\n`;
    expect(patch(text)).toEqual(diff({ hunks: [hunk([1, 3, 1, 4], ...lines)] }));
  });

  it('reads an added and a deleted file, and an empty line as an empty context line', () => {
    const made = 'diff --git a/n b/n\nnew file mode 100644\n@@ -0,0 +1,2 @@\n+a\n+b\n';
    expect(hunksOf(patch(made))).toEqual([hunk([0, 0, 1, 2], '+a', '+b')]);
    const gone = `diff --git a/n b/n\ndeleted file mode 100644\n@@ -1,12 +0,0 @@\n${'-a\n'.repeat(12)}`;
    expect(hunksOf(patch(gone))).toEqual([hunk([1, 12, 0, 0], ...Array<string>(12).fill('-a'))]);
    const blank = `${HEADER}@@ -1,3 +1,3 @@\n a\n\n-b\n+B\n`;
    expect(hunksOf(patch(blank))).toEqual([hunk([1, 3, 1, 3], ' a', ' ', '-b', '+B')]);
  });

  it('keeps a carriage return and every character, whatever the chunks, and the asked paths', () => {
    const text = `${HEADER}${ONE}\n-naïve café 日本 🙂\r\n+ünï\r\n`;
    const expected = diff({ hunks: [hunk([1, 1, 1, 1], '-naïve café 日本 🙂\r', '+ünï\r')] });
    for (const size of [1, 2, 3, 7, 1000]) {
      expect(patch(text, size), String(size)).toEqual(expected);
    }
    const paths = { path: 'asked/new.txt', oldPath: 'asked/old.txt' };
    expect(patch(text, undefined, paths)).toEqual({ ...expected, ...paths });
    // A last line with no line feed is read too.
    expect(hunksOf(patch(`${HEADER}${ONE}\n-a\n+b`))).toEqual([hunk([1, 1, 1, 1], '-a', '+b')]);
  });
});

describe('a missing line feed', () => {
  const flags = (old: boolean, young: boolean): Partial<FileDiff> => ({
    oldLacksFinalNewline: old,
    newLacksFinalNewline: young,
  });

  it('is the old file’s after a removed line, and the new file’s after an added one', () => {
    const old = patch(`${HEADER}${ONE}\n-a\n${NO_NEWLINE}+b\n`);
    expect(old).toEqual(diff({ ...flags(true, false), hunks: [hunk([1, 1, 1, 1], '-a', '+b')] }));
    expect(patch(`${HEADER}${ONE}\n-a\n+b\n${NO_NEWLINE}`)).toMatchObject(flags(false, true));
    // Both files' after a context line, after the two sides, and before any line.
    const context = `${HEADER}@@ -1,2 +1,2 @@\n-a\n+b\n c\n${NO_NEWLINE}`;
    expect(patch(context)).toMatchObject(flags(true, true));
    const sides = `${HEADER}${ONE}\n-a\n${NO_NEWLINE}+b\n${NO_NEWLINE}`;
    expect(patch(sides)).toMatchObject(flags(true, true));
    expect(patch(`${HEADER}${NO_NEWLINE}`)).toMatchObject(flags(true, true));
  });
});

describe('a section with no hunk, none at all, and more than one', () => {
  it('is binary when git says so, with no hunk and no missing line feed', () => {
    const text = `diff --git a/b b/b\nBinary files a/b and b/b differ\n${NO_NEWLINE}`;
    expect(patch(text)).toEqual(diff({ binary: true }));
    // Not for a mode change, a rename or a copy with no line changed, and an empty file.
    for (const text of [
      'diff --git a/x b/x\nold mode 100644\nnew mode 100755\n',
      'diff --git a/x b/y\nsimilarity index 100%\nrename from x\nrename to y\n',
      'diff --git a/x b/y\nsimilarity index 100%\ncopy from x\ncopy to y\n',
      'diff --git a/e b/e\nnew file mode 100644\nindex 0000000..e69de29\n',
    ]) {
      expect(patch(text), text).toEqual(diff({}));
    }
    // And nothing at all when git printed no section.
    expect(patch('')).toBeNull();
    expect(patch('index 1..2\nBinary files a and b differ\n')).toBeNull();
  });

  const deletion = 'diff --git a/l b/l\ndeleted file mode 100644\n@@ -1,2 +0,0 @@\n-x\n-y\n';
  const link = `diff --git a/l b/l\nnew file mode 120000\n@@ -0,0 +1 @@\n+target.txt\n${NO_NEWLINE}`;
  const binary = 'diff --git a/l b/l\nBinary files a/l and /dev/null differ\n';

  it('holds a file that became a link as its deletion, then the link’s addition', () => {
    const hunks = [hunk([1, 2, 0, 0], '-x', '-y'), hunk([0, 0, 1, 1], '+target.txt')];
    expect(patch(`${deletion}${link}`)).toEqual(diff({ hunks, newLacksFinalNewline: true }));
    // It is binary, with no hunk, when any section is.
    expect(patch(`${binary}${link}`)).toEqual(diff({ binary: true }));
    expect(patch(`${deletion}${binary}`)).toEqual(diff({ binary: true }));
  });
});

describe('a patch git did not write', () => {
  it('refuses a bad hunk header, a line of no kind or of a side owed no more; a NUL is not binary', () => {
    for (const header of ['@@ -a +1 @@', '@@ -1,2', '@@ -1, +1 @@']) {
      const refused = new SyntaxError(`git wrote a hunk header "${header}"`);
      expect(() => patch(`${HEADER}${header}\n`), header).toThrow(refused);
    }
    expect(patch(`${HEADER}${ONE}\n-a\0\n+b\n`)).toMatchObject({ binary: false });
    for (const both of [
      '-1 +1:xyz',
      '-0,0 +1,2: x',
      '-0,0 +1,2:-x',
      '-1,2 +0,0:+x',
      '-1,2 +0,0:',
    ]) {
      const [header = '', written = ''] = both.split(':');
      const refused = new SyntaxError(`git wrote "${written}" inside a hunk`);
      expect(() => patch(`${HEADER}@@ ${header} @@\n${written}\n`), written).toThrow(refused);
    }
  });
});

/** A patch of one hunk of `count` added lines. */
function addedLines(count: number): string {
  return `diff --git a/n b/n\n@@ -0,0 +1,${String(count)} @@\n${'+x\n'.repeat(count)}`;
}

/** Whether the reply is truncated, then each hunk's four numbers and how many lines it holds. */
const shapeOf = (reply: FileDiff | null): unknown[] => [
  reply?.truncated,
  ...hunksOf(reply).map(({ lines, ...four }) => [...Object.values(four), lines.length]),
];
const FULL = [0, 0, 1, LINES, LINES];

describe('the line bound', () => {
  it('holds a diff of the limit’s lines whole, and of one more the limit’s, counting those held', () => {
    const whole = patch(`${addedLines(LINES)}${NO_NEWLINE}`);
    expect([...shapeOf(whole), whole?.newLacksFinalNewline]).toEqual([false, FULL, true]);
    const more = patch(`${addedLines(LINES + 1)}@@ -9 +9 @@\n-a\n+b\ndiff --git x y\n`);
    expect([...shapeOf(more), more?.binary]).toEqual([true, FULL, false]);
    // The lines of every hunk and every section count together.
    const two = patch(`${addedLines(LINES / 2)}${addedLines(LINES / 2 + 1)}`);
    const half = [0, 0, 1, LINES / 2, LINES / 2];
    expect(shapeOf(two)).toEqual([true, half, half]);
  });
});

/** Whether reading `bytes` in chunks of `size` stopped, and how many bytes it read. */
function read(bytes: Uint8Array, size?: number): unknown[] {
  const parser = createFileDiffParser();
  feed(parser, bytes, size);
  return [parser.truncated, parser.taken];
}

describe('the byte bound', () => {
  /** A patch of exactly `bytes`, lines of 1 024 bytes after a padded hunk header, then `tail`. */
  function patchOf(bytes: number, tail = ''): Uint8Array {
    const head = 'diff --git a/n b/n\n@@ -0,0 +1,999999 @@'.padEnd(39 + ((bytes - 40) % 1024), ' ');
    const all = new Uint8Array(bytes + tail.length).fill(0x78);
    all.set(utf8Of(`${head}\n`));
    for (let at = head.length + 1; at < bytes; at += 1024) {
      [all[at], all[at + 1023]] = [0x2b, 0x0a];
    }
    all.set(utf8Of(tail), bytes);
    return all;
  }

  it('reads a patch of exactly the limit whole, and stops at the first byte past it', () => {
    const exact = patchOf(BYTES);
    const over = patchOf(BYTES, '+z\n');
    expect(exact).toHaveLength(BYTES);
    expect(read(exact)).toEqual([false, BYTES]);
    for (const size of [undefined, 4096]) {
      expect(read(over, size), String(size)).toEqual([true, BYTES]);
    }
  });

  it('drops the line the bound falls in, for one byte more', () => {
    const held = patchOf(BYTES - 3).filter((byte) => byte === 0x0a).length - 2;
    const whole = [0, 0, 1, held + 1, held + 1];
    expect(shapeOf(patch(patchOf(BYTES - 3, '+x\n')))).toEqual([false, whole]);
    expect(shapeOf(patch(patchOf(BYTES - 3, '+xy\n')))).toEqual([true, [0, 0, 1, held, held]]);
  });

  it('keeps no more state once reached, and reads nothing pushed after it', () => {
    for (const text of [addedLines(LINES + 1), `${addedLines(0)}+${'y'.repeat(BYTES)}`]) {
      const parser = createFileDiffParser();
      feed(parser, utf8Of(text));
      const kept = JSON.stringify(parser);
      expect([parser.truncated, parser.pieces]).toEqual([true, []]);
      for (let more = 0; more < 50; more += 1) {
        pushFileDiff(parser, utf8Of('diff --git x y\n@@ -1 +1 @@\n-a\n+b\npartial'));
      }
      expect(JSON.stringify(parser)).toBe(kept);
    }
  });
});

describe('an untracked file', () => {
  it('is every line added, in one hunk from line 1, its missing line feed said', () => {
    const lines = ['+a\r', '+naïve', '+', '+diff --git a b', '+\\ x'];
    const text = 'a\r\nnaïve\n\ndiff --git a b\n\\ x\n';
    expect(added(text, 2)).toEqual(diff({ hunks: [hunk([0, 0, 1, 5], ...lines)] }));
    const hunks = [hunk([0, 0, 1, 2], '+a', '+b')];
    expect(added('a\nb')).toEqual(diff({ hunks, newLacksFinalNewline: true }));
    expect(added(new Uint8Array(0))).toEqual(diff({}));
  });

  it('is binary with a NUL among its first 8 000 bytes, in whichever chunk, and text past them', () => {
    const early = utf8Of(`${'a'.repeat(7999)}\n`);
    early[7999] = 0;
    for (const size of [undefined, 4000, 7999]) {
      expect(added(early, size), String(size)).toEqual(diff({ binary: true }));
    }
    expect(added(`\0${'a\n'.repeat(LINES + 1)}`)).toEqual(diff({ binary: true }));
    const late = utf8Of(`${'a'.repeat(8000)}x\n`);
    late[8000] = 0;
    for (const size of [undefined, 8000, 3]) {
      const hunks = [hunk([0, 0, 1, 1], `+${'a'.repeat(8000)}\0`)];
      expect(added(late, size), String(size)).toEqual(diff({ hunks }));
    }
  });

  it('holds the limit’s lines, drops the line in progress when the rest was not read, and stops', () => {
    const reply = added(`${'a\n'.repeat(LINES)}tail`);
    expect([...shapeOf(reply), reply.newLacksFinalNewline]).toEqual([true, FULL, false]);
    const exact = added('a\n'.repeat(LINES));
    expect(exact).toMatchObject({ truncated: false, newLacksFinalNewline: false });
    const hunks = [hunk([0, 0, 1, 2], '+a', '+b')];
    expect(added('a\nb\npart', undefined, true)).toEqual(diff({ hunks, truncated: true }));
    expect(added(`${'y'.repeat(BYTES)}z\n`, 300_000)).toEqual(diff({ truncated: true }));
    const whole = added('y'.repeat(BYTES));
    expect(whole).toMatchObject({ truncated: false, newLacksFinalNewline: true });
  });
});
