import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  renameSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { DetailsTarget, Result } from '../contracts/index';
import type { FilePlace } from '../ports/repository-reader';

import { PARSING_CONFIGURATION, topLevelArguments } from './git-commands';
import { createGitRepositoryReader } from './git-repository-reader';
import {
  every,
  head,
  pageOutcome,
  quiet,
  readsOf,
  slashed,
  neighbour,
  ofItsOwn,
} from './git-reading.spec-support';
import type { Scratch } from './git-reading.spec-support';
import { checkedReader, digestOf } from './git-trust';

/**
 * Where a changed file is (E04-M01-S10), read through the adapter from a
 * repository this suite builds and then changes in its working tree, each answer
 * compared with a literal and with the top level git itself prints, and each
 * request's git processes counted from git's own trace as `git-details.spec.ts`
 * counts the details read.
 *
 * The repository: one commit holding `keep.txt`, `moved.txt`, `gone.txt` and
 * `dir/inner.txt`; then, in the working tree, `moved.txt` is renamed with
 * `git mv` to `dir/renamed.txt`, `gone.txt` is deleted, and `loose.txt` is
 * written and never added.
 */

const reader = createGitRepositoryReader();
let scratch = '';
let repository = '';
let commit = '';

const git = (...args: string[]): string =>
  execFileSync(
    'git',
    ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-C', repository, ...args],
    { encoding: 'utf8' },
  ).trim();

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-place-'));
  repository = join(scratch, 'repo');
  mkdirSync(join(repository, 'dir'), { recursive: true });
  execFileSync('git', ['init', '--quiet', repository]);
  for (const name of ['keep.txt', 'moved.txt', 'gone.txt', 'dir/inner.txt']) {
    writeFileSync(join(repository, name), `${name} has some lines\nof its own\nto be found\n`);
  }
  git('add', '--', '.');
  git('commit', '--quiet', '-m', 'one');
  commit = git('rev-parse', 'HEAD');
  git('mv', 'moved.txt', 'dir/renamed.txt');
  rmSync(join(repository, 'gone.txt'));
  writeFileSync(join(repository, 'loose.txt'), 'never added\n');
  expect((await reader.describe()).ok).toBe(true);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

const COMMIT: DetailsTarget = { kind: 'commit', hash: '' };
const target = (): DetailsTarget => ({ ...COMMIT, hash: commit });

/** Run `work` with `GIT_TRACE2_EVENT` set to a file, and say which git commands it started. */
async function started<T>(work: () => Promise<T>): Promise<{ result: T; commands: string[] }> {
  const trace = join(scratch, `trace-${String(Date.now())}-${String(Math.random()).slice(2)}.json`);
  writeFileSync(trace, '');
  const saved = process.env['GIT_TRACE2_EVENT'];
  process.env['GIT_TRACE2_EVENT'] = trace;
  let result: T;
  try {
    result = await work();
  } finally {
    if (saved === undefined) {
      Reflect.deleteProperty(process.env, 'GIT_TRACE2_EVENT');
    } else {
      process.env['GIT_TRACE2_EVENT'] = saved;
    }
  }
  const commands = readFileSync(trace, 'utf8')
    .split('\n')
    .filter((line) => line.includes('"event":"start"'))
    .map((line) => {
      const argv = (JSON.parse(line) as { argv?: string[] }).argv ?? [];
      const at = argv.findIndex((word) => word === 'rev-parse' || word === 'diff');
      return argv[at] ?? '';
    });
  return { result, commands };
}

/** Ask, and return the reply with the commands the ask started. */
async function ask(
  path: string,
  follow: boolean,
  what: unknown = target(),
  repositoryPath = repository,
): Promise<{ reply: Result<FilePlace>; commands: string[] }> {
  const { result, commands } = await started(() =>
    reader.readFilePlace({ repositoryPath, target: what as DetailsTarget, path, follow }),
  );
  return { reply: result, commands };
}

