import { isObjectName } from '../../contracts/commit-details';
import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from '../../contracts/file-diff';
import type {
  DetailsTarget,
  DiffHunk,
  DiffLine,
  DiffLineKind,
  FileDiff,
  FileDiffRequest,
} from '../../contracts/index';

import { decodeUtf8 } from './bytes';
import { EMPTY_TREE } from './uncommitted-files';

/**
 * One file's diff (E04-M02-S04): what to ask git for, and git's patch, or an
 * untracked file's bytes, read into a `FileDiff`.
 *
 * **What is read against what** ({@link diffPairOf}). A commit's file, a stash's
 * among them, is read between the commit's first parent and the commit, or
 * between the empty tree and a root commit: the pair its changed files are listed
 * against. A commit's untracked file is read from its third parent against the
 * empty tree, and a commit with no third parent has none. The uncommitted
 * changes' file is read between HEAD's commit, or the empty tree when HEAD has
 * none, and the working tree. The parents and HEAD's commit come from one
 * `git rev-parse`, which also names the repository's top level
 * ({@link diffPlaceOf}).
 *
 * **The patch** is cut into lines at each line feed and read by what each line
 * starts with, with the counts of each hunk's header saying how many lines the
 * hunk still owes: a removed line that reads `--- x` or an added one that reads
 * `+++ x` is a line of the hunk, never a header. Between hunks only four lines
 * mean anything: `diff ` starts a section, `@@ ` a hunk, `Binary files ` says
 * the section is binary, and `\` says the line before it has no line feed. Every
 * other line of a section's header is read past, so no path is read from git's
 * output, and settings that change only the paths a header prints
 * (`diff.noprefix`, `diff.mnemonicPrefix`, `diff.srcPrefix`) change nothing here.
 * An empty line inside a hunk is a context line whose text is empty, which is how
 * git prints one under `diff.suppressBlankEmpty`.
 *
 * **More than one section.** Git prints two for a file that became a link, or a
 * link that became a file: the deletion of the one, then the addition of the
 * other. Their hunks are held one after the other, in git's order; the old file's
 * missing line feed is read from the lines that hold old lines and the new file's
 * from those that hold new ones, so the two flags say what they say of a single
 * section. A file any of whose sections git calls binary is binary, with no hunk.
 *
 * **A file and a folder of one name.** A pathspec matches the path and every path
 * below it, so what is asked for is the path and, apart from it, nothing below
 * it ({@link fileDiffPathspecs}); where git is told to read every pathspec
 * literally that cannot be asked, and the adapter refuses the request. A rename
 * into or out of a folder of its own name is read apart from the other files the
 * commit changed below that folder, which the adapter lists and leaves out by name.
 *
 * **The bound** ({@link FILE_DIFF_LINE_LIMIT}, {@link FILE_DIFF_BYTE_LIMIT}). Only
 * the first `FILE_DIFF_BYTE_LIMIT` bytes are read, and only the lines that end
 * inside them; the first byte past them, or a line past `FILE_DIFF_LINE_LIMIT`,
 * stops the read, the line in progress is dropped whole, and nothing pushed after
 * it is kept. The last hunk's counts are then of the lines held. Only the line in
 * progress is kept between chunks, and it is never longer than the bytes left
 * (`docs/ADR-0002-architecture-and-performance.md` decision 4).
 *
 * **An untracked file** is read the same way with every line added
 * ({@link createAddedFileParser}). Git does not decide whether it is binary there,
 * so this does: **a NUL among its first 8 000 bytes** makes it binary, which is
 * where git 2.56 drew the line for a committed file (the slice document has the
 * measurement). A `.gitattributes` entry is not read for it.
 */

/** A request's paths, which every reply carries as they were asked for. */
type Paths = Pick<FileDiffRequest, 'path' | 'oldPath'>;

/** The two sides of the diff git is asked for. */
export interface DiffPair {
  /** The old side: a commit or the empty tree. */
  readonly base: string;
  /** The new side: a commit, or `null` for the working tree. */
  readonly revision: string | null;
}

/** What `git rev-parse --show-toplevel` and the revisions given after it printed. */
export interface DiffPlace {
  /** The repository's top level, as git printed it. */
  readonly top: string;
  /** Every object name printed after it, in order. */
  readonly revisions: readonly string[];
}

/**
 * The top level and the object names `text` holds, one a line, the top level
 * first, as `git rev-parse --show-toplevel` prints them.
 *
 * @throws SyntaxError when there is no top level, or a later line is not an object name
 */
export function diffPlaceOf(text: string): DiffPlace {
  const [top = '', ...revisions] = text.split('\n').filter((line) => line !== '');
  if (top === '') {
    throw new SyntaxError('git printed no top level');
  }
  for (const revision of revisions) {
    if (!isObjectName(revision)) {
      throw new SyntaxError(`git printed "${revision}" where an object name belongs`);
    }
  }
  return { top, revisions };
}

