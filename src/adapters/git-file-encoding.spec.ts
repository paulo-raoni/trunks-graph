import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { FileCompare, FileDiff, FileEncoding } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A file's text in another encoding (E04-M02-S07), read through the adapter against
 * real git, on a scratch repository this suite builds and removes: each view of a
 * file, the uncommitted changes' untracked file, a file larger than one of git's
 * chunks, a character cut at the end, and the byte-order mark that `utf-8`, passed
 * through, keeps.
 */

const reader = createGitRepositoryReader();

let scratch = '';
let repository = '';
const at = new Map<string, string>();

function git(...args: string[]): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
  return execFileSync('git', ['-C', repository, ...identity, ...options, ...args], {
    encoding: 'utf8',
  }).trim();
}

/** The bytes of a Latin text: each character is its code, 0x80 to 0xFF as given. */
const bytes = (...codes: number[]): Uint8Array => Uint8Array.from(codes);

const put = (name: string, content: Uint8Array | string): void => {
  writeFileSync(join(repository, name), content);
};

function commitAs(name: string): void {
  git('add', '--', '.');
  git('commit', '--quiet', '-m', name);
  at.set(name, git('rev-parse', 'HEAD'));
}

/** `あ` in shift_jis, `い`, `う`, `え`. */
const [A, I, U, E] = [
  [0x82, 0xa0],
  [0x82, 0xa2],
  [0x82, 0xa4],
  [0x82, 0xa6],
];
const LF = 0x0a;
const BIG = 'big.txt';

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-encoding-'));
  repository = join(scratch, 'repository');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  put('w.txt', bytes(0x63, 0x61, 0x66, 0xe9, LF, 0x80, 0x20, 0xfc, LF));
  put('s.txt', bytes(...A, ...I, LF));
  put('bom.txt', bytes(0xef, 0xbb, 0xbf, 0x61, LF));
  commitAs('first');
  put('w.txt', bytes(0x63, 0x61, 0x66, 0xe9, LF, 0x80, 0x20, 0xfc, LF, 0xf1, LF));
  put('s.txt', bytes(...A, ...I, LF, ...U, 0x78, LF));
  // Three hundred lines of 400 characters, 240 000 bytes: more than one chunk of git's output.
  const line = [...Array.from({ length: 400 }, () => A).flat(), LF];
  put(BIG, Uint8Array.from(Array.from({ length: 300 }, () => line).flat()));
  put('cut.txt', bytes(0x61, LF, 0x82));
  commitAs('second');
  put('s.txt', bytes(...A, ...I, LF, ...U, 0x78, LF, ...E, LF));
  put('untracked.txt', bytes(...A, LF));
  put('untracked-bom.txt', bytes(0xef, 0xbb, 0xbf, 0x62, LF));
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

async function read(
  path: string,
  compare: FileCompare,
  encoding: FileEncoding,
  over: { from?: string; untracked?: boolean } = {},
): Promise<FileDiff> {
  const target =
    over.from === undefined
      ? { kind: 'uncommitted' as const }
      : { kind: 'commit' as const, hash: at.get(over.from) ?? '' };
  const reply = await reader.readFileDiff({
    target,
    path,
    oldPath: null,
    untracked: over.untracked ?? false,
    compare,
    encoding,
    repositoryPath: repository,
  });
  if (!reply.ok) {
    throw new Error(reply.message);
  }
  return reply.value;
}

/** Every line's text in order, and its kind's sign. */
const signed = (diff: FileDiff): string[] =>
  diff.hunks.flatMap((hunk) =>
    hunk.lines.map(
      (line) => `${{ context: ' ', added: '+', removed: '-' }[line.kind]}${line.text}`,
    ),
  );

describe('a windows-1252 file', () => {
  it('is read letter for letter in the changes of a commit, and as U+FFFD under utf-8', async () => {
    const right = await read('w.txt', 'changes', 'windows-1252', { from: 'second' });
    expect(signed(right)).toEqual([' café', ' € ü', '+ñ']);
    const wrong = await read('w.txt', 'changes', 'utf-8', { from: 'second' });
    expect(signed(wrong)).toEqual([' caf�', ' � �', '+�']);
  });

  it('is read at a revision', async () => {
    const right = await read('w.txt', 'at-revision', 'windows-1252', { from: 'first' });
    expect(signed(right)).toEqual(['+café', '+€ ü']);
  });
});

describe('a shift_jis file', () => {
  it('is read letter for letter in the changes of a commit, and as U+FFFD under utf-8', async () => {
    const right = await read('s.txt', 'changes', 'shift_jis', { from: 'second' });
    expect(signed(right)).toEqual([' あい', '+うx']);
    const wrong = await read('s.txt', 'changes', 'utf-8', { from: 'second' });
    expect(signed(wrong).join('')).toContain('�');
    expect(signed(wrong).join('')).not.toContain('あ');
  });

  it('is read at a revision, against the working file, and when untracked', async () => {
    expect(signed(await read('s.txt', 'at-revision', 'shift_jis', { from: 'second' }))).toEqual([
      '+あい',
      '+うx',
    ]);
    expect(
      signed(await read('s.txt', 'with-working-file', 'shift_jis', { from: 'second' })),
    ).toEqual([' あい', ' うx', '+え']);
    expect(
      signed(await read('untracked.txt', 'changes', 'shift_jis', { untracked: true })),
    ).toEqual(['+あ']);
  });

  it('is read whole when it is larger than one of git’s chunks', async () => {
    const diff = await read(BIG, 'at-revision', 'shift_jis', { from: 'second' });
    expect(diff.truncated).toBe(false);
    expect(signed(diff)).toEqual(Array.from({ length: 300 }, () => `+${'あ'.repeat(400)}`));
  });

  it('shows a character cut at the end of the file as U+FFFD and loses no line', async () => {
    const diff = await read('cut.txt', 'at-revision', 'shift_jis', { from: 'second' });
    expect(signed(diff)).toEqual(['+a', '+�']);
    expect(diff.newLacksFinalNewline).toBe(true);
  });
});

describe('utf-8, passed through', () => {
  it('keeps a byte-order mark of an untracked file and of a file at a revision', async () => {
    const untracked = await read('untracked-bom.txt', 'changes', 'utf-8', { untracked: true });
    expect(signed(untracked)).toEqual(['+﻿b']);
    const committed = await read('bom.txt', 'at-revision', 'utf-8', { from: 'first' });
    expect(signed(committed)).toEqual(['+﻿a']);
  });
});

describe('the bound, counted in UTF-8 bytes', () => {
  it('shows an untracked windows-1252 file truncated sooner than its size on the disk says', async () => {
    // 2600 lines of 400 `é` and a line feed: 1 042 600 bytes on the disk, under FILE_DIFF_BYTE_LIMIT,
    // and 801 bytes a line once converted, so the parser's bound is reached at the 1 309th line.
    const line = [...Array.from({ length: 400 }, () => 0xe9), 0x0a];
    put('long.txt', Uint8Array.from(Array.from({ length: 2600 }, () => line).flat()));
    const converted = await read('long.txt', 'changes', 'windows-1252', { untracked: true });
    const unconverted = await read('long.txt', 'changes', 'utf-8', { untracked: true });
    const rows = (diff: FileDiff): number => diff.hunks.flatMap((hunk) => hunk.lines).length;
    expect([converted.truncated, rows(converted)]).toEqual([true, 1309]);
    expect(unconverted.truncated).toBe(false);
    expect(rows(unconverted)).toBe(2600);
  });
});
