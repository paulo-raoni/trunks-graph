import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import type { RepositoryReader } from '../ports/index';

import { createGitRepositoryReader } from './git-repository-reader';
import { scratch, slashed, touch } from './git-reading.spec-support';
import type { Scratch } from './git-reading.spec-support';
import { checkedReader, digestOf } from './git-trust';

/**
 * A repository whose own settings name a program, or a file outside its folder, is
 * not read until the person has answered for them (E02-M04-S01): every read of the
 * reader, wherever the setting is written. Which settings those are is held by
 * `src/core/trust/asked-settings.test.ts`.
 */

const inner = createGitRepositoryReader();

let made: Scratch;

beforeAll(() => {
  made = scratch();
});

afterAll(() => {
  made.remove();
});

beforeEach(() => {
  made.clear();
});

const accepted = new Map<string, string>();
const reader = checkedReader(inner, (path) => accepted.get(path));

const page = (
  repositoryPath: string,
  with_: RepositoryReader = reader,
): ReturnType<RepositoryReader['readPage']> => with_.readPage({ repositoryPath, pageSize: 10 });

/** The message of a refusal for the person's answer, or what the read answered instead. */
function asked(result: Result<unknown>): string {
  if (result.ok) {
    return 'read';
  }
  return result.kind === FailureKind.NeedsTrust
    ? result.message
    : `${result.kind} ${result.message}`;
}

/** Give `where` a clean filter for its file `f`, written by `setting` into one of its files. */
function filtered(where: string, setting: (command: string) => void): void {
  setting(made.command);
  mkdirSync(join(where, '.git', 'info'), { recursive: true });
  writeFileSync(join(where, '.git', 'info', 'attributes'), 'f filter=x\n');
  touch(join(where, 'f'));
}

const inConfig =
  (where: string) =>
  (command: string): void => {
    made.git(where, 'config', 'filter.x.clean', command);
  };

type Read = () => Promise<Result<unknown>>;

/** The seven reads of a repository, each as the application asks it. */
function reads(where: string): [string, Read][] {
  const commit = { kind: 'commit', hash: made.git(where, 'rev-parse', 'HEAD') } as const;
  const at = { repositoryPath: where };
  const changes = { ...at, target: { kind: 'uncommitted' } } as const;
  const file = { path: 'f', oldPath: null, untracked: false } as const;
  const shown = { compare: 'changes', encoding: 'utf-8' } as const;
  const output = join(made.folder, 'archive.tar');
  const archive = { ...at, reference: 'refs/heads/main', format: 'tar', output } as const;
  const list: Record<string, Read> = {
    'a page': (): Promise<Result<unknown>> => page(where),
    details: (): Promise<Result<unknown>> => reader.readDetails(changes),
    'a file’s place': (): Promise<Result<unknown>> =>
      reader.readFilePlace({ ...at, target: commit, path: 'f', follow: true }),
    'a file’s diff': (): Promise<Result<unknown>> =>
      reader.readFileDiff({ ...changes, ...file, ...shown }),
    'the diff tool': (): Promise<Result<unknown>> =>
      reader.openDirectoryDiff({ ...at, target: commit }),
    'a tag': (): Promise<Result<unknown>> => reader.readTagDetails({ ...at, name: 'refs/tags/v1' }),
    'an archive': (): Promise<Result<unknown>> => reader.writeArchive(archive),
  };
  return Object.entries(list);
}

describe('a setting added while a repository is open', () => {
  it('refuses each of the seven reads, and none of them runs anything', async () => {
    const where = made.repository('open');
    made.git(where, 'tag', '-a', '-m', 'one', 'v1');
    expect(asked(await page(where))).toBe('read');
    filtered(where, inConfig(where));
    made.git(where, 'status');
    expect(made.ran(), 'git itself runs it').toBe(true);
    made.clear();
    touch(join(where, 'f'));
    const all = reads(where);
    expect(all).toHaveLength(7);
    for (const [name, read] of all) {
      expect(asked(await read()), name).toBe(`filter.x.clean = ${made.command}`);
    }
    expect(made.ran()).toBe(false);
    expect(existsSync(join(made.folder, 'archive.tar'))).toBe(false);
  });
});

