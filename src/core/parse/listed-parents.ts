import { HASH_BYTE_LENGTH } from '../../contracts/index';
import type { AppendedCommit } from '../store/index';

import { decodeUtf8 } from './bytes';
import { createRecordReader, finishRecords, LINE_TERMINATOR, pushRecords } from './records';
import type { RecordReader } from './records';

/**
 * The commits a first-parent view lists, and which parent entries of a page are
 * drawn (E01-M02-S05).
 *
 * `git log --first-parent` prints **both** parents of a merge while it never lists
 * the second parent's history, so a layout that drew a line for every parent
 * entry would leave a lane open to a second parent that never arrives. The page
 * is therefore read after a `git rev-list --first-parent` with the log's own
 * revisions, which prints exactly the commits the log will list; a later parent
 * is **listed** when its object name is among them. Each parent entry of a page
 * carries one byte: 1 when it is drawn (the first parent always, a later parent
 * when it is listed) and 0 when it is not.
 *
 * **The set is held as strings**, one forty-digit lower-case name per commit,
 * because a parent entry is looked up once per merge and the set is built once per
 * reading; the store's hash index belongs to the page being built, and a second
 * index over the whole history would hold a binary name per commit besides.
 */

/** A parser for `git rev-list` output: one object name a line. */
export interface ListedParser {
  readonly reader: RecordReader;
  readonly names: Set<string>;
}

/** A parser with an empty set. */
export function createListedParser(): ListedParser {
  return { reader: createRecordReader(LINE_TERMINATOR), names: new Set<string>() };
}

/** Add the object name of every line `bytes[from, to)` completes; an empty line names nothing. */
function addName(parser: ListedParser, bytes: Uint8Array, from: number, to: number): void {
  if (to > from) {
    parser.names.add(decodeUtf8(bytes, from, to));
  }
}

/** Feed one chunk of `git rev-list`'s output. */
export function pushListed(parser: ListedParser, chunk: Uint8Array): void {
  pushRecords(parser.reader, chunk, (bytes, from, to) => {
    addName(parser, bytes, from, to);
  });
}

/** The commits listed: a last line with no line feed counts too. */
export function finishListed(parser: ListedParser): ReadonlySet<string> {
  finishRecords(parser.reader, (bytes, from, to) => {
    addName(parser, bytes, from, to);
  });
  return parser.names;
}

/** The bytes of a page, one per parent entry of the commits marked so far, in order. */
export interface ParentMarks {
  readonly listed: ReadonlySet<string>;
  readonly bytes: number[];
}

/** Marks for a page, against the commits `listed`. */
export function createParentMarks(listed: ReadonlySet<string>): ParentMarks {
  return { listed, bytes: [] };
}

/** `bytes` in lower-case hexadecimal, as git spells an object name. */
function hexOf(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, '0');
  }
  return text;
}

/**
 * Record one byte for each parent entry of `commit`, the entries the store keeps:
 * 1 for the first parent whatever the set holds, and for a later parent 1 when its
 * object name is listed and 0 when it is not.
 */
export function markParents(marks: ParentMarks, commit: AppendedCommit): void {
  const count = commit.parentHashes.length / HASH_BYTE_LENGTH;
  for (let at = 0; at < count; at += 1) {
    const parent = commit.parentHashes.subarray(at * HASH_BYTE_LENGTH, (at + 1) * HASH_BYTE_LENGTH);
    marks.bytes.push(at === 0 || marks.listed.has(hexOf(parent)) ? 1 : 0);
  }
}

/** The bytes marked, one per parent entry of the commits marked, in the order they were marked. */
export function listedBytes(marks: ParentMarks): Uint8Array {
  return Uint8Array.from(marks.bytes);
}
