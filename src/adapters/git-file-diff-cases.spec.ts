import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { DiffHunk, FileDiff, FileDiffRequest, Result } from '../contracts/index';

import { fixtureAt, gitLines, gitSays } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * The outcomes of a file's diff that the `details` fixture does not hold, each on
 * a scratch repository this suite builds and removes, or on the `stashes` fixture:
 * a submodule, a file that became a link, a mode change, an empty file, a stash's
 * untracked file, a repository with no commit, and the untracked files the disk is
 * read for. Each reply is asserted whole.
 */

const reader = createGitRepositoryReader();

let scratch = '';
let repository = '';
let outside = '';
const at = new Map<string, string>();

/** Run git in the scratch repository as a person with an identity, and answer what it printed. */
function git(...args: string[]): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
  return execFileSync('git', ['-C', repository, ...identity, ...options, ...args], {
    encoding: 'utf8',
  }).trim();
}

/** Commit everything staged, and remember the commit as `name`. */
function commitAs(name: string): void {
  git('commit', '--quiet', '--allow-empty', '-m', name);
  at.set(name, git('rev-parse', 'HEAD'));
}

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-cases-'));
  repository = join(scratch, 'repository');
  outside = join(scratch, 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'secret.txt'), 'outside the repository\n');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  writeFileSync(join(repository, 'tl.txt'), 'x\ny\n');
  writeFileSync(join(repository, 'mode.txt'), 'm\n');
  git('add', '--', 'tl.txt', 'mode.txt');
  const [one, two] = ['s1', 's2'].map((message) =>
    git('commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', message),
  );
  git('update-index', '--add', '--cacheinfo', `160000,${one ?? ''},module`);
  commitAs('first');
  git('update-index', '--cacheinfo', `160000,${two ?? ''},module`);
  const link = execFileSync('git', ['-C', repository, 'hash-object', '-w', '--stdin'], {
    input: 'target.txt',
    encoding: 'utf8',
  }).trim();
  git('update-index', '--cacheinfo', `120000,${link},tl.txt`);
  git('update-index', '--chmod=+x', 'mode.txt');
  writeFileSync(join(repository, 'empty.txt'), '');
  git('add', '--', 'empty.txt');
  commitAs('second');
  git('reset', '--quiet', '--hard');
  expect((await reader.describe()).ok).toBe(true);
});

afterAll(() => {
  rmSync(join(repository, 'link'), { recursive: false, force: true });
  rmSync(scratch, { recursive: true, force: true });
});

const KINDS: Record<string, 'context' | 'removed' | 'added'> = {
  ' ': 'context',
  '-': 'removed',
  '+': 'added',
};

