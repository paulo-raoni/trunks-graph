import { describe, expect, it } from 'vitest';

import { HASH_BYTE_LENGTH } from '../../contracts/index';
import type { AppendedCommit } from '../store/index';

import {
  createListedParser,
  createParentMarks,
  finishListed,
  listedBytes,
  markParents,
  pushListed,
} from './listed-parents';

const hexName = (byte: number): string =>
  byte.toString(16).padStart(2, '0').repeat(HASH_BYTE_LENGTH);

const bytesOf = (text: string): Uint8Array =>
  Uint8Array.from(text, (character) => character.charCodeAt(0));

/** The names a parser holds after `chunks` and the end of the stream. */
function listedBy(...chunks: readonly string[]): string[] {
  const parser = createListedParser();
  for (const chunk of chunks) {
    pushListed(parser, bytesOf(chunk));
  }
  return [...finishListed(parser)];
}

/** A commit with parents named by `parents`, each name's every byte being the number. */
function commitOf(...parents: readonly number[]): AppendedCommit {
  const parentHashes = new Uint8Array(parents.length * HASH_BYTE_LENGTH);
  parents.forEach((parent, at) => parentHashes.fill(parent, at * HASH_BYTE_LENGTH));
  return {
    hash: new Uint8Array(HASH_BYTE_LENGTH).fill(0xaa),
    parentHashes,
    authorName: '',
    authorEmail: '',
    authorTime: 0,
    authorTzMinutes: 0,
    committerName: '',
    committerEmail: '',
    commitTime: 0,
    commitTzMinutes: 0,
    subject: '',
  };
}

/** The bytes marked for `commits` against the commits named by `listed`. */
function marked(listed: readonly number[], ...commits: readonly AppendedCommit[]): number[] {
  const marks = createParentMarks(new Set(listed.map(hexName)));
  for (const one of commits) {
    markParents(marks, one);
  }
  return [...listedBytes(marks)];
}

describe('the commits a first-parent view lists', () => {
  it('are one object name a line', () => {
    expect(listedBy(`${hexName(1)}\n${hexName(2)}\n`)).toEqual([hexName(1), hexName(2)]);
  });

  it('are read across chunks that split a name and a line', () => {
    const text = `${hexName(1)}\n${hexName(2)}\n`;
    expect(listedBy(text.slice(0, 7), text.slice(7, 50), text.slice(50))).toEqual([
      hexName(1),
      hexName(2),
    ]);
  });

  it('include a last line that has no line feed', () => {
    expect(listedBy(`${hexName(1)}\n${hexName(2)}`)).toEqual([hexName(1), hexName(2)]);
  });

  it('are none when the output is empty, and an empty line names nothing', () => {
    expect(listedBy()).toEqual([]);
    expect(listedBy('')).toEqual([]);
    expect(listedBy(`\n${hexName(1)}\n\n`)).toEqual([hexName(1)]);
  });

  it('drop a carriage return before a line feed', () => {
    expect(listedBy(`${hexName(1)}\r\n`)).toEqual([hexName(1)]);
  });
});

describe('the bytes marked for parent entries', () => {
  it('are none for a commit with no parent', () => {
    expect(marked([], commitOf())).toEqual([]);
  });

  it('are 1 for a first parent, listed or not', () => {
    expect(marked([], commitOf(0x01))).toEqual([1]);
    expect(marked([0x01], commitOf(0x01))).toEqual([1]);
  });

  it('are 1 for a later parent that is listed', () => {
    expect(marked([0x02], commitOf(0x01, 0x02))).toEqual([1, 1]);
  });

  it('are 0 for a later parent that is not listed', () => {
    expect(marked([0x01], commitOf(0x01, 0x02))).toEqual([1, 0]);
  });

  it('are decided for each parent of an octopus alone', () => {
    expect(marked([0x03], commitOf(0x01, 0x02, 0x03))).toEqual([1, 0, 1]);
    expect(marked([0x02], commitOf(0x01, 0x02, 0x03))).toEqual([1, 1, 0]);
  });

  it('follow the commits in the order they were marked, one byte per entry', () => {
    expect(
      marked([0x05], commitOf(0x01), commitOf(), commitOf(0x02, 0x05), commitOf(0x03, 0x04)),
    ).toEqual([1, 1, 1, 1, 0]);
  });
});
