import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { DiffLine, FileDiff, FileDiffRequest, Result } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A file moved into a folder of its own name, or out of it, in a commit or in the
 * uncommitted changes that also move another file below that folder
 * (E04-M02-FIX-08, REVIEW-06 B-06): the reply is the diff of the pair the list of
 * changed files names, its lines asserted one by one, and never a line of the other
 * file. Over the request's two pathspecs git paired the old path with the other
 * file instead, which was more like it; the pair is now read as two files.
 *
 * Each shape is built in a scratch repository this suite makes and removes.
 */

const reader = createGitRepositoryReader();

const LINES = Array.from({ length: 20 }, (_, index) => index + 1);

let scratch = '';
const repositories = new Map<string, string>();
const commits = new Map<string, string>();

/** Run git in `repository` as a person with an identity, and answer what it printed. */
function git(repository: string, ...args: string[]): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
  return execFileSync('git', ['-C', repository, ...identity, ...options, ...args], {
    encoding: 'utf8',
  }).trim();
}

/** Write `lines` as the file `name` of `repository`, making the folders it lies in. */
function write(repository: string, name: string, lines: readonly string[]): void {
  const file = join(repository, ...name.split('/'));
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
}

/** Move the file `from` to `to`, making the folders `to` lies in. */
function move(repository: string, from: string, to: string): void {
  const target = join(repository, ...to.split('/'));
  mkdirSync(dirname(target), { recursive: true });
  renameSync(join(repository, ...from.split('/')), target);
}

/** The lines `from` to `to` of a file whose line number `n` is `text(n)`. */
const numbered = (text: (n: number) => string, from = 1, to = 20): string[] =>
  LINES.filter((n) => n >= from && n <= to).map(text);

/** A repository holding `files`, committed as `first`, with `change` applied after it and staged. */
function build(name: string, files: Record<string, string[]>, change: (r: string) => void): string {
  const repository = join(scratch, name);
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  for (const [file, lines] of Object.entries(files)) {
    write(repository, file, lines);
  }
  git(repository, 'add', '--all');
  git(repository, 'commit', '--quiet', '-m', 'first');
  change(repository);
  git(repository, 'add', '--all');
  repositories.set(name, repository);
  return repository;
}

/** The first shape: `x` moved into `x/a.txt` with its lines 13 to 20 changed, `w` into `x/b.txt` unchanged. */
const INTO_FILES = {
  x: numbered((n) => `shared line number ${String(n)} of the original file`),
  w: [
    ...numbered((n) => `shared line number ${String(n)} of the original file`, 1, 16),
    ...numbered((n) => `w own line ${String(n)}`, 17, 20),
  ],
};
function moveInto(repository: string): void {
  const edited = [
    ...numbered((n) => `shared line number ${String(n)} of the original file`, 1, 12),
    ...numbered((n) => `a edited line ${String(n)}`, 13, 20),
  ];
  rmSync(join(repository, 'x'));
  write(repository, 'x/a.txt', edited);
  move(repository, 'w', 'x/b.txt');
}

/** The second shape: `x/a.txt` moved out to the file `x`, `x/b.txt` to `y` unchanged. */
const OUT_FILES = {
  'x/a.txt': numbered((n) => `shared line number ${String(n)} of the folder's files`),
  'x/b.txt': [
    ...numbered((n) => `shared line number ${String(n)} of the folder's files`, 1, 16),
    ...numbered((n) => `b own line ${String(n)}`, 17, 20),
  ],
};
function moveOut(repository: string): void {
  move(repository, 'x/b.txt', 'y');
  rmSync(join(repository, 'x'), { recursive: true });
  write(repository, 'x', [
    ...numbered((n) => `shared line number ${String(n)} of the folder's files`, 1, 12),
    ...numbered((n) => `x edited line ${String(n)}`, 13, 16),
    ...numbered((n) => `b own line ${String(n)}`, 17, 20),
  ]);
}

