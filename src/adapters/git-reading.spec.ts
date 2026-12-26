import { execFile } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';

import {
  directoryDiffArgs,
  directoryDiffCheckArgs,
  fileDiffArgs,
  fileUnstagedArgs,
  statusArgs,
  uncommittedDiffArgs,
} from './git-commands';
import { runGit } from './git-process';
import { listener, scratch, slashed, touch } from './git-reading.spec-support';
import type { Scratch } from './git-reading.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * What no read runs or reaches, whatever the repository's own files say
 * (E02-M04-S01): the reader as it is, with no question asked of anyone. The
 * settings that are asked about are `./git-trust.spec.ts`'s.
 */

const reader = createGitRepositoryReader();

const run = promisify(execFile);

let made: Scratch;
let executable = '';

beforeAll(async () => {
  made = scratch();
  const found = await reader.describe();
  if (!found.ok) {
    throw new Error(found.message);
  }
  executable = found.value.program;
});

afterAll(() => {
  made.remove();
});

beforeEach(() => {
  made.clear();
});

const page = (repositoryPath: string): ReturnType<typeof reader.readPage> =>
  reader.readPage({ repositoryPath, pageSize: 10 });

describe('a file-system monitor the repository names', () => {
  it('is not run by a page read', async () => {
    const where = made.repository('monitor');
    made.git(where, 'config', 'core.fsmonitor', made.command);
    made.git(where, 'status');
    expect(made.ran(), 'git itself runs it').toBe(true);
    made.clear();
    expect((await page(where)).ok).toBe(true);
    expect(made.ran()).toBe(false);
  });
});

describe('a hook in the repository’s hooks folder', () => {
  it('is not run by the directory diff', async () => {
    const where = made.repository('hooked');
    writeFileSync(join(where, 'f'), 'two\n');
    made.git(where, 'commit', '--quiet', '-am', 'two');
    const [base, revision] = [
      made.git(where, 'rev-parse', 'HEAD~1'),
      made.git(where, 'rev-parse', 'HEAD'),
    ];
    const hook = join(where, '.git', 'hooks', 'post-index-change');
    mkdirSync(join(where, '.git', 'hooks'), { recursive: true });
    writeFileSync(hook, `#!/bin/sh\n${made.command} </dev/null\n`);
    chmodSync(hook, 0o755);
    made.git(where, 'config', '--file', made.global, 'difftool.t.cmd', 'true');
    const dirDiff = ['difftool', '--dir-diff', '--no-symlinks', '--no-prompt', '--tool=t'];
    made.git(where, ...dirDiff, base, revision);
    expect(made.ran(), 'git itself runs it').toBe(true);
    made.clear();
    const args = directoryDiffArgs(where, 't', base, revision);
    expect(await runGit({ executable, args })).toEqual({ ok: true, value: undefined });
    expect(made.ran()).toBe(false);
  });
});

describe('a folder shaped as a bare repository inside a working tree', () => {
  it('is not opened as one', async () => {
    const where = made.repository('outer');
    made.git(where, 'init', '--quiet', '--bare', 'inner');
    made.git(where, 'push', '--quiet', './inner', 'HEAD:refs/heads/main', 'HEAD:refs/tags/v1');
    const inner = join(where, 'inner');
    const opened = await page(inner);
    expect(opened.ok ? 'opened' : opened.kind).toBe(FailureKind.NotARepository);
    const tag = await reader.readTagDetails({ repositoryPath: inner, name: 'refs/tags/v1' });
    expect(tag.ok).toBe(false);
  });

  it('leaves a subfolder, a linked worktree and a submodule opening', async () => {
    const where = made.repository('ordinary');
    const other = made.repository('other');
    mkdirSync(join(where, 'sub'));
    made.git(where, 'worktree', 'add', '--quiet', join(made.folder, 'linked'));
    made.git(where, '-c', 'protocol.file.allow=always', 'submodule', 'add', other, 'module');
    for (const path of [join(where, 'sub'), join(made.folder, 'linked'), join(where, 'module')]) {
      expect((await page(path)).ok, path).toBe(true);
    }
  });
});

describe('a submodule’s own settings', () => {
  let where = '';
  let tip = '';

  /** A repository with a submodule whose clean filter writes the marker. */
  beforeAll(() => {
    where = made.repository('super');
    const inner = made.repository('dependency');
    made.git(where, '-c', 'protocol.file.allow=always', 'submodule', 'add', inner, 's');
    made.git(where, 'commit', '--quiet', '-m', 'with a submodule');
    tip = made.git(where, 'rev-parse', 'HEAD');
    const module = join(where, 's');
    made.git(module, 'config', 'filter.x.clean', made.command);
    const info = join(where, '.git', 'modules', 's', 'info');
    mkdirSync(info, { recursive: true });
    writeFileSync(join(info, 'attributes'), 'f filter=x\n');
  });

  /** Run one argument list after making the submodule's file look changed. */
  async function runs(args: readonly string[]): Promise<boolean> {
    touch(join(where, 's', 'f'));
    made.clear();
    await runGit({ executable, args });
    return made.ran();
  }

  it('are run by git when nothing says otherwise, so the cases below can fail', async () => {
    expect(await runs(['-C', where, 'status'])).toBe(true);
    expect(await runs(['-C', where, 'diff', '--quiet', 'HEAD', '--', 's'])).toBe(true);
  });

  it.each([
    ['the status', (): string[] => statusArgs(where)],
    ['the uncommitted changes', (): string[] => uncommittedDiffArgs(where, tip)],
    ['a file’s diff', (): string[] => fileDiffArgs(where, tip, null, ['s'])],
    ['the unstaged check', (): string[] => fileUnstagedArgs(where, 's', false)],
  ])('are not run by %s', async (_name, args) => {
    expect(await runs(args())).toBe(false);
  });

  it('are not run by a page read or by the details of the uncommitted changes', async () => {
    touch(join(where, 's', 'f'));
    expect((await page(where)).ok).toBe(true);
    const read = await reader.readDetails({
      repositoryPath: where,
      target: { kind: 'uncommitted' },
    });
    expect(read.ok).toBe(true);
    expect(made.ran()).toBe(false);
  });
});