/**
 * The pair to read the diff of, from the revisions `git rev-parse` printed: a
 * commit's parents, or HEAD's commit when there is one. `null` for an untracked
 * file of a commit with no third parent.
 */
export function diffPairOf(
  target: DetailsTarget,
  untracked: boolean,
  revisions: readonly string[],
): DiffPair | null {
  if (target.kind === 'uncommitted') {
    return { base: revisions[0] ?? EMPTY_TREE, revision: null };
  }
  if (!untracked) {
    return { base: revisions[0] ?? EMPTY_TREE, revision: target.hash };
  }
  const third = revisions[2];
  return third === undefined ? null : { base: EMPTY_TREE, revision: third };
}

/** The words git reads as true in a Boolean environment variable. */
const TRUE_WORDS = ['true', 'yes', 'on'];

/**
 * Whether git reads the environment variable `GIT_LITERAL_PATHSPECS`, given
 * `value`, as true: `true`, `yes` or `on` in any case, or a number other than 0.
 *
 * Measured with git 2.56.0.windows.4, one run each, on 2026-11-28 and 2026-11-29
 * (the slice document, *Paths*): git read `1`, `true`, `TRUE`, `TrUe`, `yes`,
 * `On`, `2`, `-1`, `0x1`, ` 1` and `+1` as true, and `0`, `false`, `no`, `off`
 * and the empty value as false, and this answers the same for each of them. It
 * does not for `1k`, `1K` and `2m`, which git read as true, and `0k`, which git
 * read as false: this answers false for all four, because `Number('1k')` is
 * `NaN`. Under those four values every tracked read is refused as *no change*,
 * because the pathspecs then carry the `literal` magic word, which git does not
 * read while it holds every pathspec literal. A value git refused, such as `1e3`
 * or ` yes`, ended git with its own failure whatever pathspec it was given.
 */
export function literalPathspecsOn(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  const number = Number(value);
  return TRUE_WORDS.includes(value.toLowerCase()) || (Number.isFinite(number) && number !== 0);
}

/** `paths` without the ones another of them lies below. */
export function outerPaths(paths: readonly string[]): string[] {
  return paths.filter((path) => !paths.some((other) => other.startsWith(`${path}/`)));
}

/**
 * The pathspecs of a file's diff: each of `paths`, the request's old path and
 * path, read literally, then everything below each of {@link outerPaths} left out.
 *
 * A literal pathspec matches the path and every path below it, so a commit that
 * replaced the file `x` by `x/a.txt` printed the removal of `x` and the addition
 * of `x/a.txt` as the diff of `x`. `:(exclude,glob)x/**` takes what is below `x`
 * out and leaves `x`, each `*`, `?` and `[` of a path being a class of its own
 * there. It is not `:(exclude,literal)x/`, which git also read as the submodule
 * `x` itself and left no change to print. A path another of `paths` lies below is
 * not excluded as a folder: the rename of `x` to `x/a.txt` is read from both
 * paths, and excluding below `x` would turn it into the deletion of `x`. What else
 * the commit changed below `x`, which `:(literal)x` matches, is `siblings`, each
 * left out by its own name (`:(exclude,literal)x/b.txt`): the adapter lists them,
 * and the rename stays a rename.
 *
 * With `literalAlready` git reads no magic word at all and would look for a file
 * named `:(literal)…`, so the paths are given as they are, with no exclusion: the
 * adapter refuses a request whose path is a folder there, or that has siblings.
 */
export function fileDiffPathspecs(
  paths: readonly string[],
  literalAlready: boolean,
  siblings: readonly string[] = [],
): string[] {
  if (literalAlready) {
    return [...paths];
  }
  const below = outerPaths(paths).map(
    (path) => `:(exclude,glob)${path.replace(/[*?[]/g, '[$&]')}/**`,
  );
  const apart = siblings.map((name) => `:(exclude,literal)${name}`);
  return [...paths.map((path) => `:(literal)${path}`), ...below, ...apart];
}

/** A NUL among the first this many bytes makes an untracked file binary. */
const BINARY_PROBE = 8000;

const LINE_FEED = 0x0a;
const SPACE = 0x20;
const MINUS = 0x2d;
const PLUS = 0x2b;
const BACKSLASH = 0x5c;
const NUL = 0x00;

/** A hunk being read: its header's starts, and what it still owes of each side. */
interface OpenHunk {
  readonly oldStart: number;
  readonly newStart: number;
  readonly lines: DiffLine[];
  oldOwed: number;
  newOwed: number;
}