describe('an answer', () => {
  it('lets the settings it was given for be read, and no others', async () => {
    const where = made.repository('answered');
    filtered(where, inConfig(where));
    const message = asked(await page(where));
    accepted.set(where, digestOf(message));
    expect(asked(await page(where))).toBe('read');
    made.git(where, 'config', 'filter.x.clean', `${made.command} -`);
    expect(asked(await page(where))).toBe(`filter.x.clean = ${made.command} -`);
  });
});

describe('where the setting is written', () => {
  it('is an included file', async () => {
    const where = made.repository('included');
    filtered(where, (command) => {
      made.git(where, 'config', '--file', join(where, '.git', 'more'), 'filter.x.clean', command);
      made.git(where, 'config', 'include.path', 'more');
    });
    expect(asked(await page(where))).toBe(`filter.x.clean = ${made.command}`);
    expect(made.ran()).toBe(false);
  });

  it('is the worktree’s own file', async () => {
    const where = made.repository('own-file');
    made.git(where, 'config', 'extensions.worktreeConfig', 'true');
    filtered(where, (command) => {
      made.git(where, 'config', '--worktree', 'filter.x.clean', command);
    });
    expect(asked(await page(where))).toBe(`filter.x.clean = ${made.command}`);
    mkdirSync(join(where, 'sub'));
    expect(asked(await page(join(where, 'sub')))).toBe(`filter.x.clean = ${made.command}`);
    expect(made.ran()).toBe(false);
  });

  it('is a linked worktree’s own file', async () => {
    const where = made.repository('main-tree');
    const linked = join(made.folder, 'linked-tree');
    made.git(where, 'worktree', 'add', '--quiet', linked);
    made.git(where, 'config', 'extensions.worktreeConfig', 'true');
    made.git(linked, 'config', '--worktree', 'filter.x.clean', made.command);
    expect(asked(await page(linked))).toBe(`filter.x.clean = ${made.command}`);
    expect(asked(await page(where))).toBe('read');
  });
});

describe('the extension that turns the worktree’s own file on', () => {
  it('is the worktree’s own file, turned off again by an included file git does not go by', async () => {
    const where = made.repository('turned-off');
    const included = join(where, '.git', 'more');
    made.git(where, 'config', 'extensions.worktreeConfig', 'true');
    made.git(where, 'config', '--file', included, 'extensions.worktreeConfig', 'false');
    made.git(where, 'config', 'include.path', 'more');
    filtered(where, (command) => {
      const own = join(where, '.git', 'config.worktree');
      made.git(where, 'config', '--file', own, 'filter.x.clean', command);
    });
    made.git(where, 'status');
    expect(made.ran(), 'git itself runs it').toBe(true);
    made.clear();
    touch(join(where, 'f'));
    expect(asked(await page(where))).toBe(`filter.x.clean = ${made.command}`);
    expect(made.ran()).toBe(false);
  });

  it('leaves a linked worktree opening when the extension is off', async () => {
    const where = made.repository('off');
    const linked = join(made.folder, 'linked-off');
    made.git(where, 'worktree', 'add', '--quiet', linked);
    made.git(where, 'config', 'extensions.worktreeConfig', 'false');
    // A file git does not read while the extension is off.
    const unread = join(where, '.git', 'worktrees', 'linked-off', 'config.worktree');
    writeFileSync(unread, '[diff]\n\ttool = mine\n');
    expect(asked(await page(linked))).toBe('read');
    expect(asked(await page(where))).toBe('read');
  });
});

describe('a setting whose section git reads under a condition', () => {
  it.each([
    ['the remote in the repository, the condition in it too', false],
    ['the remote in an included file, the condition in the repository', true],
  ])('asks for it with %s', async (_name, apart) => {
    const where = made.repository(apart ? 'condition-apart' : 'condition-together');
    const more = join(where, '.git', 'more');
    filtered(where, (command) => {
      made.git(where, 'config', '--file', more, 'filter.x.clean', command);
    });
    const remote = 'https://example.invalid/a.git';
    if (apart) {
      const second = join(where, '.git', 'remote');
      made.git(where, 'config', '--file', second, 'remote.origin.url', remote);
      made.git(where, 'config', 'include.path', 'remote');
    } else {
      made.git(where, 'config', 'remote.origin.url', remote);
    }
    made.git(
      where,
      'config',
      'includeIf.hasconfig:remote.*.url:https://example.invalid/**.path',
      'more',
    );
    expect(asked(await page(where))).toContain(
      '"includeif.hasconfig:remote.*.url:https://example.invalid/**.path" = more',
    );
    expect(made.ran()).toBe(false);
  });
});

