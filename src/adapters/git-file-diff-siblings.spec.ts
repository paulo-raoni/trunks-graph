import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FILE_DIFF_BYTE_LIMIT } from '../contracts/index';
import type { FileDiff, FileDiffRequest, Result } from '../contracts/index';
import { createFileDiffParser, finishFileDiff } from '../core/parse/index';

import { renameSectionFeed } from './git-file-diff';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A file moved into a folder of its own name, or out of it, in a commit that also
 * changes other files below that folder (E04-M02-FIX-07, REVIEW-05 B-05): the
 * reply for the pair holds the rename alone, never a line of another file, because
 * the parser keeps only the section git prints as a rename. That holds under every
 * setting, `GIT_LITERAL_PATHSPECS` among them, and for files beside it that are
 * many, or named like it in another case, or larger than the byte bound.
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

/** Run git in the scratch repository with an identity and the given environment, for the plumbing commands. */
function plumbing(environment: NodeJS.ProcessEnv, ...args: string[]): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  return execFileSync('git', ['-C', repository, ...identity, ...args], {
    encoding: 'utf8',
    env: environment,
  }).trim();
}

/** Commit everything, and remember the commit as `name`. */
function commitAs(name: string): void {
  git('add', '--all');
  git('commit', '--quiet', '-m', name);
  at.set(name, git('rev-parse', 'HEAD'));
}

/** Move the file `x` to `x/a.txt`, the way a shell would, through a name that is not in the way. */
function moveIn(): void {
  renameSync(join(repository, 'x'), join(repository, 'moving'));
  mkdirSync(join(repository, 'x'));
  renameSync(join(repository, 'moving'), join(repository, 'x', 'a.txt'));
}

/** Move `x/a.txt` to the file `x`, and remove the folder with whatever else is in it. */
function moveOut(): void {
  renameSync(join(repository, 'x', 'a.txt'), join(repository, 'moving'));
  rmSync(join(repository, 'x'), { recursive: true });
  renameSync(join(repository, 'moving'), join(repository, 'x'));
}

/** The names of `count` files below `x`, each sixty characters long. */
function longNames(count: number): string[] {
  return Array.from(
    { length: count },
    (_, number) => `${String(number).padStart(4, '0')}-${'s'.repeat(51)}.txt`,
  );
}

/** Write each of `names` below `x`. */
function writeSiblings(names: readonly string[]): void {
  for (const name of names) {
    writeFileSync(join(repository, 'x', name), `${name}\n`);
  }
}

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-siblings-'));
  repository = join(scratch, 'repository');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  writeFileSync(join(repository, 'x'), 'was a file\n');
  commitAs('file');
  // The file moved into the folder of its name, and back, with nothing else changed.
  moveIn();
  commitAs('bare in');
  moveOut();
  commitAs('bare out');
  // The same move, with two files added in the commit; x/0.txt sorts before x/a.txt, x/b.txt after.
  moveIn();
  writeFileSync(join(repository, 'x', '0.txt'), 'first sibling\n');
  writeFileSync(join(repository, 'x', 'b.txt'), 'another file\n');
  commitAs('into');
  // And the move out of it, with the two removed in the commit.
  moveOut();
  commitAs('out');
  // The same move into the folder, with 600 files beside it, whose names fit no command line.
  moveIn();
  writeSiblings(longNames(600));
  commitAs('many');
  moveOut();
  commitAs('many back');
  // The same move, with a first sibling of more than the byte bound in short lines, and a second
  // of one line, of no end, as long as the bound and more.
  moveIn();
  writeFileSync(join(repository, 'x', '0.txt'), 'big line\n'.repeat(FILE_DIFF_BYTE_LIMIT / 8));
  writeFileSync(join(repository, 'x', 'b.txt'), 'y'.repeat(FILE_DIFF_BYTE_LIMIT + 10));
  commitAs('big');
  moveOut();
  commitAs('big back');
  // A folder holding x/a.txt and x/A.txt, built without a working tree, which this machine's disk may not hold.
  const index = join(scratch, 'index-for-case');
  const lower = execFileSync('git', ['-C', repository, 'hash-object', '-w', '--stdin'], {
    input: 'was a file\n',
    encoding: 'utf8',
  }).trim();
  const upper = execFileSync('git', ['-C', repository, 'hash-object', '-w', '--stdin'], {
    input: 'in another case\n',
    encoding: 'utf8',
  }).trim();
  const environment = { ...process.env, GIT_INDEX_FILE: index };
  plumbing(environment, 'read-tree', at.get('file') ?? '');
  plumbing(environment, 'rm', '--cached', '--quiet', 'x');
  plumbing(environment, 'update-index', '--add', '--cacheinfo', `100644,${lower},x/a.txt`);
  plumbing(environment, 'update-index', '--add', '--cacheinfo', `100644,${upper},x/A.txt`);
  const tree = plumbing(environment, 'write-tree');
  const parent = at.get('file') ?? '';
  at.set('case', plumbing(environment, 'commit-tree', tree, '-p', parent, '-m', 'case'));
  // The uncommitted changes: HEAD's file x removed, x/a.txt and x/b.txt staged.
  moveIn();
  writeFileSync(join(repository, 'x', 'b.txt'), 'another staged file\n');
  git('add', '--all');
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

