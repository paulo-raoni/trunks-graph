import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * The bound of a file's diff on a scratch repository whose one file changes all of
 * its 200 000 lines (E04-M02-S04, scope 5): the reply holds the line bound's lines
 * and says it is truncated, git is left to finish with its output past the bound dropped, and no git
 * process of the read is left running. An untracked file past the byte bound is
 * read only up to it.
 */

const reader = createGitRepositoryReader();

let scratch = '';
let repository = '';
let hash = '';

/** `count` lines, each naming its number and `what`. */
const lines = (count: number, what: string): string =>
  Array.from({ length: count }, (_, at) => `line ${String(at)} of the ${what} file\n`).join('');

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-bound-'));
  repository = join(scratch, 'repository');
  const git = (...args: string[]): string =>
    execFileSync(
      'git',
      [
        '-C',
        repository,
        '-c',
        'user.name=Scratch',
        '-c',
        'user.email=s@fixture.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { encoding: 'utf8' },
    ).trim();
  execFileSync('git', ['init', '--quiet', repository]);
  writeFileSync(join(repository, 'big.txt'), lines(200_000, 'old'));
  git('add', '--', 'big.txt');
  git('commit', '--quiet', '-m', 'old');
  writeFileSync(join(repository, 'big.txt'), lines(200_000, 'new, changed,'));
  git('commit', '--quiet', '--all', '-m', 'new');
  hash = git('rev-parse', 'HEAD');
  writeFileSync(join(repository, 'wide.txt'), `${'w'.repeat(1000)}\n`.repeat(2100));
  expect((await reader.describe()).ok).toBe(true);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

/** The command lines of every process running now that name `marker`. */
function runningWith(marker: string): string[] {
  const listed =
    process.platform === 'win32'
      ? execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            'Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }',
          ],
          { encoding: 'utf8', maxBuffer: 1 << 26 },
        )
      : execFileSync('ps', ['-eo', 'args'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return listed
    .split(/\r?\n/)
    .filter((line) => line.includes(marker) && !line.includes('Get-CimInstance'));
}

/** What these requests share: no old path, the changes, and the default encoding. */
const PLAIN = { oldPath: null, compare: 'changes', encoding: 'utf-8' } as const;

describe('a diff past the bound', () => {
  it('holds the line bound’s lines, says it is truncated, and leaves no git of the read running', async () => {
    const reply = await reader.readFileDiff({
      repositoryPath: repository,
      target: { kind: 'commit', hash },
      path: 'big.txt',
      untracked: false,
      ...PLAIN,
    });
    if (!reply.ok) {
      throw new Error(reply.message);
    }
    const [first] = reply.value.hunks;
    expect(reply.value).toMatchObject({
      binary: false,
      truncated: true,
      newLacksFinalNewline: false,
    });
    expect(reply.value.hunks).toHaveLength(1);
    expect(first).toMatchObject({
      oldStart: 1,
      oldLines: FILE_DIFF_LINE_LIMIT,
      newStart: 1,
      newLines: 0,
    });
    expect(first?.lines).toHaveLength(FILE_DIFF_LINE_LIMIT);
    expect(first?.lines.at(-1)).toEqual({
      kind: 'removed',
      text: `line ${String(FILE_DIFF_LINE_LIMIT - 1)} of the old file`,
    });
    expect(runningWith(basename(scratch))).toEqual([]);
  });

  it('reads an untracked file only up to the byte bound, its last line in progress dropped', async () => {
    const reply = await reader.readFileDiff({
      repositoryPath: repository,
      target: { kind: 'uncommitted' },
      path: 'wide.txt',
      untracked: true,
      ...PLAIN,
    });
    const held = Math.floor(FILE_DIFF_BYTE_LIMIT / 1001);
    expect(reply.ok && reply.value.truncated).toBe(true);
    expect(reply.ok && reply.value.hunks.map((one) => [one.newLines, one.lines.length])).toEqual([
      [held, held],
    ]);
  });
});