/** The parser's whole state. */
export interface FileDiffParser {
  /** Whether every line is an added line of one file, as for an untracked file. */
  readonly added: boolean;
  /** The pieces of the line in progress. */
  pieces: Uint8Array[];
  /** Bytes pushed and read, up to the bound. */
  taken: number;
  /** Lines held, over every hunk. */
  held: number;
  /** The bound was reached: nothing more is read. */
  truncated: boolean;
  /** Sections read: `diff ` lines of a patch. */
  sections: number;
  binary: boolean;
  readonly hunks: OpenHunk[];
  /** The kind of the last line held, which a `\` line is about. */
  last: DiffLineKind | null;
  oldLacksFinalNewline: boolean;
  newLacksFinalNewline: boolean;
}

function createParser(added: boolean): FileDiffParser {
  return {
    added,
    pieces: [],
    taken: 0,
    held: 0,
    truncated: false,
    sections: 0,
    binary: false,
    hunks: [],
    last: null,
    oldLacksFinalNewline: false,
    newLacksFinalNewline: false,
  };
}

/** A parser of git's patch of one file. */
export function createFileDiffParser(): FileDiffParser {
  return createParser(false);
}

/** A parser of an untracked file's bytes, every line of which is added. */
export function createAddedFileParser(): FileDiffParser {
  return createParser(true);
}

/** Whether the bound was reached, asked again after each line, which can reach it. */
function stopped(parser: FileDiffParser): boolean {
  return parser.truncated;
}

/** Stop reading: the line in progress is dropped, and nothing more is kept. */
function stop(parser: FileDiffParser): void {
  parser.truncated = true;
  parser.pieces = [];
}

/** The hunk lines are going to, or `undefined` before the first. */
function openHunk(parser: FileDiffParser): OpenHunk | undefined {
  return parser.hunks.at(-1);
}

/** Hold one line, or stop when the line bound is reached. */
function hold(parser: FileDiffParser, hunk: OpenHunk, kind: DiffLineKind, text: string): void {
  if (parser.held >= FILE_DIFF_LINE_LIMIT) {
    stop(parser);
    return;
  }
  parser.held += 1;
  hunk.lines.push({ kind, text });
  parser.last = kind;
}

/** Record that the last line held has no line feed. */
function markNoNewline(parser: FileDiffParser): void {
  if (parser.last !== 'added') {
    parser.oldLacksFinalNewline = true;
  }
  if (parser.last !== 'removed') {
    parser.newLacksFinalNewline = true;
  }
}

/** The hunk header's pattern: the old start and count, then the new ones. */
const HUNK_HEADER = /@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * Start a hunk from its header.
 *
 * @throws SyntaxError when the header is not one
 */
function startHunk(parser: FileDiffParser, text: string): void {
  const header = HUNK_HEADER.exec(text);
  if (header === null) {
    throw new SyntaxError(`git wrote a hunk header "${text}"`);
  }
  const [, oldStart, oldCount = '1', newStart, newCount = '1'] = header;
  parser.hunks.push({
    oldStart: Number(oldStart),
    newStart: Number(newStart),
    lines: [],
    oldOwed: Number(oldCount),
    newOwed: Number(newCount),
  });
}

/**
 * Read one line a hunk owes.
 *
 * @throws SyntaxError when it is none of a context, a removed and an added line
 */
function readHunkLine(parser: FileDiffParser, hunk: OpenHunk, line: Uint8Array): void {
  const first = line[0];
  const text = decodeUtf8(line, 1, line.length);
  if ((first === SPACE || first === undefined) && hunk.oldOwed > 0 && hunk.newOwed > 0) {
    hold(parser, hunk, 'context', text);
    hunk.oldOwed -= 1;
    hunk.newOwed -= 1;
  } else if (first === MINUS && hunk.oldOwed > 0) {
    hold(parser, hunk, 'removed', text);
    hunk.oldOwed -= 1;
  } else if (first === PLUS && hunk.newOwed > 0) {
    hold(parser, hunk, 'added', text);
    hunk.newOwed -= 1;
  } else {
    throw new SyntaxError(`git wrote "${decodeUtf8(line, 0, line.length)}" inside a hunk`);
  }
}

/** Read one line of a patch, its line feed taken off. */
function readPatchLine(parser: FileDiffParser, line: Uint8Array): void {
  const hunk = openHunk(parser);
  if (line[0] === BACKSLASH) {
    markNoNewline(parser);
  } else if (hunk !== undefined && (hunk.oldOwed > 0 || hunk.newOwed > 0)) {
    readHunkLine(parser, hunk, line);
  } else {
    const text = decodeUtf8(line, 0, line.length);
    if (text.startsWith('diff ')) {
      parser.sections += 1;
    } else if (text.startsWith('@@ ')) {
      startHunk(parser, text);
    } else if (text.startsWith('Binary files ')) {
      parser.binary = true;
    }
  }
}

