import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind, FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from '../contracts/index';
import type {
  DetailsTarget,
  DiffHunk,
  FileCompare,
  FileDiff,
  FileDiffRequest,
  Result,
} from '../contracts/index';

import { fixtureAt, gitLines } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A file at a revision, and its diff with the working file (E04-M02-S06), read through
 * the adapter against real git: on a scratch repository this suite builds and removes,
 * and on the `stashes` fixture. Each reply is asserted whole, and the cost of each
 * read is counted by git from the `start` events of `GIT_TRACE2_EVENT`, as
 * `git-file-diff.spec.ts` counts them.
 */

const reader = createGitRepositoryReader();

const NOT_A_COMMIT =
  'A file at a revision, or its diff with the working file, is read only for a commit.';

let scratch = '';
let repository = '';
const at = new Map<string, string>();

/** Run git in `where` as a person with an identity, and answer what it printed. */
function gitIn(where: string, ...args: string[]): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
  return execFileSync('git', ['-C', where, ...identity, ...options, ...args], {
    encoding: 'utf8',
  }).trim();
}

const git = (...args: string[]): string => gitIn(repository, ...args);

type Files = Record<string, string | Uint8Array>;

/** Write `files` into the working tree of `where`. */
function putAll(files: Files, where = repository): void {
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(where, name), text);
  }
}

/** Commit everything staged, and remember the commit as `name`. */
function commitAs(name: string): void {
  git('commit', '--quiet', '--allow-empty', '-m', name);
  at.set(name, git('rev-parse', 'HEAD'));
}

/** `count` lines of `width` characters each, every one ending in a line feed. */
const lines = (count: number, width: number): string => `${'x'.repeat(width - 1)}\n`.repeat(count);

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-revision-'));
  repository = join(scratch, 'repository');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  putAll({
    'text.txt': 'one\ntwo\nthree\n',
    'staged.txt': 's1\ns2\ns3\n',
    'same.txt': 'same\n',
    'nolf.txt': 'a\nb',
    'binary.dat': Uint8Array.from([0x61, 0, 0x62, 0x0a]),
    'crlf.txt': 'c1\nc2\n',
    'empty.txt': '',
    'deleted.txt': 'd1\nd2\n',
    'gone.txt': 'g1\n',
    'rename-old.txt': 'r1\nr2\nr3\nr4\n',
    'line-bound.txt': 'short\n',
  });
  git('add', '--', '.');
  // A submodule's entry and a symbolic link, set in the index alone: neither is a file of the folder.
  const link = execFileSync('git', ['-C', repository, 'hash-object', '-w', '--stdin'], {
    input: 'text.txt',
    encoding: 'utf8',
  }).trim();
  const module = git('commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', 's1');
  git('update-index', '--add', '--cacheinfo', `160000,${module},module`);
  git('update-index', '--add', '--cacheinfo', `120000,${link},link`);
  commitAs('first');
  putAll({
    'text.txt': 'one\nTWO\nthree\n',
    'added.txt': 'new\n',
    'line-bound.txt': lines(FILE_DIFF_LINE_LIMIT + 1, 2),
    'byte-bound.txt': lines(1100, 1001),
  });
  git('mv', 'rename-old.txt', 'renamed.txt');
  git('add', '--', '.');
  commitAs('second');
  // The working folder, against HEAD: a staged edit and an unstaged one of one file, and the rest.
  putAll({ 'staged.txt': 's1\nS2 staged\ns3\n' });
  git('add', '--', 'staged.txt');
  putAll({
    'staged.txt': 's1\nS2 staged\ns3\nS4 unstaged\n',
    'text.txt': 'one\nTWO\nthree\nfour in the working folder\n',
    'binary.dat': Uint8Array.from([0x61, 0, 0x63, 0x0a]),
    'crlf.txt': 'c1\r\nc2\r\n',
    'line-bound.txt': lines(FILE_DIFF_LINE_LIMIT + 1, 2).replaceAll('x', 'y'),
    'untracked.txt': 'not in the index\n',
  });
  rmSync(join(repository, 'deleted.txt'));
  git('rm', '--quiet', '--cached', '--', 'gone.txt');
  expect((await read('at-revision', 'text.txt')).ok).toBe(true);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function hunk(
  [oldStart = 0, oldLines = 0, newStart = 0, newLines = 0]: number[],
  ...text: string[]
): DiffHunk {
  const kinds = { ' ': 'context', '-': 'removed', '+': 'added' } as const;
  const read = text.map((one) => ({ kind: kinds[one.charAt(0) as ' '], text: one.slice(1) }));
  return { oldStart, oldLines, newStart, newLines, lines: read };
}

function success(path: string, fields: Partial<FileDiff>): Result<FileDiff> {
  const none = {
    binary: false,
    hunks: [],
    oldLacksFinalNewline: false,
    newLacksFinalNewline: false,
  };
  return { ok: true, value: { path, oldPath: null, ...none, truncated: false, ...fields } };
}

