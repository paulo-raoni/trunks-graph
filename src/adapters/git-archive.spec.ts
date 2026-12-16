import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import type { ArchiveFormat, ArchiveWritten } from '../ports/index';

import { discoverGit } from './git-executable';
import { writeGitArchive } from './git-archive';
import { endedBy } from './git-process';

/**
 * An archive of a reference's tree (E05-M01-S02), written through the adapter by real
 * git on a scratch repository this suite builds and removes, and read back by
 * the readers of this file, which share nothing with git: a tar is cut into its
 * 512-byte blocks and a zip is read from its central directory, in code, so that
 * the same check runs on the Windows runner and on a machine without a `tar` that
 * reads a zip. The file names of an archive are compared with the ones
 * `git ls-tree -r --name-only` lists for the reference, with directory entries and
 * the tar's `pax_global_header` (git's own record of the commit, a header and not a
 * file) left out of the comparison.
 *
 * The repository is built so that no reference an archive is asked for is
 * HEAD: `main` is checked out, `other` is a branch that is not and whose tree
 * differs from `main`'s in both directions, and `old` is a tag on a commit older
 * than `main`'s.
 */

let scratch = '';
let repository = '';
let executable = '';
let outputs = 0;

/** The settings that keep a user's own configuration out of the scratch repository's commits and tags. */
const SETTINGS = [
  'commit.gpgsign=false',
  'tag.gpgsign=false',
  'user.name=Scratch',
  'user.email=scratch@fixture.invalid',
];

/** Run git in the scratch repository and answer what it printed. */
function git(...args: string[]): string {
  const settings = SETTINGS.flatMap((setting) => ['-c', setting]);
  return execFileSync('git', ['-C', repository, ...settings, ...args], { encoding: 'utf8' }).trim();
}

/** Write a file of the working tree, and the folders above it. */
function put(path: string, content: string): void {
  mkdirSync(join(repository, path, '..'), { recursive: true });
  writeFileSync(join(repository, path), content);
}

/** A folder of its own for one case's output, so that what a case leaves can be listed. */
function folder(): string {
  outputs += 1;
  const made = join(scratch, `out-${String(outputs)}`);
  mkdirSync(made);
  return made;
}

/** The names of the files of the archive `bytes`, a tar's, directory entries and `pax_global_header` left out. */
function tarNames(bytes: Uint8Array): string[] {
  const names: string[] = [];
  const text = (from: number, to: number): string =>
    Buffer.from(bytes.subarray(from, to)).toString('utf8').replace(/\0.*$/s, '');
  let at = 0;
  while (at + 512 <= bytes.length && bytes[at] !== 0) {
    const kind = String.fromCharCode(bytes[at + 156] ?? 0);
    const size = parseInt(text(at + 124, at + 136).trim() || '0', 8);
    const prefix = text(at + 345, at + 500);
    const name = `${prefix === '' ? '' : `${prefix}/`}${text(at, at + 100)}`;
    if ((kind === '0' || kind === '\0') && name !== 'pax_global_header') {
      names.push(name);
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return names;
}

/** The names of the files of the archive `bytes`, a zip's, directory entries left out. */
function zipNames(bytes: Uint8Array): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) {
    end -= 1;
  }
  expect(end, 'the end of the central directory').toBeGreaterThanOrEqual(0);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let entry = 0; entry < count; entry += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const length = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const name = Buffer.from(bytes.subarray(at + 46, at + 46 + length)).toString('utf8');
    if (!name.endsWith('/')) {
      names.push(name);
    }
    at += 46 + length + extra + comment;
  }
  return names;
}

/** The files of the tree of `reference`, as git ls-tree lists them. */
function treeOf(reference: string): string[] {
  return git('ls-tree', '-r', '--name-only', reference)
    .split('\n')
    .filter((line) => line !== '')
    .toSorted();
}

/** The names of the files of the archive at `path`, read as its own first bytes say it is. */
function archiveNames(path: string): { kind: ArchiveFormat; names: string[] } {
  const bytes = readFileSync(path);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return { kind: 'zip', names: zipNames(bytes).toSorted() };
  }
  expect(Buffer.from(bytes.subarray(257, 262)).toString('latin1'), 'a tar says ustar').toBe(
    'ustar',
  );
  return { kind: 'tar', names: tarNames(bytes).toSorted() };
}