/** Two folders, one inside the other, with a file of the inner one changed in the commit. */
const FOLDER_FILES = { 'x/a/f.txt': ['one'], 'x/g.txt': ['g'] };
function editFolder(repository: string): void {
  write(repository, 'x/a/f.txt', ['two']);
}

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-moves-'));
  for (const [name, files, change] of [
    ['into', INTO_FILES, moveInto],
    ['out', OUT_FILES, moveOut],
    ['into staged', INTO_FILES, moveInto],
    ['out staged', OUT_FILES, moveOut],
    ['into edited', INTO_FILES, moveInto],
    ['folders', FOLDER_FILES, editFolder],
  ] as const) {
    const repository = build(name, files, change);
    if (!name.endsWith('staged') && !name.endsWith('edited')) {
      git(repository, 'commit', '--quiet', '-m', 'second');
      commits.set(name, git(repository, 'rev-parse', 'HEAD'));
    }
  }
  // Unstaged edits on top of the staged move.
  appendFileSync(join(repositories.get('into edited') ?? '', 'x', 'a.txt'), 'unstaged tail\n');
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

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

/** The names `git cat-file` was asked for while `work` ran, from the `argv` of `GIT_TRACE2_EVENT`'s start events. */
async function kindsAsked(work: () => Promise<unknown>): Promise<string[]> {
  const trace = join(scratch, `kinds-${String(Math.random()).slice(2)}.json`);
  writeFileSync(trace, '');
  await under({ GIT_TRACE2_EVENT: trace, GIT_LITERAL_PATHSPECS: '1' }, work);
  return readFileSync(trace, 'utf8')
    .split('\n')
    .filter((line) => line.includes('"event":"start"'))
    .map((line) => (JSON.parse(line) as { argv: string[] }).argv)
    .filter((argv) => argv.includes('cat-file'))
    .map((argv) => argv.at(-1) ?? '');
}

/** The diff of one file at the commit of a repository, or at its uncommitted changes, through the adapter. */
function read(name: string, path: string, oldPath: string | null): Promise<Result<FileDiff>> {
  const hash = commits.get(name);
  const request: FileDiffRequest = {
    target: hash === undefined ? { kind: 'uncommitted' } : { kind: 'commit', hash },
    path,
    oldPath,
    untracked: false,
    compare: 'changes',
    encoding: 'utf-8' as const,
  };
  return reader.readFileDiff({ ...request, repositoryPath: repositories.get(name) ?? '' });
}

/** The lines of the hunk both shapes read: three of context, eight removed, eight added. */
function hunkLines(context: string, removed: string, added: (n: number) => string): DiffLine[] {
  const at = (n: number): string => context.replace('#', String(n));
  return [
    ...[10, 11, 12].map((n) => ({ kind: 'context' as const, text: at(n) })),
    ...LINES.slice(12).map((n) => ({
      kind: 'removed' as const,
      text: removed.replace('#', String(n)),
    })),
    ...LINES.slice(12).map((n) => ({ kind: 'added' as const, text: added(n) })),
  ];
}

/** The reply for the move of `oldPath` to `path` that changed lines 13 to 20 of it, with `lines` in the hunk. */
function changed(path: string, oldPath: string, lines: readonly DiffLine[]): Result<FileDiff> {
  const hunk = { oldStart: 10, oldLines: 11, newStart: 10, newLines: 11, lines };
  return {
    ok: true,
    value: {
      path,
      oldPath,
      binary: false,
      hunks: [hunk],
      oldLacksFinalNewline: false,
      newLacksFinalNewline: false,
      truncated: false,
    },
  };
}

const INTO_REPLY = changed(
  'x/a.txt',
  'x',
  hunkLines(
    'shared line number # of the original file',
    'shared line number # of the original file',
    (n) => `a edited line ${String(n)}`,
  ),
);

const OUT_REPLY = changed(
  'x',
  'x/a.txt',
  hunkLines(
    "shared line number # of the folder's files",
    "shared line number # of the folder's files",
    (n) => (n <= 16 ? `x edited line ${String(n)}` : `b own line ${String(n)}`),
  ),
);

/** The settings that change how git reads a pathspec, and the plain run. */
const ENVIRONMENTS: readonly (readonly [string, Record<string, string>])[] = [
  ['no setting', {}],
  ['GIT_GLOB_PATHSPECS', { GIT_GLOB_PATHSPECS: '1' }],
  ['GIT_NOGLOB_PATHSPECS', { GIT_NOGLOB_PATHSPECS: '1' }],
  ['GIT_ICASE_PATHSPECS', { GIT_ICASE_PATHSPECS: '1' }],
  ['GIT_LITERAL_PATHSPECS', { GIT_LITERAL_PATHSPECS: '1' }],
];