describe('the top level', () => {
  it('is asked with the whole configuration ahead of its git command, as every list of the adapter is', () => {
    const args = topLevelArguments('repository');
    const at = args.findIndex((_, place) =>
      PARSING_CONFIGURATION.every((word, offset) => args[place + offset] === word),
    );
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at + PARSING_CONFIGURATION.length).toBeLessThanOrEqual(args.indexOf('rev-parse'));
  });

  it('is the one git prints, for the root and for a folder inside it', async () => {
    const top = git('rev-parse', '--show-toplevel');
    const root = await ask('keep.txt', false);
    expect(root.reply).toEqual({ ok: true, value: { top, path: 'keep.txt' } });
    const inside = await ask('keep.txt', false, target(), join(repository, 'dir'));
    expect(inside.reply).toEqual({ ok: true, value: { top, path: 'keep.txt' } });
  });

  it('costs one git process without following, for a commit and for the uncommitted changes', async () => {
    expect((await ask('keep.txt', false)).commands).toEqual(['rev-parse']);
    expect((await ask('keep.txt', false, { kind: 'uncommitted' })).commands).toEqual(['rev-parse']);
  });

  it('fails with an error of git in a folder that is no repository', async () => {
    const { reply, commands } = await ask('a.txt', false, target(), scratch);
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
    expect(commands).toEqual(['rev-parse']);
  });
});

describe('following the file of a commit', () => {
  it('gives a file the working tree renamed its new path, with the diff as the second process', async () => {
    const { reply, commands } = await ask('moved.txt', true);
    expect(reply).toMatchObject({ ok: true, value: { path: 'dir/renamed.txt' } });
    expect(commands).toEqual(['rev-parse', 'diff']);
  });

  it('says a file the working tree deleted is gone', async () => {
    const { reply } = await ask('gone.txt', true);
    expect(reply).toMatchObject({ ok: true, value: { path: null } });
  });

  it('leaves an unchanged file, and one inside a folder, where it is', async () => {
    expect((await ask('keep.txt', true)).reply).toMatchObject({ value: { path: 'keep.txt' } });
    expect((await ask('dir/inner.txt', true)).reply).toMatchObject({
      value: { path: 'dir/inner.txt' },
    });
  });

  it('does not follow a rename it was not asked to', async () => {
    const { reply, commands } = await ask('moved.txt', false);
    expect(reply).toMatchObject({ ok: true, value: { path: 'moved.txt' } });
    expect(commands).toEqual(['rev-parse']);
  });

  it('starts no diff for the uncommitted changes, whose paths are those of the working tree', async () => {
    const { reply, commands } = await ask('loose.txt', true, { kind: 'uncommitted' });
    expect(reply).toMatchObject({ ok: true, value: { path: 'loose.txt' } });
    expect(commands).toEqual(['rev-parse']);
  });
});

describe('a request that names no target', () => {
  it('is refused without starting a git process', async () => {
    for (const what of [{ kind: 'commit', hash: '--output=x' }, null, 'HEAD', { kind: 'x' }]) {
      const { reply, commands } = await ask('keep.txt', true, what);
      expect(reply, JSON.stringify(what)).toMatchObject({
        ok: false,
        kind: FailureKind.BadRequest,
      });
      expect(commands).toEqual([]);
    }
  });

  it('fails with an error of git for a commit the repository does not have', async () => {
    const { reply, commands } = await ask('keep.txt', true, {
      kind: 'commit',
      hash: 'a'.repeat(40),
    });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
    expect(commands).toEqual(['rev-parse', 'diff']);
  });
});

/** A scratch of its own, and the reader that asks, for the cases below. */
let made: Scratch;
const accepted = new Map<string, string>();
const asking = checkedReader(createGitRepositoryReader(), (path) => accepted.get(path));

const windows = process.platform === 'win32';

