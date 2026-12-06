import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { FileDiff, FileDiffRequest, Result } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A user's configuration and environment change neither the shape of what is
 * parsed nor which file is read (E04-M02-S04, scope 3): every setting below is
 * held to change what a plain `git diff` prints of a file, and to leave every
 * reply of the adapter as it is without it.
 *
 * Every run of this suite has the system file switched off and an empty global
 * file, so the settings are each case's alone, given the way a user's own would be
 * (`GIT_CONFIG_COUNT` and its pairs, which git reads after the files), or as an
 * environment variable the adapter's git inherits (`readingEnvironment` of
 * `./git-process.ts`). The repository is a scratch one, opened by its folder
 * `sub`.
 */

const reader = createGitRepositoryReader();

let scratch = '';
let top = '';
let sub = '';
let clean: Record<string, string> = {};
const commits: string[] = [];

/** The empty tree's object name, which the two commits a submodule points at are made of. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** Run git in the scratch repository, and answer what it printed. */
function git(args: readonly string[], cwd = top): string {
  const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
  return execFileSync('git', ['-C', cwd, ...identity, '-c', 'commit.gpgsign=false', ...args], {
    encoding: 'utf8',
  });
}

/** Lines 1 to 40, with the ones `changed` names upper-cased. */
const counted = (changed: readonly number[]): string =>
  Array.from({ length: 40 }, (_, at) =>
    changed.includes(at + 1) ? `LINE ${String(at + 1)}` : `line ${String(at + 1)}`,
  ).join('\n');

/** Write every file of one commit and commit it. */
function commitFiles(files: Record<string, string>, name: string): void {
  for (const [path, text] of Object.entries(files)) {
    writeFileSync(join(top, ...path.split('/')), text);
  }
  git(['add', '--', ...Object.keys(files)]);
  git(['commit', '--quiet', '-m', name]);
  commits.push(git(['rev-parse', 'HEAD']).trim());
}

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-configuration-'));
  const empty = join(scratch, 'empty.gitconfig');
  writeFileSync(empty, '');
  clean = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: empty };
  Object.assign(process.env, clean);
  top = join(scratch, 'repository');
  sub = join(top, 'sub');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', top]);
  mkdirSync(sub);
  const modules = ['s1', 's2'].map((name) => git(['commit-tree', EMPTY_TREE, '-m', name]).trim());
  git(['update-index', '--add', '--cacheinfo', `160000,${modules[0] ?? ''},module`]);
  const first = {
    'sub/in.txt': 'in\n',
    'out.txt': 'out\n',
    'blank.txt': 'a\n\nb\n',
    'many.txt': `${counted([])}\n`,
  };
  const names = {
    'br[x].txt': 'q\n',
    'brx.txt': 'x\n',
    'x.up': 'up\n',
    'old.txt': 'one\ntwo\nthree\nfour\n',
  };
  commitFiles({ ...first, ...names, '.gitattributes': '*.up diff=up\n' }, 'first');
  git(['rm', '--quiet', '--', 'old.txt']);
  git(['update-index', '--cacheinfo', `160000,${modules[1] ?? ''},module`]);
  const second = {
    'sub/in.txt': 'in\nin two\n',
    'out.txt': 'out\nout two\n',
    'blank.txt': 'a\n\nB\n',
  };
  const more = {
    'many.txt': `${counted([5, 15])}\n`,
    'br[x].txt': 'Q\n',
    'brx.txt': 'X\n',
    'x.up': 'UP\n',
  };
  commitFiles({ ...second, ...more, 'new.txt': 'one\ntwo\nTHREE\nfour\n' }, 'second');
  writeFileSync(join(top, 'out.txt'), 'out\nout two\nout three\n');
  expect((await reader.describe()).ok).toBe(true);
});

afterAll(() => {
  for (const name of Object.keys(clean)) {
    Reflect.deleteProperty(process.env, name);
  }
  rmSync(scratch, { recursive: true, force: true });
});