describe.each(ENVIRONMENTS)('a commit that moves two files, under %s', (_name, variables) => {
  it('answers the move into the folder with the diff of x to x/a.txt, and nothing of x/b.txt', async () => {
    expect(await under(variables, () => read('into', 'x/a.txt', 'x'))).toEqual(INTO_REPLY);
  });

  it('answers the move out of the folder with the diff of x/a.txt to x, and nothing of x/b.txt', async () => {
    expect(await under(variables, () => read('out', 'x', 'x/a.txt'))).toEqual(OUT_REPLY);
  });
});

describe.each(ENVIRONMENTS)(
  'the uncommitted moves of two files, both staged, under %s',
  (_name, variables) => {
    it('answers the move into the folder with the diff of x to x/a.txt, and nothing of x/b.txt', async () => {
      expect(await under(variables, () => read('into staged', 'x/a.txt', 'x'))).toEqual(INTO_REPLY);
    });

    it('answers the move out of the folder with the diff of x/a.txt to x, and nothing of x/b.txt', async () => {
      expect(await under(variables, () => read('out staged', 'x', 'x/a.txt'))).toEqual(OUT_REPLY);
    });
  },
);

describe.each(ENVIRONMENTS)(
  'a moved file with an edit that is not staged, under %s',
  (_name, variables) => {
    it('refuses the move, naming the file, and answers no line of another', async () => {
      const reply = await under(variables, () => read('into edited', 'x/a.txt', 'x'));
      expect(reply.ok).toBe(false);
      expect(reply.ok ? '' : reply.kind).toBe(FailureKind.BadRequest);
      expect(reply.ok ? '' : reply.message).toContain('x/a.txt');
    });
  },
);

describe('the moves read from the index', () => {
  it('refuses a move whose new side is not in the index, naming the paths', async () => {
    const reply = await read('into staged', 'x/missing.txt', 'x');
    expect(reply.ok).toBe(false);
    expect(reply.ok ? '' : reply.kind).toBe(FailureKind.BadRequest);
  });
});

describe('the names the index is asked for', () => {
  it('names the stage of a file of the index, so that no path is read as a stage (B-08)', async () => {
    const asked = await kindsAsked(() => read('into staged', 'x/b.txt', 'w'));
    expect(asked.filter((name) => name.startsWith(':')).sort()).toEqual([':0:w', ':0:x/b.txt']);
  });
});

describe('the git processes of a pair', () => {
  it('starts three for the pair of a commit, one of whose paths lies below the other: place, kind of the old side, diff', async () => {
    const [committed, count] = await traced(() => read('into', 'x/a.txt', 'x'));
    expect(committed).toEqual(INTO_REPLY);
    expect(count).toBe(3);
    // The uncommitted changes ask once more whether the file differs from the index.
    const [staged, counted] = await traced(() => read('into staged', 'x/a.txt', 'x'));
    expect(staged).toEqual(INTO_REPLY);
    expect(counted).toBe(4);
  });

  it('starts two for a pair neither of whose paths lies below the other, as at its base', async () => {
    const [reply, count] = await traced(() => read('out', 'y', 'x/b.txt'));
    expect(reply.ok).toBe(true);
    expect(count).toBe(2);
  });

  it('starts six under GIT_LITERAL_PATHSPECS for that pair: place, the kind of two paths on two sides, diff', async () => {
    const literal = { GIT_LITERAL_PATHSPECS: '1' };
    const [reply, count] = await traced(() => under(literal, () => read('out', 'y', 'x/b.txt')));
    expect(reply.ok).toBe(true);
    expect(count).toBe(6);
  });

  it('refuses an old path that is a folder, whether the new path is a file or a folder', async () => {
    for (const [name, path] of [
      ['out', 'x/a.txt'],
      ['folders', 'x/a'],
    ] as const) {
      const folder = await read(name, path, 'x');
      expect(folder.ok, name).toBe(false);
      expect(folder.ok ? '' : folder.kind, name).toBe(FailureKind.BadRequest);
    }
  });
});