describe('the lists that read a commit’s changes for the diff tool', () => {
  it('pass no external diff and end their revisions', () => {
    const [base, revision] = ['0'.repeat(40), '1'.repeat(40)];
    // No difference in what git runs was seen on git 2.43.0 for `--no-ext-diff`
    // under `--quiet`, so the lists are held as they are written.
    expect(directoryDiffCheckArgs('top', base, revision).slice(-6)).toEqual([
      'diff',
      '--no-ext-diff',
      '--quiet',
      base,
      revision,
      '--',
    ]);
    expect(fileUnstagedArgs('top', 'f', true)).toContain('--no-ext-diff');
  });

  it('read two commits although a file of the working tree has the name of one', async () => {
    const where = made.repository('named');
    writeFileSync(join(where, 'f'), 'two\n');
    made.git(where, 'commit', '--quiet', '-am', 'two');
    const [base, revision] = [
      made.git(where, 'rev-parse', 'HEAD~1'),
      made.git(where, 'rev-parse', 'HEAD'),
    ];
    writeFileSync(join(where, base), 'a file named like a commit\n');
    const check = await runGit({ executable, args: directoryDiffCheckArgs(where, base, revision) });
    expect(check.ok ? 0 : check.exitCode).toBe(1);
    made.git(where, 'config', '--file', made.global, 'difftool.t.cmd', 'true');
    const tool = await runGit({ executable, args: directoryDiffArgs(where, 't', base, revision) });
    expect(tool).toEqual({ ok: true, value: undefined });
  });
});

describe('the network', () => {
  it('is not reached for an object a partial clone lacks', async () => {
    const origin = made.repository('origin');
    writeFileSync(join(origin, 'f'), 'two\n');
    made.git(origin, 'commit', '--quiet', '-am', 'two');
    made.git(origin, 'config', 'uploadpack.allowFilter', 'true');
    const clone = join(made.folder, 'partial');
    const from = `file://${slashed(origin)}`;
    made.git(made.folder, 'clone', '--quiet', '--filter=blob:none', '--no-checkout', from, clone);
    const server = await listener();
    try {
      made.git(clone, 'config', 'remote.origin.url', `${server.address}/origin.git`);
      const hash = made.git(clone, 'rev-parse', 'HEAD');
      const read = await reader.readFileDiff({
        repositoryPath: clone,
        target: { kind: 'commit', hash },
        path: 'f',
        oldPath: null,
        untracked: false,
        compare: 'changes',
        encoding: 'utf-8',
      });
      expect(read.ok).toBe(false);
      expect(server.reached()).toBe(0);
    } finally {
      await server.close();
    }
  });
});

/** A repository whose one large file is not held here, and whose `.lfsconfig` names `address`. */
function largeFileAt(address: string): string {
  const where = made.repository('large');
  writeFileSync(join(where, '.lfsconfig'), `[lfs]\n\turl = ${address}/lfs\n`);
  writeFileSync(join(where, '.gitattributes'), '*.bin filter=lfs -text\n');
  writeFileSync(
    join(where, 'a.bin'),
    `version https://git-lfs.github.com/spec/v1\noid sha256:${'a'.repeat(64)}\nsize 4\n`,
  );
  made.git(where, 'add', '-A');
  made.git(where, 'commit', '--quiet', '-m', 'a large file not held here');
  // The person's own git-lfs, as `git lfs install` writes it.
  for (const [key, value] of [
    ['smudge', 'git-lfs smudge -- %f'],
    ['process', 'git-lfs filter-process'],
    ['clean', 'git-lfs clean -- %f'],
  ]) {
    made.git(where, 'config', '--file', made.global, `filter.lfs.${String(key)}`, String(value));
  }
  return where;
}

describe('the large files of git-lfs', () => {
  it('is not reached by git-lfs for the address a committed .lfsconfig names', async () => {
    const server = await listener();
    try {
      const where = largeFileAt(server.address);
      await reader.writeArchive({
        repositoryPath: where,
        reference: 'refs/heads/main',
        format: 'tar',
        output: join(made.folder, 'large.tar'),
      });
      expect(server.reached()).toBe(0);
      // The same archive by git alone reaches the address, so the read above could have.
      // Not waited for in this thread: the listener answers on it. git-lfs fails for
      // the object the listener does not serve.
      const plain = join(made.folder, 'plain.tar');
      await run('git', ['-C', where, 'archive', '--output', plain, 'HEAD']).catch(() => undefined);
      expect(server.reached()).toBeGreaterThan(0);
    } finally {
      writeFileSync(made.global, '');
      await server.close();
    }
  });
});