function refused(message: string): Result<FileDiff> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** A file read at a revision: every line an added one, from 1. */
function whole(path: string, text: string[], fields: Partial<FileDiff> = {}): Result<FileDiff> {
  const hunks = [hunk([0, 0, 1, text.length], ...text.map((one) => `+${one}`))];
  return success(path, { hunks, ...fields });
}

/** What `work` answers, and how many git processes it started. */
async function traced<T>(work: () => Promise<T>): Promise<[T, number]> {
  const trace = join(scratch, `trace-${String(Math.random()).slice(2)}.json`);
  writeFileSync(trace, '');
  process.env['GIT_TRACE2_EVENT'] = trace;
  try {
    const answer = await work();
    const starts = readFileSync(trace, 'utf8')
      .split('\n')
      .filter((line) => line.includes('"event":"start"'));
    return [answer, starts.length];
  } finally {
    Reflect.deleteProperty(process.env, 'GIT_TRACE2_EVENT');
  }
}

/** One file read as `compare` says, of the commit `from` unless the request `over` says otherwise. */
function read(
  compare: FileCompare,
  path: string,
  from = 'second',
  over: Partial<FileDiffRequest> = {},
  repositoryPath = repository,
): Promise<Result<FileDiff>> {
  const target: DetailsTarget = { kind: 'commit', hash: at.get(from) ?? '' };
  const request = { target, path, oldPath: null, untracked: false, compare, repositoryPath };
  return reader.readFileDiff({ ...request, encoding: 'utf-8', ...over });
}

const NO_ENTRY = (path: string): string =>
  `The index holds no single entry for \`${path}\`: it is untracked, or in a merge conflict, so git cannot compare it with the working file.`;
const NOT_THERE = (path: string): string => `\`${path}\` is not a file at that commit.`;
const nolf = { newLacksFinalNewline: true };

type Case = [string, FileCompare, string, string, Result<FileDiff>];

const [AT, WITH] = ['at-revision', 'with-working-file'] as const;
const EDITS = hunk([1, 3, 1, 4], ' s1', '-s2', '+S2 staged', ' s3', '+S4 unstaged');
const MOVED = hunk([1, 3, 1, 4], ' one', '-two', '+TWO', ' three', '+four in the working folder');

const CASES: Case[] = [
  ['the commit’s own text', AT, 'text.txt', 'second', whole('text.txt', ['one', 'TWO', 'three'])],
  ['not the parent’s text', AT, 'text.txt', 'first', whole('text.txt', ['one', 'two', 'three'])],
  [
    'a rename at its path',
    AT,
    'renamed.txt',
    'second',
    whole('renamed.txt', ['r1', 'r2', 'r3', 'r4']),
  ],
  ['an added file', AT, 'added.txt', 'second', whole('added.txt', ['new'])],
  ['no final line feed', AT, 'nolf.txt', 'first', whole('nolf.txt', ['a', 'b'], nolf)],
  ['an empty file', AT, 'empty.txt', 'second', success('empty.txt', {})],
  ['a NUL in the first bytes', AT, 'binary.dat', 'second', success('binary.dat', { binary: true })],
  ['a symbolic link’s own text', AT, 'link', 'first', whole('link', ['text.txt'], nolf)],
  ['a path the commit lacks', AT, 'nowhere.txt', 'first', refused(NOT_THERE('nowhere.txt'))],
  ['a submodule’s entry', AT, 'module', 'first', refused(NOT_THERE('module'))],
  [
    'a staged and an unstaged edit',
    WITH,
    'staged.txt',
    'second',
    success('staged.txt', { hunks: [EDITS] }),
  ],
  [
    'the commit named, not its parent',
    WITH,
    'text.txt',
    'first',
    success('text.txt', { hunks: [MOVED] }),
  ],
  ['the working file the commit’s', WITH, 'same.txt', 'second', success('same.txt', {})],
  ['an added file, unchanged', WITH, 'added.txt', 'second', success('added.txt', {})],
  ['a rename at its path, unchanged', WITH, 'renamed.txt', 'second', success('renamed.txt', {})],
  ['two binary files', WITH, 'binary.dat', 'second', success('binary.dat', { binary: true })],
  [
    'a deleted file the index holds',
    WITH,
    'deleted.txt',
    'first',
    success('deleted.txt', { hunks: [hunk([1, 2, 0, 0], '-d1', '-d2')] }),
  ],
  [
    'a file untracked in the folder',
    WITH,
    'untracked.txt',
    'second',
    refused(NO_ENTRY('untracked.txt')),
  ],
  ['a file let go of, on the disk', WITH, 'gone.txt', 'second', refused(NO_ENTRY('gone.txt'))],
];

