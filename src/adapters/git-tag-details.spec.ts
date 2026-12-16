import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import type { TagDetails } from '../contracts/tag-details';

import { discoverGit } from './git-executable';
import { readGitTagDetails } from './git-tag-details';

/**
 * One annotated tag's details (E05-M01-S02), read through the adapter against real
 * git, on a scratch repository this suite builds and removes. What git says is
 * read here by commands that share nothing with the adapter's: `git cat-file -p`
 * for the tagger line and `git rev-parse` for the object names.
 */

const NAME = 'Tag Er';
const EMAIL = 'tag.er@fixture.invalid';
const WHEN = '1700000000 +0530';
const MESSAGE = 'the subject\n\nbody line one\nbody line two';

let scratch = '';
let repository = '';
let executable = '';

/** Run git in the scratch repository, as a tagger whose date is {@link WHEN}, and answer what it printed. */
function git(...args: string[]): string {
  return execFileSync(
    'git',
    [
      '-C',
      repository,
      '-c',
      'commit.gpgsign=false',
      '-c',
      'tag.gpgsign=false',
      '-c',
      'advice.nestedTag=false',
      '-c',
      'user.name=Scratch',
      '-c',
      'user.email=scratch@fixture.invalid',
      ...args,
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_COMMITTER_NAME: NAME,
        GIT_COMMITTER_EMAIL: EMAIL,
        GIT_COMMITTER_DATE: WHEN,
        GIT_AUTHOR_DATE: WHEN,
      },
    },
  ).trim();
}

/** The tag asked for by its short name, read through the adapter. */
function detailsOf(tag: string): Promise<Result<TagDetails>> {
  return readGitTagDetails(executable, { repositoryPath: repository, name: `refs/tags/${tag}` });
}

/** The details of a success, or a thrown failure. */
async function successOf(tag: string): Promise<TagDetails> {
  const reply = await detailsOf(tag);
  if (!reply.ok) {
    throw new Error(`${reply.kind}: ${reply.message}`);
  }
  return reply.value;
}