/** Read one line of an untracked file, its line feed taken off: an added line. */
function readAddedLine(parser: FileDiffParser, line: Uint8Array): void {
  let hunk = openHunk(parser);
  if (hunk === undefined) {
    hunk = { oldStart: 0, newStart: 1, lines: [], oldOwed: 0, newOwed: 0 };
    parser.hunks.push(hunk);
  }
  hold(parser, hunk, 'added', decodeUtf8(line, 0, line.length));
}

/**
 * Read one whole line, its line feed taken off. Once the file is known to be
 * binary no line is read: none would be answered.
 */
function readLine(parser: FileDiffParser, line: Uint8Array): void {
  if (parser.binary) {
    return;
  }
  if (parser.added) {
    readAddedLine(parser, line);
  } else {
    readPatchLine(parser, line);
  }
}

/** The pieces kept, then `tail`, as one line, and the pieces emptied. */
function takeLine(parser: FileDiffParser, tail: Uint8Array): Uint8Array {
  const pieces = [...parser.pieces, tail];
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const line = new Uint8Array(length);
  let at = 0;
  for (const piece of pieces) {
    line.set(piece, at);
    at += piece.length;
  }
  parser.pieces = [];
  return line;
}

/** Make an untracked file binary when its first bytes hold a NUL. */
function probeBinary(parser: FileDiffParser, chunk: Uint8Array): void {
  const room = Math.max(0, BINARY_PROBE - parser.taken);
  if (parser.added && chunk.subarray(0, room).includes(NUL)) {
    parser.binary = true;
  }
}

/**
 * Feed one chunk. Only the bytes inside the byte bound are read; the first byte
 * past it stops the read.
 *
 * @throws SyntaxError for a patch line that is not one
 */
export function pushFileDiff(parser: FileDiffParser, chunk: Uint8Array): void {
  if (stopped(parser)) {
    return;
  }
  const room = FILE_DIFF_BYTE_LIMIT - parser.taken;
  const read = chunk.subarray(0, room);
  probeBinary(parser, read);
  parser.taken += read.length;
  let start = 0;
  for (let end = read.indexOf(LINE_FEED); end !== -1; end = read.indexOf(LINE_FEED, start)) {
    readLine(parser, takeLine(parser, read.subarray(start, end)));
    if (stopped(parser)) {
      return;
    }
    start = end + 1;
  }
  if (chunk.length > room) {
    stop(parser);
    return;
  }
  if (start < read.length) {
    parser.pieces.push(read.slice(start));
  }
}

/** A held hunk, its counts of the lines it holds. */
function hunkOf(open: OpenHunk): DiffHunk {
  let oldLines = 0;
  let newLines = 0;
  for (const line of open.lines) {
    oldLines += line.kind === 'added' ? 0 : 1;
    newLines += line.kind === 'removed' ? 0 : 1;
  }
  return {
    oldStart: open.oldStart,
    oldLines,
    newStart: open.newStart,
    newLines,
    lines: open.lines,
  };
}

/** Read the line in progress, which had no line feed. */
function readRest(parser: FileDiffParser): void {
  if (parser.pieces.length > 0) {
    readLine(parser, takeLine(parser, new Uint8Array(0)));
    if (parser.added && !parser.truncated) {
      parser.newLacksFinalNewline = true;
    }
  }
}

/** The diff read. */
function diffOf(parser: FileDiffParser, paths: Paths): FileDiff {
  const binary = parser.binary;
  return {
    path: paths.path,
    oldPath: paths.oldPath,
    binary,
    hunks: binary ? [] : parser.hunks.map(hunkOf),
    oldLacksFinalNewline: !binary && parser.oldLacksFinalNewline,
    newLacksFinalNewline: !binary && parser.newLacksFinalNewline,
    truncated: parser.truncated,
  };
}

/**
 * Read what is left of a patch, and answer the diff, or `null` when git printed
 * no section for the file.
 *
 * @throws SyntaxError for a last line that is not one
 */
export function finishFileDiff(parser: FileDiffParser, paths: Paths): FileDiff | null {
  readRest(parser);
  return parser.sections > 0 ? diffOf(parser, paths) : null;
}

/**
 * Read what is left of an untracked file, and answer the diff. `unread` says the
 * file goes on past the bytes pushed, which were the byte bound's: the line in
 * progress is then dropped, and the diff is truncated.
 */
export function finishAddedFile(parser: FileDiffParser, paths: Paths, unread: boolean): FileDiff {
  if (unread) {
    stop(parser);
  }
  readRest(parser);
  return diffOf(parser, paths);
}