describe('a hook the configuration defines', () => {
  it('is asked about by its command', async () => {
    const where = made.repository('defined-hook');
    made.git(where, 'config', 'hook.x.command', made.command);
    expect(asked(await page(where))).toBe(`hook.x.command = ${made.command}`);
    expect(made.ran()).toBe(false);
  });
});

describe('a rewrite of addresses', () => {
  it('is asked about when it would rewrite the address git-lfs is given', async () => {
    const where = made.repository('rewrite');
    made.git(where, 'config', 'url.https://example.invalid/.insteadOf', 'inv');
    expect(asked(await page(where))).toBe('url.https://example.invalid/.insteadof = inv');
    made.git(where, 'config', 'url.https://example.invalid/.insteadOf', 'git@example.invalid:');
    expect(asked(await page(where))).toBe('read');
  });
});

describe('the working tree a repository names', () => {
  it('is quiet where it is the folder that holds `.git`, as a submodule’s is', async () => {
    const where = made.repository('with-module');
    const other = made.repository('module-origin');
    made.git(where, '-c', 'protocol.file.allow=always', 'submodule', 'add', other, 'module');
    expect(made.git(join(where, 'module'), 'config', '--local', 'core.worktree')).toBeTruthy();
    mkdirSync(join(where, 'module', 'sub'));
    expect(asked(await page(join(where, 'module')))).toBe('read');
    expect(asked(await page(join(where, 'module', 'sub')))).toBe('read');
  });

  it('is asked about where it is another folder', async () => {
    const where = made.repository('elsewhere');
    const other = join(made.folder, 'the-other-folder');
    mkdirSync(other);
    made.git(where, 'config', 'core.worktree', slashed(other));
    expect(asked(await page(where))).toBe(`core.worktree = ${slashed(other)}`);
  });
});

describe('a repository whose settings cannot be read', () => {
  it('is not read, and is answered as not a repository where it is none', async () => {
    const where = join(made.folder, 'plain-folder');
    mkdirSync(where);
    const read = await page(where);
    expect(read.ok ? 'read' : read.kind).toBe(FailureKind.NotARepository);
  });

  it('answers what the settings read said where git opens it, and never asks the read', async () => {
    // The extension is off for git and on in an included file, so the worktree's own
    // file is asked for, and git refuses `--worktree` beside a linked worktree.
    const where = made.repository('refused-read');
    made.git(where, 'worktree', 'add', '--quiet', join(made.folder, 'refused-linked'));
    made.git(where, 'config', 'extensions.worktreeConfig', 'false');
    const included = join(where, '.git', 'more');
    made.git(where, 'config', '--file', included, 'extensions.worktreeConfig', 'true');
    made.git(where, 'config', 'include.path', 'more');
    writeFileSync(join(where, '.git', 'config.worktree'), '');
    let pages = 0;
    const counted = checkedReader(
      {
        ...inner,
        readPage: (request) => {
          pages += 1;
          return inner.readPage(request);
        },
      },
      () => undefined,
    );
    const read = await page(where, counted);
    expect(read.ok ? 'read' : read.kind).toBe(FailureKind.GitFailed);
    expect(pages).toBe(0);
  });

  it('is answered as not found where git is not', async () => {
    const without = checkedReader(
      {
        ...inner,
        describe: () =>
          Promise.resolve({ ok: false, kind: FailureKind.GitMissing, message: 'no git' }),
      },
      () => undefined,
    );
    rmSync(join(made.folder, 'archive.tar'), { force: true });
    const read = await page(made.folder, without);
    expect(read.ok ? 'read' : read.kind).toBe(FailureKind.GitMissing);
  });
});

describe('the variable that names one configuration file', () => {
  it('does not keep a repository from being read', async () => {
    const where = made.repository('one-file-only');
    process.env['GIT_CONFIG'] = made.global;
    try {
      expect(asked(await page(where))).toBe('read');
    } finally {
      delete process.env['GIT_CONFIG'];
    }
  });
});