function hunk(
  [oldStart = 0, oldLines = 0, newStart = 0, newLines = 0]: number[],
  ...lines: string[]
): DiffHunk {
  const read = lines.map((line) => ({
    kind: KINDS[line.charAt(0)] ?? 'context',
    text: line.slice(1),
  }));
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

/**
 * What `work` answers, and how many git processes it started, counted by git as
 * `git-file-diff.spec.ts` counts them, from the `start` events of `GIT_TRACE2_EVENT`.
 */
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

function refused(message: string): Result<FileDiff> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** The diff of one file, read through the adapter. */
function read(
  request: Partial<FileDiffRequest> & Pick<FileDiffRequest, 'path'>,
  repositoryPath = repository,
): Promise<Result<FileDiff>> {
  const query = {
    target: { kind: 'uncommitted' } as const,
    oldPath: null,
    untracked: false,
    compare: 'changes' as const,
    encoding: 'utf-8' as const,
    ...request,
  };
  return reader.readFileDiff({ ...query, repositoryPath });
}

const second = (): FileDiffRequest['target'] => ({ kind: 'commit', hash: at.get('second') ?? '' });

describe('a submodule, a link, a mode change and an empty file', () => {
  it('reads a submodule’s change as git’s short form, a line for each commit', async () => {
    const [one, two] = ['first', 'second'].map((name) =>
      gitSays(repository, ['rev-parse', `${at.get(name) ?? ''}:module`]).trim(),
    );
    const hunks = [
      hunk([1, 1, 1, 1], `-Subproject commit ${one ?? ''}`, `+Subproject commit ${two ?? ''}`),
    ];
    expect(await read({ target: second(), path: 'module' })).toEqual(success('module', { hunks }));
  });

  it('reads a file that became a link as its deletion, then the link’s addition', async () => {
    const hunks = [hunk([1, 2, 0, 0], '-x', '-y'), hunk([0, 0, 1, 1], '+target.txt')];
    const reply = success('tl.txt', { hunks, newLacksFinalNewline: true });
    expect(await read({ target: second(), path: 'tl.txt' })).toEqual(reply);
  });

  it('reads a mode change and an empty file added as a section with no hunk', async () => {
    for (const path of ['mode.txt', 'empty.txt']) {
      expect(await read({ target: second(), path }), path).toEqual(success(path, {}));
    }
  });
});

describe('an untracked file of the working tree', () => {
  it('is refused when it is not there, is not a file, or leads out through a junction', async () => {
    mkdirSync(join(repository, 'folder'));
    if (process.platform === 'win32') {
      execFileSync('cmd', ['/c', 'mklink', '/J', join(repository, 'link'), outside]);
    } else {
      symlinkSync(outside, join(repository, 'link'), 'dir');
    }
    for (const [path, says] of [
      ['gone.txt', 'is not in the working tree.'],
      ['folder', 'is not a file of the working tree.'],
      ['link/secret.txt', "leads out of the repository's working tree."],
    ] as const) {
      expect(await read({ path, untracked: true }), path).toEqual(refused(`\`${path}\` ${says}`));
    }
  });

  it('is binary with a NUL among its first bytes, and keeps its carriage returns', async () => {
    writeFileSync(join(repository, 'binary.dat'), Uint8Array.from([0x61, 0, 0x0a]));
    writeFileSync(join(repository, 'crlf.txt'), 'one\r\ntwo\r\nlast');
    expect(await read({ path: 'binary.dat', untracked: true })).toEqual(
      success('binary.dat', { binary: true }),
    );
    const hunks = [hunk([0, 0, 1, 3], '+one\r', '+two\r', '+last')];
    expect(await read({ path: 'crlf.txt', untracked: true })).toEqual(
      success('crlf.txt', { hunks, newLacksFinalNewline: true }),
    );
  });
});

describe('a tracked working file under core.autocrlf', () => {
  it('loses its carriage returns through git’s clean filter, and keeps them without it', async () => {
    writeFileSync(join(repository, 'mode.txt'), 'm\r\nmore\r\n');
    const under = (value: string): Promise<Result<FileDiff>> => {
      process.env['GIT_CONFIG_COUNT'] = '1';
      process.env['GIT_CONFIG_KEY_0'] = 'core.autocrlf';
      process.env['GIT_CONFIG_VALUE_0'] = value;
      return read({ path: 'mode.txt' }).finally(() => {
        for (const name of ['GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0']) {
          Reflect.deleteProperty(process.env, name);
        }
      });
    };
    const cleaned = [hunk([1, 1, 1, 2], ' m', '+more')];
    expect(await under('true')).toEqual(success('mode.txt', { hunks: cleaned }));
    const kept = [hunk([1, 1, 1, 2], '-m', '+m\r', '+more\r')];
    expect(await under('false')).toEqual(success('mode.txt', { hunks: kept }));
    git('checkout', '--', 'mode.txt');
  });
});

describe('a stash’s untracked file, and a repository with no commit', () => {
  it('reads a stash’s untracked file from its third parent, and refuses one with none', async () => {
    const stashes = fixtureAt('stashes');
    const [withFile = '', without = ''] = gitLines(stashes, [
      'rev-parse',
      'stash@{0}',
      'stash@{1}',
    ]);
    const text = gitSays(stashes, ['show', 'stash@{0}^3:untracked.txt'])
      .split('\n')
      .filter((line) => line !== '');
    const request = {
      target: { kind: 'commit', hash: withFile } as const,
      path: 'untracked.txt',
      untracked: true,
    };
    const hunks = [hunk([0, 0, 1, text.length], ...text.map((line) => `+${line}`))];
    expect(await traced(() => read(request, stashes))).toEqual([
      success('untracked.txt', { hunks }),
      2,
    ]);
    const none = { ...request, target: { kind: 'commit', hash: without } as const };
    expect(await traced(() => read(none, stashes))).toEqual([
      refused(`${without} has no third parent, so it holds no untracked file.`),
      1,
    ]);
  });

  it('reads the uncommitted changes of a repository with no commit against the empty tree', async () => {
    const unborn = join(scratch, 'unborn');
    execFileSync('git', ['init', '--quiet', unborn]);
    writeFileSync(join(unborn, 'staged.txt'), 'staged\n');
    execFileSync('git', ['-C', unborn, 'add', '--', 'staged.txt']);
    writeFileSync(join(unborn, 'staged.txt'), 'staged\nand changed after\n');
    const hunks = [hunk([0, 0, 1, 2], '+staged', '+and changed after')];
    expect(await read({ path: 'staged.txt' }, unborn)).toEqual(success('staged.txt', { hunks }));
  });
});