/** Ordinary repositories, each answering the folder to open. */
const ORDINARY: [string, () => string][] = [
  ['a plain clone', (): string => clone('cloned', quiet(made, 'origin-of-clone')[0])],
  [
    'a folder of a clone',
    (): string => folderOf(clone('cloned-twice', quiet(made, 'origin-twice')[0])),
  ],
  [
    'a linked worktree',
    (): string => {
      const [where] = quiet(made, 'main-of-linked');
      made.git(where, 'worktree', 'add', '--quiet', join(made.folder, 'the-linked'));
      return join(made.folder, 'the-linked');
    },
  ],
  ['a submodule', (): string => submodule('holder')],
  ['a folder of a submodule', (): string => folderOf(submodule('holder-twice'))],
  [
    'what `git lfs install --local` writes',
    (): string => {
      const [where] = quiet(made, 'large');
      made.git(where, 'config', 'filter.lfs.clean', 'git-lfs clean -- %f');
      made.git(where, 'config', 'filter.lfs.smudge', 'git-lfs smudge -- %f');
      made.git(where, 'config', 'filter.lfs.process', 'git-lfs filter-process');
      return where;
    },
  ],
  [
    'relative, absolute and conditional includes of ordinary settings',
    (): string => {
      const [where] = quiet(made, 'including');
      const absolute = join(made.folder, 'ordinary.gitconfig');
      for (const file of [absolute, join(where, '.git', 'more'), join(made.folder, 'other')]) {
        made.git(where, 'config', '--file', file, 'user.name', 'b');
      }
      made.git(where, 'config', 'include.path', 'more');
      made.git(where, 'config', '--add', 'include.path', slashed(absolute));
      made.git(where, 'config', 'includeIf.gitdir:**.path', '../../other');
      made.git(where, 'config', 'includeIf.onbranch:main.path', 'more');
      return where;
    },
  ],
  [
    '`--separate-git-dir`',
    (): string => {
      const [where] = quiet(made, 'separate');
      made.git(where, 'init', '--quiet', `--separate-git-dir=${join(made.folder, 'the-store')}`);
      return where;
    },
  ],
];

if (!windows) {
  ORDINARY.push(
    [
      'a `.git` that is a link to a folder elsewhere',
      (): string => {
        const [where] = quiet(made, 'git-elsewhere');
        renameSync(join(where, '.git'), join(made.folder, 'elsewhere.git'));
        symlinkSync('../elsewhere.git', join(where, '.git'));
        return where;
      },
    ],
    [
      'a `.git/config` that is a link to another repository’s',
      (): string => {
        const [other] = quiet(made, 'config-lender');
        const [where] = quiet(made, 'config-borrower');
        rmSync(join(where, '.git', 'config'));
        symlinkSync(join(other, '.git', 'config'), join(where, '.git', 'config'));
        return where;
      },
    ],
  );
}

function clone(name: string, origin: string): string {
  made.git(made.folder, 'clone', '--quiet', origin, name);
  return join(made.folder, name);
}

function folderOf(where: string): string {
  mkdirSync(join(where, 'sub'));
  return join(where, 'sub');
}

function submodule(name: string): string {
  const [where] = quiet(made, name);
  const [origin] = quiet(made, `${name}-module`);
  made.git(where, '-c', 'protocol.file.allow=always', 'submodule', 'add', origin, 'module');
  return join(where, 'module');
}

describe('an ordinary repository', () => {
  ofItsOwn((scratched) => (made = scratched));

  it.each(ORDINARY)('is not asked about, and every read reads it: %s', async (_name, make) => {
    const opened = make();
    const hash = head(made, opened);
    made.clear();
    expect(await pageOutcome(asking, opened)).toBe('read');
    // The file is as committed, which the uncommitted changes answer as no change.
    const { answers } = every(made, asking, 'read');
    expect(await readsOf(made, asking, opened, hash)).toEqual({
      answers: { ...answers, uncommitted: 'bad-request' },
      ran: false,
    });
  });
});

if (!windows) {
  describe('`core.worktree` naming another repository', () => {
    ofItsOwn((scratched) => (made = scratched));

    it('is asked about, its top level not being read, and has no read made there once answered', async () => {
      const [where, hash] = quiet(made, 'pointing');
      const other = neighbour(made, 'pointed-at', where);
      made.git(where, 'config', 'core.worktree', other);
      const message = await pageOutcome(asking, where);
      expect(message).toBe(`core.worktree = ${other}`);
      accepted.set(where, digestOf(message));
      made.clear();
      expect(await readsOf(made, asking, where, hash)).toEqual(
        every(made, asking, FailureKind.GitFailed),
      );
    });
  });
}
