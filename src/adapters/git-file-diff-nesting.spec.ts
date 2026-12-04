import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { DiffHunk, FileDiff, FileDiffRequest, Result } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A file that a commit replaces by a folder of the same name, or a folder by a
 * file, and the uncommitted changes that do the same (E04-M02-FIX-06, REVIEW-04
 * B-04): the reply for the file holds that file's lines alone, never the lines of
 * the folder's files, under the settings git reads a pathspec by. Where every
 * pathspec is literal (`GIT_LITERAL_PATHSPECS`) the folder's files cannot be left
 * out, and the reply is a refusal that names the path. The rename of a file into
 * a folder of its own name, and the reverse, stay the rename.
 *
 * Every case runs on one scratch repository this suite builds and removes.
 */

const reader = createGitRepositoryReader();

let scratch = '';
let repository = '';
const at = new Map<string, string>();

/** Run git in the scratch repository as a person with an identity, and answer what it printed. */
function git(...args: string[]): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
  return execFileSync('git', ['-C', repository, ...identity, ...options, ...args], {
    encoding: 'utf8',
  }).trim();
}

/** Commit everything, and remember the commit as `name`. */
function commitAs(name: string): void {
  git('add', '--all');
  git('commit', '--quiet', '-m', name);
  at.set(name, git('rev-parse', 'HEAD'));
}

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-nesting-'));
  repository = join(scratch, 'repository');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  writeFileSync(join(repository, 'x'), 'was a file\n');
  commitAs('file');
  // The file x is replaced by the folder x holding a.txt.
  rmSync(join(repository, 'x'));
  mkdirSync(join(repository, 'x'));
  writeFileSync(join(repository, 'x', 'a.txt'), 'inside\n');
  commitAs('folder');
  // And the folder by a file again.
  rmSync(join(repository, 'x'), { recursive: true });
  writeFileSync(join(repository, 'x'), 'a file again\n');
  commitAs('file again');
  // The file moved into the folder of its name, and back.
  git('mv', 'x', 'moved');
  mkdirSync(join(repository, 'x'));
  git('mv', 'moved', 'x/a.txt');
  commitAs('moved in');
  git('mv', 'x/a.txt', 'moved');
  rmSync(join(repository, 'x'), { recursive: true });
  git('mv', 'moved', 'x');
  commitAs('moved out');
  // A file named like a pattern, replaced by a folder of that name, with a file the pattern matches beside it.
  writeFileSync(join(repository, 'br[x].txt'), 'bracket\n');
  writeFileSync(join(repository, 'brx.txt'), 'beside\n');
  commitAs('bracket');
  rmSync(join(repository, 'br[x].txt'));
  mkdirSync(join(repository, 'br[x].txt', 'd'), { recursive: true });
  writeFileSync(join(repository, 'br[x].txt', 'd', 'n.txt'), 'below\n');
  writeFileSync(join(repository, 'brx.txt'), 'beside, changed\n');
  commitAs('bracket folder');
  // The uncommitted changes: HEAD's file x removed, and x/a.txt staged.
  rmSync(join(repository, 'x'));
  mkdirSync(join(repository, 'x'));
  writeFileSync(join(repository, 'x', 'a.txt'), 'staged inside\n');
  git('add', '--all');
});