/** Write the archive and answer its reply. */
function archive(
  reference: string,
  format: ArchiveFormat,
  output: string,
): Promise<Result<ArchiveWritten>> {
  return writeGitArchive(executable, { repositoryPath: repository, reference, format, output });
}

beforeAll(async () => {
  const found = await discoverGit({ platform: process.platform, environment: process.env });
  if (!found.ok) {
    throw new Error(found.message);
  }
  executable = found.value.path;
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-archive-'));
  repository = join(scratch, 'repository');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  put('a.txt', 'a\n');
  put('dir/b.txt', 'b\n');
  put('dir/deeper/c.txt', 'c\n');
  git('add', '--', '.');
  git('commit', '--quiet', '-m', 'first');
  git('tag', 'old');
  git('branch', 'other');
  put('main-only.txt', 'main\n');
  put('dir/b.txt', 'b changed\n');
  git('add', '--', '.');
  git('commit', '--quiet', '-m', 'second');
  git('switch', '--quiet', 'other');
  git('rm', '--quiet', 'a.txt');
  put('other-only.txt', 'other\n');
  put('dir/other/d.txt', 'd\n');
  git('add', '--', '.');
  git('commit', '--quiet', '-m', 'on the other branch');
  git('switch', '--quiet', 'main');
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe('what an archive holds', () => {
  it.each([
    ['refs/heads/other', 'tar'],
    ['refs/heads/other', 'zip'],
    ['refs/tags/old', 'tar'],
    ['refs/tags/old', 'zip'],
    ['refs/heads/main', 'tar'],
    ['refs/heads/main', 'zip'],
  ] as const)(
    '%s as a %s holds the files of its own tree and no other',
    async (reference, format) => {
      const output = join(folder(), `archive.${format}`);
      const reply = await archive(reference, format, output);
      expect(reply).toEqual({ ok: true, value: { output } });
      const read = archiveNames(output);
      expect(read.kind).toBe(format);
      expect(read.names).toEqual(treeOf(reference));
    },
  );

  it('writes trees that differ, so that no archive here is of HEAD', () => {
    expect(treeOf('refs/heads/other')).not.toEqual(treeOf('HEAD'));
    expect(treeOf('refs/tags/old')).not.toEqual(treeOf('HEAD'));
    expect(treeOf('refs/tags/old')).not.toEqual(treeOf('refs/heads/other'));
    expect(git('rev-parse', 'refs/tags/old')).not.toBe(git('rev-parse', 'HEAD'));
  });

  it('writes the format asked for whatever the name of the file says', async () => {
    const asZip = join(folder(), 'x.tar');
    expect((await archive('refs/heads/other', 'zip', asZip)).ok).toBe(true);
    expect(archiveNames(asZip).kind).toBe('zip');
    const asTar = join(folder(), 'x.zip');
    expect((await archive('refs/heads/other', 'tar', asTar)).ok).toBe(true);
    expect(archiveNames(asTar).kind).toBe('tar');
  });

  it('writes a remote-tracking branch', async () => {
    git('update-ref', 'refs/remotes/origin/feature', 'refs/heads/other');
    const output = join(folder(), 'remote.tar');
    expect((await archive('refs/remotes/origin/feature', 'tar', output)).ok).toBe(true);
    expect(archiveNames(output).names).toEqual(treeOf('refs/heads/other'));
  });

  it('puts the archive over a file that was there, and leaves nothing beside it', async () => {
    const where = folder();
    const output = join(where, 'archive.zip');
    writeFileSync(output, 'what was there');
    expect((await archive('refs/tags/old', 'zip', output)).ok).toBe(true);
    expect(archiveNames(output).names).toEqual(treeOf('refs/tags/old'));
    expect(readdirSync(where)).toEqual(['archive.zip']);
  });
});

describe('an archive git cannot write', () => {
  it('answers git’s own message for a reference git does not resolve, and leaves no file', async () => {
    const where = folder();
    const output = join(where, 'archive.tar');
    const reply = await archive('refs/heads/nope', 'tar', output);
    const said = spawnSync(
      'git',
      ['-C', repository, 'archive', '--format=tar', 'refs/heads/nope'],
      { encoding: 'utf8' },
    ).stderr.trim();
    expect(said).toContain('refs/heads/nope');
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed, message: said });
    expect(readdirSync(where)).toEqual([]);
  });

  it('leaves a file that was at the output path as it was, byte for byte', async () => {
    const where = folder();
    const output = join(where, 'archive.tar');
    const before = Buffer.from([0, 1, 2, 3, 0xff, 0x0a, 0x0d, 0x80]);
    writeFileSync(output, before);
    const reply = await archive('refs/tags/nope', 'tar', output);
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
    expect(readFileSync(output).equals(before)).toBe(true);
    expect(readdirSync(where)).toEqual(['archive.tar']);
  });

  it('answers git’s message for an output in a folder that does not exist', async () => {
    const output = join(scratch, 'no-such-folder', 'archive.tar');
    const reply = await archive('refs/heads/other', 'tar', output);
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
    expect(reply.ok ? '' : reply.message).toContain('no-such-folder');
    expect(readdirSync(scratch)).not.toContain('no-such-folder');
  });

  it('refuses an output that is a folder, and leaves the folder as it was', async () => {
    const where = folder();
    mkdirSync(join(where, 'taken'));
    writeFileSync(join(where, 'taken', 'inside.txt'), 'x');
    const reply = await archive('refs/heads/other', 'tar', join(where, 'taken'));
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(readdirSync(where)).toEqual(['taken']);
    expect(readdirSync(join(where, 'taken'))).toEqual(['inside.txt']);
  });
});