/** The reply for a rename with no line changed: no hunk, and nothing of any other file. */
function success(path: string, oldPath: string): Result<FileDiff> {
  const value: FileDiff = {
    path,
    oldPath,
    binary: false,
    hunks: [],
    oldLacksFinalNewline: false,
    newLacksFinalNewline: false,
    truncated: false,
  };
  return { ok: true, value };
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
function read(name: string | null, path: string, oldPath: string): Promise<Result<FileDiff>> {
  const request: FileDiffRequest = {
    target: name === null ? { kind: 'uncommitted' } : { kind: 'commit', hash: at.get(name) ?? '' },
    path,
    oldPath,
    untracked: false,
  };
  return reader.readFileDiff({ ...request, repositoryPath: repository });
}

/** The settings that change how git reads a pathspec, and the plain run. */
const ENVIRONMENTS: readonly (readonly [string, Record<string, string>])[] = [
  ['no setting', {}],
  ['GIT_GLOB_PATHSPECS', { GIT_GLOB_PATHSPECS: '1' }],
  ['GIT_NOGLOB_PATHSPECS', { GIT_NOGLOB_PATHSPECS: '1' }],
  ['GIT_ICASE_PATHSPECS', { GIT_ICASE_PATHSPECS: '1' }],
  ['GIT_LITERAL_PATHSPECS', { GIT_LITERAL_PATHSPECS: '1' }],
];

describe.each(ENVIRONMENTS)(
  'a rename into or out of a folder of its name, under %s',
  (_name, variables) => {
    it('answers the move of a file into its folder, with two files added, as the rename alone', async () => {
      expect(await under(variables, () => read('into', 'x/a.txt', 'x'))).toEqual(
        success('x/a.txt', 'x'),
      );
    });

    it('answers the move out of the folder, with two files removed, as the rename alone', async () => {
      expect(await under(variables, () => read('out', 'x', 'x/a.txt'))).toEqual(
        success('x', 'x/a.txt'),
      );
    });

    it('answers the uncommitted move into the folder, with a file staged beside it, as the rename alone', async () => {
      expect(await under(variables, () => read(null, 'x/a.txt', 'x'))).toEqual(
        success('x/a.txt', 'x'),
      );
    });

    it('answers the move with nothing changed beside it as the rename', async () => {
      expect(await under(variables, () => read('bare in', 'x/a.txt', 'x'))).toEqual(
        success('x/a.txt', 'x'),
      );
      expect(await under(variables, () => read('bare out', 'x', 'x/a.txt'))).toEqual(
        success('x', 'x/a.txt'),
      );
    });
  },
);

describe('a rename into or out of a folder of its name, beside many files or large ones', () => {
  it('answers the move beside 600 files, whose names fit no command line, as the rename alone', async () => {
    expect(await read('many', 'x/a.txt', 'x')).toEqual(success('x/a.txt', 'x'));
  });

  it('answers the move beside files of more than the byte bound as the rename, not truncated', async () => {
    expect(await read('big', 'x/a.txt', 'x')).toEqual(success('x/a.txt', 'x'));
    expect(await read('big back', 'x', 'x/a.txt')).toEqual(success('x', 'x/a.txt'));
  });

  it('answers the move beside a file named like it but for its case, whatever the setting', async () => {
    const reply = success('x/a.txt', 'x');
    expect(await read('case', 'x/a.txt', 'x')).toEqual(reply);
    expect(await under({ GIT_ICASE_PATHSPECS: '1' }, () => read('case', 'x/a.txt', 'x'))).toEqual(
      reply,
    );
  });
});

describe('the git processes of a rename into or out of a folder of its name', () => {
  it('starts two, as for any other file: rev-parse and the diff', async () => {
    const [reply, count] = await traced(() => read('into', 'x/a.txt', 'x'));
    expect(reply).toEqual(success('x/a.txt', 'x'));
    expect(count).toBe(2);
  });

  it('starts, under GIT_LITERAL_PATHSPECS, the kind of each path on each side as well', async () => {
    // rev-parse, one cat-file for each of two paths and two sides, the diff.
    const literal = { GIT_LITERAL_PATHSPECS: '1' };
    const [reply, count] = await traced(() => under(literal, () => read('into', 'x/a.txt', 'x')));
    expect(reply).toEqual(success('x/a.txt', 'x'));
    expect(count).toBe(6);
  });
});

describe('the feed that keeps the rename of a patch, in whichever chunks git writes it', () => {
  /** The section of a file added, as git prints it. */
  const added = (name: string, body: string): string =>
    `diff --git a/${name} b/${name}\nnew file mode 100644\nindex 0000000..1111111\n` +
    `--- /dev/null\n+++ b/${name}\n@@ -0,0 +1 @@\n${body}\n`;
  const head = 'diff --git a/x b/x/a.txt\nsimilarity index ';
  const bare = `${head}100%\nrename from x\nrename to x/a.txt\n`;
  const edited =
    `${head}80%\nrename from x\nrename to x/a.txt\nindex 1111111..2222222 100644\n` +
    '--- a/x\n+++ b/x/a.txt\n@@ -1 +1 @@\n-old\n+new\n';
  const big = `+${'q'.repeat(FILE_DIFF_BYTE_LIMIT * 2)}`;

  /** What the parser answers when `patch` is fed through the feed in chunks of `size`. */
  function feedIn(patch: string, size: number): FileDiff | null {
    const parser = createFileDiffParser();
    const feed = renameSectionFeed(parser);
    const bytes = Buffer.from(patch);
    for (let at = 0; at < bytes.length; at += size) {
      feed(bytes.subarray(at, at + size));
    }
    return finishFileDiff(parser, { path: 'x/a.txt', oldPath: 'x' });
  }

  it('holds the rename alone, whatever comes before or after it, even past the byte bound', () => {
    const files = [added('x/0.txt', big), added('x/1', '+rename from y')];
    const patch = `${files.join('')}${edited}${added('x/b.txt', big)}`;
    const lines = [
      { kind: 'removed', text: 'old' },
      { kind: 'added', text: 'new' },
    ];
    for (const size of [1, 5, 11, 12, 13, 64, 65_536]) {
      const diff = feedIn(patch, size);
      expect(diff?.truncated, String(size)).toBe(false);
      expect(diff?.hunks, String(size)).toEqual([
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines },
      ]);
    }
  });

  it('answers no change when no section is a rename, and a rename of no line with no hunk', () => {
    expect(feedIn(added('x/b.txt', '+y'), 7)).toBeNull();
    const patch = `${added('x/0.txt', '+z')}${bare}${added('x/b.txt', '+z')}`;
    expect(feedIn(patch, 3)?.hunks).toEqual([]);
  });
});