afterAll(() => {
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

/** What git is told to hold folders against a file, which no pathspec can leave out. */
function refused(path: string): Result<FileDiff> {
  const message = `\`${path}\` is a folder on one side of the diff, and GIT_LITERAL_PATHSPECS leaves no way to read the file apart from it.`;
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** Run `work` with `variables` set in this process's environment, and restore it whatever happens. */
async function under<T>(variables: Record<string, string>, work: () => Promise<T>): Promise<T> {
  const saved = new Map(Object.keys(variables).map((name) => [name, process.env[name]]));
  Object.assign(process.env, variables);
  try {
    return await work();
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) {
        Reflect.deleteProperty(process.env, name);
      } else {
        process.env[name] = value;
      }
    }
  }
}

/** What `work` answers, and how many git processes it started, counted from `GIT_TRACE2_EVENT`. */
async function traced<T>(work: () => Promise<T>): Promise<[T, number]> {
  const trace = join(scratch, `trace-${String(Math.random()).slice(2)}.json`);
  writeFileSync(trace, '');
  const answer = await under({ GIT_TRACE2_EVENT: trace }, work);
  const starts = readFileSync(trace, 'utf8')
    .split('\n')
    .filter((line) => line.includes('"event":"start"'));
  return [answer, starts.length];
}

/** The diff of one file at the commit `name`, or at the uncommitted changes, through the adapter. */
function read(
  name: string | null,
  path: string,
  oldPath: string | null = null,
): Promise<Result<FileDiff>> {
  const request: FileDiffRequest = {
    target: name === null ? { kind: 'uncommitted' } : { kind: 'commit', hash: at.get(name) ?? '' },
    path,
    oldPath,
    untracked: false,
    compare: 'changes',
    encoding: 'utf-8' as const,
  };
  return reader.readFileDiff({ ...request, repositoryPath: repository });
}

/** The settings that change how git reads a pathspec, and the plain run. */
const ENVIRONMENTS: readonly (readonly [string, Record<string, string>])[] = [
  ['no setting', {}],
  ['GIT_GLOB_PATHSPECS', { GIT_GLOB_PATHSPECS: '1' }],
  ['GIT_NOGLOB_PATHSPECS', { GIT_NOGLOB_PATHSPECS: '1' }],
  ['GIT_ICASE_PATHSPECS', { GIT_ICASE_PATHSPECS: '1' }],
];

const LITERAL = { GIT_LITERAL_PATHSPECS: '1' };

describe.each(ENVIRONMENTS)(
  'a file and a folder of the same name, under %s',
  (_name, variables) => {
    it('answers a file replaced by a folder with the removed lines of the file alone', async () => {
      const hunks = [hunk([1, 1, 0, 0], '-was a file')];
      expect(await under(variables, () => read('folder', 'x'))).toEqual(success('x', { hunks }));
    });

    it('answers a folder replaced by a file with the added lines of the file alone', async () => {
      const hunks = [hunk([0, 0, 1, 1], '+a file again')];
      expect(await under(variables, () => read('file again', 'x'))).toEqual(
        success('x', { hunks }),
      );
    });

    it('answers the uncommitted changes of a file replaced by a folder with its removed lines alone', async () => {
      const hunks = [hunk([1, 1, 0, 0], '-a file again')];
      expect(await under(variables, () => read(null, 'x'))).toEqual(success('x', { hunks }));
    });

    it('answers a file named like a pattern, replaced by a folder, with its removed line alone', async () => {
      const hunks = [hunk([1, 1, 0, 0], '-bracket')];
      const reply = success('br[x].txt', { hunks });
      expect(await under(variables, () => read('bracket folder', 'br[x].txt'))).toEqual(reply);
    });

    it('answers a file moved into the folder of its name, and back, as the rename', async () => {
      const into = success('x/a.txt', { oldPath: 'x' });
      expect(await under(variables, () => read('moved in', 'x/a.txt', 'x'))).toEqual(into);
      const out = success('x', { oldPath: 'x/a.txt' });
      expect(await under(variables, () => read('moved out', 'x', 'x/a.txt'))).toEqual(out);
    });
  },
);

describe('a file and a folder of the same name, under GIT_LITERAL_PATHSPECS', () => {
  it('refuses the file of each of the three, naming it, and never answers the folder’s lines', async () => {
    expect(await under(LITERAL, () => read('folder', 'x'))).toEqual(refused('x'));
    expect(await under(LITERAL, () => read('file again', 'x'))).toEqual(refused('x'));
    expect(await under(LITERAL, () => read(null, 'x'))).toEqual(refused('x'));
    const bracket = await under(LITERAL, () => read('bracket folder', 'br[x].txt'));
    expect(bracket).toEqual(refused('br[x].txt'));
  });

  it('answers a file moved into the folder of its name, and back, as the rename', async () => {
    const into = success('x/a.txt', { oldPath: 'x' });
    expect(await under(LITERAL, () => read('moved in', 'x/a.txt', 'x'))).toEqual(into);
    const out = success('x', { oldPath: 'x/a.txt' });
    expect(await under(LITERAL, () => read('moved out', 'x', 'x/a.txt'))).toEqual(out);
  });

  it('asks git for the kind of each path on each side, and for the diff only when none is a folder', async () => {
    // rev-parse, then one `git cat-file -t` for each path and side.
    expect(await traced(() => under(LITERAL, () => read('folder', 'x')))).toEqual([
      refused('x'),
      3,
    ]);
    // The same, then the diff: a plain file of the commit is not a folder on either side.
    const [plain, plainCount] = await traced(() => under(LITERAL, () => read('folder', 'x/a.txt')));
    expect(plain.ok && plain.value.hunks).toEqual([hunk([0, 0, 1, 1], '+inside')]);
    expect(plainCount).toBe(4);
    // And with neither setting, the pathspecs do the work and nothing more is asked.
    expect((await traced(() => read('folder', 'x')))[1]).toBe(2);
  });
});