describe('an archive that is ended', () => {
  it('writes nothing when it is ended before it starts', async () => {
    const where = folder();
    const controller = new AbortController();
    controller.abort();
    const reply = await endedBy(controller.signal, () =>
      archive('refs/heads/other', 'tar', join(where, 'archive.tar')),
    );
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.Cancelled });
    expect(readdirSync(where)).toEqual([]);
  });

  it('leaves no file beside the output when it is ended while git runs', async () => {
    const where = folder();
    const controller = new AbortController();
    const pending = endedBy(controller.signal, () =>
      archive('refs/heads/other', 'zip', join(where, 'archive.zip')),
    );
    setImmediate(() => {
      controller.abort();
    });
    const reply = await pending;
    expect(readdirSync(where)).toEqual(reply.ok ? ['archive.zip'] : []);
    if (!reply.ok) {
      expect(reply.kind).toBe(FailureKind.Cancelled);
    }
  });
});

const output = (): string => join(scratch, 'refused.tar');

describe('an archive of a format that is none of git’s two', () => {
  it.each(['rar', 'TAR', 'tar.gz', '', '--output=x'])('refuses the format %j', async (format) => {
    const reply = await writeGitArchive(join(scratch, 'no-git-here'), {
      repositoryPath: repository,
      reference: 'refs/heads/main',
      format: format as ArchiveFormat,
      output: output(),
    });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
  });
});

describe('an archive of a reference that is no full name of a branch or a tag', () => {
  it.each([
    'HEAD',
    'main',
    'v1.0',
    '',
    'refs/heads/',
    'refs/tags/',
    'refs/stash',
    'refs/notes/commits',
    'refs/heads/a..b',
    'refs/heads/a b',
    'refs/heads/-x:y',
    'refs/heads/*',
    '--output=x',
    '-p',
  ])('refuses the reference %j', async (reference) => {
    const reply = await writeGitArchive(join(scratch, 'no-git-here'), {
      repositoryPath: repository,
      reference,
      format: 'tar',
      output: output(),
    });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
  });
});

describe('an archive to a path that is not absolute', () => {
  it.each(['archive.tar', './archive.tar', '', '..'])('refuses the output %j', async (path) => {
    const reply = await writeGitArchive(join(scratch, 'no-git-here'), {
      repositoryPath: repository,
      reference: 'refs/heads/main',
      format: 'tar',
      output: path,
    });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
  });
});