/** Run `work` with `variables` set in this process's environment, and restore it whatever happens. */
async function under<T>(variables: Record<string, string>, work: () => Promise<T> | T): Promise<T> {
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

/** Settings given as a user's own, by `GIT_CONFIG_COUNT` and its pairs. */
function settings(...pairs: (readonly [string, string])[]): Record<string, string> {
  const variables: Record<string, string> = { GIT_CONFIG_COUNT: String(pairs.length) };
  pairs.forEach(([key, value], at) => {
    variables[`GIT_CONFIG_KEY_${String(at)}`] = key;
    variables[`GIT_CONFIG_VALUE_${String(at)}`] = value;
  });
  return variables;
}

/** Every request read under each setting: the second commit's files and an uncommitted one, from `sub`. */
function requests(): (Partial<FileDiffRequest> & Pick<FileDiffRequest, 'path'>)[] {
  const target = { kind: 'commit', hash: commits[1] ?? '' } as const;
  return [
    ...['sub/in.txt', 'out.txt', 'blank.txt', 'many.txt', 'br[x].txt', 'x.up', 'module'].map(
      (path) => ({ target, path }),
    ),
    { target, path: 'new.txt', oldPath: 'old.txt' },
    { target: { kind: 'uncommitted' } as const, path: 'out.txt' },
  ];
}

/** Every reply of {@link requests}, read through the adapter from `sub`. */
async function replies(): Promise<Result<FileDiff>[]> {
  const read: Result<FileDiff>[] = [];
  for (const request of requests()) {
    const query = {
      target: { kind: 'uncommitted' } as const,
      oldPath: null,
      untracked: false,
      compare: 'changes' as const,
      encoding: 'utf-8' as const,
      ...request,
    };
    read.push(await reader.readFileDiff({ ...query, repositoryPath: sub }));
  }
  return read;
}

/** Each setting, and a plain `git diff` from `sub` it is held to change. */
const CASES: readonly (readonly [string, Record<string, string>, readonly string[]])[] = [
  [
    'diff.external',
    settings(['diff.external', 'echo external']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/out.txt'],
  ],
  [
    'diff.noprefix',
    settings(['diff.noprefix', 'true']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/out.txt'],
  ],
  [
    'diff.mnemonicPrefix',
    settings(['diff.mnemonicPrefix', 'true']),
    ['diff', 'HEAD', '--', ':/out.txt'],
  ],
  [
    'diff.srcPrefix',
    settings(['diff.srcPrefix', 'X/'], ['diff.dstPrefix', 'Y/']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/out.txt'],
  ],
  [
    'diff.relative',
    settings(['diff.relative', 'true']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':(top,literal)out.txt'],
  ],
  [
    'diff.suppressBlankEmpty',
    settings(['diff.suppressBlankEmpty', 'true']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/blank.txt'],
  ],
  ['diff.context', settings(['diff.context', '0']), ['diff', 'HEAD~1', 'HEAD', '--', ':/many.txt']],
  [
    'diff.interHunkContext',
    settings(['diff.interHunkContext', '10']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/many.txt'],
  ],
  [
    'a textconv driver',
    settings(['diff.up.textconv', 'sed s/^/X/']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/x.up'],
  ],
  [
    'diff.submodule',
    settings(['diff.submodule', 'log']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/module'],
  ],
  ['color.diff', settings(['color.diff', 'always']), ['diff', 'HEAD~1', 'HEAD', '--', ':/out.txt']],
  ['color.ui', settings(['color.ui', 'always']), ['diff', 'HEAD~1', 'HEAD', '--', ':/out.txt']],
  [
    'diff.renames',
    settings(['diff.renames', 'false']),
    ['diff', 'HEAD~1', 'HEAD', '--', ':/old.txt', ':/new.txt'],
  ],
  [
    'GIT_LITERAL_PATHSPECS',
    { GIT_LITERAL_PATHSPECS: '1' },
    ['diff', 'HEAD~1', 'HEAD', '--', ':(top,literal)out.txt'],
  ],
  ['GIT_GLOB_PATHSPECS', { GIT_GLOB_PATHSPECS: '1' }, ['diff', 'HEAD~1', 'HEAD', '--', ':/*.txt']],
  [
    'GIT_ICASE_PATHSPECS',
    { GIT_ICASE_PATHSPECS: '1' },
    ['diff', 'HEAD~1', 'HEAD', '--', ':/OUT.txt'],
  ],
];

describe('a setting that changes what git prints of a file', () => {
  it.each(CASES)('%s changes a plain git diff', async (_name, variables, witness) => {
    const plain = git(witness, sub);
    expect(await under(variables, () => git(witness, sub))).not.toBe(plain);
  });

  it.each(CASES)('%s leaves every reply as it is without it', async (name, variables) => {
    const without = await replies();
    expect(
      without.every((reply) => reply.ok && (reply.value.hunks.length > 0 || reply.value.binary)),
      name,
    ).toBe(true);
    expect(await under(variables, replies)).toEqual(without);
  });
});

describe('a setting this read does not override', () => {
  it('GIT_DIFF_OPTS widens the context, whatever -U3 asks', async () => {
    const target = { kind: 'commit', hash: commits[1] ?? '' } as const;
    const query = {
      target,
      path: 'many.txt',
      oldPath: null,
      compare: 'changes' as const,
      encoding: 'utf-8' as const,
      untracked: false,
      repositoryPath: sub,
    };
    const plain = await reader.readFileDiff(query);
    const wide = await under({ GIT_DIFF_OPTS: '--unified=10' }, () => reader.readFileDiff(query));
    expect(plain.ok && plain.value.hunks.map((one) => one.lines.length)).toEqual([8, 8]);
    expect(wide.ok && wide.value.hunks.map((one) => one.lines.length)).toEqual([27]);
  });
});