beforeAll(async () => {
  const found = await discoverGit({ platform: process.platform, environment: process.env });
  if (!found.ok) {
    throw new Error(found.message);
  }
  executable = found.value.path;
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-tag-details-'));
  repository = join(scratch, 'repository');
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  git('commit', '--quiet', '--allow-empty', '-m', 'first');
  git('tag', '-a', 'v1.0', '-m', MESSAGE);
  git('tag', 'light');
  git('commit', '--quiet', '--allow-empty', '-m', 'second');
  git('tag', '-a', 'a/b', '-m', 'below a');
  git('tag', '-a', 'tree-tag', '-m', 'a tag of a tree', 'HEAD^{tree}');
  git('tag', '-a', 'outer', '-m', 'a tag of a tag', 'v1.0');
  const object = execFileSync(
    'git',
    ['-C', repository, 'hash-object', '-t', 'tag', '--literally', '-w', '--stdin'],
    {
      encoding: 'utf8',
      input: `object ${git('rev-parse', 'HEAD')}\ntype commit\ntag notagger\n\nno tagger line\n`,
    },
  ).trim();
  git('update-ref', 'refs/tags/notagger', object);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe('an annotated tag of a commit', () => {
  it('reads the message whole, line breaks kept and no final line feed', async () => {
    const details = await successOf('v1.0');
    expect(details.message).toBe(MESSAGE);
    expect(details.name).toBe('v1.0');
  });

  it('reads the tagger as git cat-file prints it', async () => {
    const line = git('cat-file', '-p', 'v1.0')
      .split('\n')
      .find((one) => one.startsWith('tagger '));
    const parts = /^tagger (.*) <(.*)> (-?\d+) ([+-])(\d{2})(\d{2})$/.exec(line ?? '');
    expect(parts, line).not.toBeNull();
    const [, name = '', email = '', seconds = '', sign = '', hours = '', minutes = ''] =
      parts ?? [];
    const offset = (Number(hours) * 60 + Number(minutes)) * (sign === '-' ? -1 : 1);
    expect((await successOf('v1.0')).tagger).toEqual({
      name,
      email,
      date: Number(seconds),
      offsetMinutes: offset,
    });
    expect(offset).toBe(330);
    expect(name).toBe(NAME);
    expect(email).toBe(EMAIL);
  });

  it('reads the tag object and the commit as git rev-parse prints them', async () => {
    const details = await successOf('v1.0');
    expect(details.objectHash).toBe(git('rev-parse', 'v1.0'));
    expect(details.commitHash).toBe(git('rev-parse', 'v1.0^{commit}'));
    expect(details.objectHash).not.toBe(details.commitHash);
    expect(details.objectHash).toHaveLength(40);
    expect(details.commitHash).toHaveLength(40);
  });

  it('reads a tag whose name holds a slash by its whole name', async () => {
    const details = await successOf('a/b');
    expect(details.name).toBe('a/b');
    expect(details.message).toBe('below a');
  });

  it('reads a tag object with no tagger line, and has no tagger for it', async () => {
    const details = await successOf('notagger');
    expect(details.tagger).toBeNull();
    expect(details.message).toBe('no tagger line');
    expect(details.commitHash).toBe(git('rev-parse', 'HEAD'));
  });
});

describe('a signed tag', () => {
  it('reads the message without the signature block', async () => {
    const key = join(scratch, 'signing-key');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fixture', '-f', key]);
    const allowed = join(scratch, 'allowed-signers');
    writeFileSync(allowed, '');
    git(
      '-c',
      'gpg.format=ssh',
      '-c',
      `user.signingKey=${key}.pub`,
      '-c',
      `gpg.ssh.allowedSignersFile=${allowed}`,
      'tag',
      '-s',
      '-m',
      'signed subject\n\nsigned body',
      'signed',
    );
    expect(git('cat-file', '-p', 'signed')).toContain('BEGIN SSH SIGNATURE');
    const details = await successOf('signed');
    expect(details.message).toBe('signed subject\n\nsigned body');
    expect(details.message).not.toContain('SIGNATURE');
  });
});

describe('a name that has no details', () => {
  it('refuses a lightweight tag, naming it', async () => {
    const reply = await detailsOf('light');
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(reply.ok ? '' : reply.message).toContain('lightweight');
  });

  it('refuses a name that is no tag', async () => {
    const reply = await detailsOf('missing');
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(reply.ok ? '' : reply.message).toContain('refs/tags/missing');
  });

  it('refuses the folder of a tag, which for-each-ref lists the tag below it for', async () => {
    const reply = await detailsOf('a');
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(reply.ok ? '' : reply.message).toContain('refs/tags/a');
  });

  it('refuses a tag of a tree, naming what it points at', async () => {
    const reply = await detailsOf('tree-tag');
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(reply.ok ? '' : reply.message).toContain('points at a tree');
  });

  it('refuses a tag of another tag, naming that it points at a tag', async () => {
    expect(git('cat-file', '-p', 'outer')).toContain('type tag');
    const reply = await detailsOf('outer');
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(reply.ok ? '' : reply.message).toContain('points at a tag');
  });

  it('answers git’s own failure for a path that is no repository', async () => {
    const reply = await readGitTagDetails(executable, {
      repositoryPath: join(scratch, 'no-such-folder'),
      name: 'refs/tags/v1.0',
    });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
  });
});

describe('a name that is not a tag’s, before git runs', () => {
  it.each([
    'v1.0',
    'refs/tags/',
    'refs/heads/main',
    'refs/remotes/origin/main',
    'refs/tags/a..b',
    'refs/tags/a b',
    'refs/tags/a*',
    'refs/tags/.hidden',
    '--help',
    '',
  ])('refuses %j and starts no git', async (name) => {
    const reply = await readGitTagDetails(join(scratch, 'no-git-here'), {
      repositoryPath: repository,
      name,
    });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
  });
});
