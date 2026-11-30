import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { FileDiff, FileDiffRequest, Result } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A file moved into a folder of its own name, or out of it, in a commit that also
 * changes other files below that folder (E04-M02-FIX-07, REVIEW-05 B-05): the
 * reply for the pair holds the rename alone, never a line of another file. The
 * other files are listed and left out by name; where every pathspec is literal
 * (`GIT_LITERAL_PATHSPECS`) none can be left out, and the reply is a refusal. A
 * pair that would need more names than one command line holds is refused as well,
 * and so is a pair whose sibling is named like a path of the request but for its
 * case.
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

/** The names of `count` files below `x`, each of fifty-one characters of three bytes and a few more. */
function wideNames(count: number): string[] {
  return Array.from(
    { length: count },
    (_, number) => `${String(number).padStart(4, '0')}-${'字'.repeat(51)}.txt`,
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
  // The same move into the folder, with 250 files beside it, whose names do not fit one command line;
  // with 600, whose listing is longer than a command line holds; and with 170 whose names are of
  // three-byte characters: a listing over 28 000 bytes, of which the part read would fit one line.
  for (const [name, names] of [
    ['many', longNames(250)],
    ['huge', longNames(600)],
    ['wide', wideNames(170)],
  ] as const) {
    moveIn();
    writeSiblings(names);
    commitAs(name);
    moveOut();
    commitAs(`${name} back`);
  }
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
  const plumbing = (...args: string[]): string =>
    execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8', env: environment }).trim();
  plumbing('read-tree', at.get('file') ?? '');
  plumbing('rm', '--cached', '--quiet', 'x');
  plumbing('update-index', '--add', '--cacheinfo', `100644,${lower},x/a.txt`);
  plumbing('update-index', '--add', '--cacheinfo', `100644,${upper},x/A.txt`);
  const tree = plumbing('write-tree');
  const parent = at.get('file') ?? '';
  at.set('case', plumbing('commit-tree', tree, '-p', parent, '-m', 'case'));
  // The uncommitted changes: HEAD's file x removed, x/a.txt and x/b.txt staged.
  moveIn();
  writeFileSync(join(repository, 'x', 'b.txt'), 'another staged file\n');
  git('add', '--all');
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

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

/** What the adapter answers for a pair it cannot read apart from the files beside it. */
function refused(path: string, reason: string): Result<FileDiff> {
  const message = `\`${path}\` shares a folder with other changed files, and ${reason}`;
  return { ok: false, kind: FailureKind.BadRequest, message };
}

const NO_WAY = 'GIT_LITERAL_PATHSPECS leaves no way to read it apart from them.';
const TOO_MANY = 'there are more than one command line can leave out.';
const BY_CASE = 'one is named like it but for its case, which no pathspec leaves out alone.';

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
];

const LITERAL = { GIT_LITERAL_PATHSPECS: '1' };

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
  },
);

describe('a rename into or out of a folder of its name, under GIT_LITERAL_PATHSPECS', () => {
  it('refuses the move into the folder and the move out of it, naming the path, when files changed beside it', async () => {
    expect(await under(LITERAL, () => read('into', 'x/a.txt', 'x'))).toEqual(
      refused('x/a.txt', NO_WAY),
    );
    expect(await under(LITERAL, () => read('out', 'x', 'x/a.txt'))).toEqual(refused('x', NO_WAY));
  });

  it('refuses the uncommitted move with a file staged beside it', async () => {
    expect(await under(LITERAL, () => read(null, 'x/a.txt', 'x'))).toEqual(
      refused('x/a.txt', NO_WAY),
    );
  });

  it('still answers the move with nothing changed beside it as the rename', async () => {
    expect(await under(LITERAL, () => read('bare in', 'x/a.txt', 'x'))).toEqual(
      success('x/a.txt', 'x'),
    );
    expect(await under(LITERAL, () => read('bare out', 'x', 'x/a.txt'))).toEqual(
      success('x', 'x/a.txt'),
    );
  });
});

describe('a rename into or out of a folder of its name, for what one command line holds', () => {
  it('refuses the move beside 250 files whose names pass the line, and 600 or 170 wide ones whose listing does', async () => {
    expect(await read('many', 'x/a.txt', 'x')).toEqual(refused('x/a.txt', TOO_MANY));
    expect(await read('huge', 'x/a.txt', 'x')).toEqual(refused('x/a.txt', TOO_MANY));
    expect(await read('wide', 'x/a.txt', 'x')).toEqual(refused('x/a.txt', TOO_MANY));
  });

  it('refuses the move beside a file named like it but for its case, whatever the setting', async () => {
    const reply = refused('x/a.txt', BY_CASE);
    expect(await read('case', 'x/a.txt', 'x')).toEqual(reply);
    expect(await under({ GIT_ICASE_PATHSPECS: '1' }, () => read('case', 'x/a.txt', 'x'))).toEqual(
      reply,
    );
  });
});

describe('the git processes of a rename into or out of a folder of its name', () => {
  it('starts rev-parse, the listing of the folder and the diff', async () => {
    const [reply, count] = await traced(() => read('into', 'x/a.txt', 'x'));
    expect(reply).toEqual(success('x/a.txt', 'x'));
    expect(count).toBe(3);
  });

  it('starts, under GIT_LITERAL_PATHSPECS, the kind of each path on each side as well', async () => {
    // rev-parse, one cat-file for each of two paths and two sides, the listing, the diff.
    const [bare, bareCount] = await traced(() =>
      under(LITERAL, () => read('bare in', 'x/a.txt', 'x')),
    );
    expect(bare).toEqual(success('x/a.txt', 'x'));
    expect(bareCount).toBe(7);
    // The same, with no diff: files beside it are refused after the listing.
    const [beside, besideCount] = await traced(() =>
      under(LITERAL, () => read('into', 'x/a.txt', 'x')),
    );
    expect(beside).toEqual(refused('x/a.txt', NO_WAY));
    expect(besideCount).toBe(6);
  });
});