describe('a file at a revision, and a file’s diff with the working file', () => {
  it.each(CASES)('answers for %s', async (_name, compare, path, from, expected) => {
    expect(await read(compare, path, from)).toEqual(expected);
  });

  it('costs two git processes at a revision, and three against the working file', async () => {
    expect((await traced(() => read('at-revision', 'text.txt')))[1]).toBe(2);
    expect((await traced(() => read('with-working-file', 'staged.txt')))[1]).toBe(3);
  });

  it('answers a diff with no hunk for a working file that differs only by returns under core.autocrlf', async () => {
    const [count, key, value] = [
      'GIT_CONFIG_COUNT',
      'GIT_CONFIG_KEY_0',
      'GIT_CONFIG_VALUE_0',
    ] as const;
    [process.env[count], process.env[key], process.env[value]] = ['1', 'core.autocrlf', 'true'];
    try {
      expect(await read('with-working-file', 'crlf.txt')).toEqual(success('crlf.txt', {}));
    } finally {
      for (const name of [count, key, value]) {
        Reflect.deleteProperty(process.env, name);
      }
    }
  });

  it('keeps to the line bound and to the byte bound, and says it was cut', async () => {
    const held = (reply: Result<FileDiff>): [boolean, number] =>
      reply.ok
        ? [reply.value.truncated, reply.value.hunks.flatMap((one) => one.lines).length]
        : [false, -1];
    const bytes = Math.floor(FILE_DIFF_BYTE_LIMIT / 1001);
    expect(held(await read('at-revision', 'line-bound.txt'))).toEqual([true, FILE_DIFF_LINE_LIMIT]);
    expect(held(await read('at-revision', 'byte-bound.txt'))).toEqual([true, bytes]);
    expect(held(await read('with-working-file', 'line-bound.txt'))).toEqual([
      true,
      FILE_DIFF_LINE_LIMIT,
    ]);
  });
});

describe('a file in a merge conflict, and a path in neither the index nor the folder', () => {
  it('is refused with the working file when the index holds it only at stages 1 to 3', async () => {
    const merging = join(scratch, 'merging');
    execFileSync('git', ['init', '--quiet', '--initial-branch=main', merging]);
    const edit = (text: string, message: string): void => {
      putAll({ 'c.txt': text }, merging);
      gitIn(merging, 'add', '--', 'c.txt');
      gitIn(merging, 'commit', '--quiet', '-m', message);
    };
    edit('base', 'base');
    gitIn(merging, 'switch', '--quiet', '-c', 'side');
    edit('side', 'side');
    gitIn(merging, 'switch', '--quiet', 'main');
    edit('main', 'main');
    expect(() => gitIn(merging, 'merge', '--quiet', 'side')).toThrow();
    const hash = gitIn(merging, 'rev-parse', 'HEAD');
    const over = { target: { kind: 'commit', hash } as const };
    expect(await read('with-working-file', 'c.txt', 'second', over, merging)).toEqual(
      refused(NO_ENTRY('c.txt')),
    );
  });

  it('is left to git, which shows the file as deleted, when the disk holds none either', async () => {
    rmSync(join(repository, 'gone.txt'));
    expect(await read('with-working-file', 'gone.txt', 'first')).toEqual(
      success('gone.txt', { hunks: [hunk([1, 1, 0, 0], '-g1')] }),
    );
  });
});

describe('a request for a target that is not a commit', () => {
  it('is refused with the one sentence, after the one git process that finds the place', async () => {
    for (const compare of ['at-revision', 'with-working-file'] as const) {
      for (const untracked of [false, true]) {
        const over = { target: { kind: 'uncommitted' } as const, untracked };
        const reply = await traced(() => read(compare, 'text.txt', 'second', over));
        expect(reply, `${compare} ${String(untracked)}`).toEqual([refused(NOT_A_COMMIT), 1]);
      }
    }
  });
});

describe('a stash’s untracked file', () => {
  const stashes = fixtureAt('stashes');
  const [withFile = ''] = gitLines(stashes, ['rev-parse', 'stash@{0}']);
  const over = { target: { kind: 'commit', hash: withFile } as const, untracked: true };
  const text = gitLines(stashes, ['show', 'stash@{0}^3:untracked.txt']);

  it('is read at its revision from the stash’s third parent, in two git processes', async () => {
    const reply = await traced(() => read('at-revision', 'untracked.txt', 'second', over, stashes));
    expect(reply).toEqual([whole('untracked.txt', text), 2]);
  });

  it('is compared with the working file from its third parent too', async () => {
    const removed = [hunk([1, text.length, 0, 0], ...text.map((one) => `-${one}`))];
    expect(await read('with-working-file', 'untracked.txt', 'second', over, stashes)).toEqual(
      success('untracked.txt', { hunks: removed }),
    );
  });
});
