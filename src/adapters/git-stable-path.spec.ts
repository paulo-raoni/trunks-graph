import {
  mkdirSync,
  symlinkSync,
  writeFileSync,
  cpSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';
import {
  committed,
  every,
  filtering,
  harmful,
  pageOutcome,
  quiet,
  readsOf,
  scratch,
  slashed,
  withDiffTool,
} from './git-reading.spec-support';
import type { Scratch } from './git-reading.spec-support';
import { followed, holdingFolder, placePrinted, rawOf, topLevelOf } from './git-stable-path';
import { checkedReader, digestOf } from './git-trust';

/**
 * Every git process of a read reaches the settings files that the check read
 * (E02-M04-S01): through the reader, with real repositories whose settings are
 * reached through `/proc`, which answers each process differently, hidden behind a
 * name that is not UTF-8, or included under a condition; and the parts of
 * `./git-stable-path.ts` on their own.
 *
 * Links and `/proc` cannot be made on every platform, so the cases that need them
 * are declared where they can be.
 */

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';

let made: Scratch;

beforeAll(() => {
  made = scratch();
  withDiffTool(made);
});

afterAll(() => {
  made.remove();
});

beforeEach(() => {
  made.clear();
});

const accepted = new Map<string, string>();
const reader = checkedReader(createGitRepositoryReader(), (path) => accepted.get(path));

/** A folder `inside` `where` with the parts of a git directory, its `config` naming the marker's command. */
function shapedInside(where: string, inside: string): string {
  const folder = join(where, inside);
  for (const part of ['objects', 'refs']) {
    mkdirSync(join(folder, part), { recursive: true });
    writeFileSync(join(folder, part, 'x'), 'x\n');
  }
  cpSync(join(where, '.git', 'config'), join(folder, 'config'));
  cpSync(join(where, '.git', 'HEAD'), join(folder, 'HEAD'));
  harmful(made, join(folder, 'config'));
  return folder;
}

/** Commit a `conf` naming the marker's command in `where`, and leave its working copy empty. */
function harmfulWhenCommitted(where: string): string {
  harmful(made, join(where, 'conf'));
  const hash = committed(made, where);
  writeFileSync(join(where, 'conf'), '');
  return hash;
}

/** Make `path` a link through `/proc/self/cwd`. */
function throughItsFolder(path: string, name: string): void {
  rmSync(path, { recursive: true, force: true });
  symlinkSync(`/proc/self/cwd/${name}`, path);
}

/** Each case makes a repository, and answers the folder to open and the commit to read. */
const PER_PROCESS: [string, () => [string, string]][] = [
  [
    'an include',
    (): [string, string] => {
      const where = filtering(made, 'include');
      const hash = harmfulWhenCommitted(where);
      made.git(where, 'config', 'include.path', '/proc/self/cwd/conf');
      return [where, hash];
    },
  ],
  [
    'an include whose file is not there when the settings are read',
    (): [string, string] => {
      const where = filtering(made, 'absent');
      harmful(made, join(where, 'conf'));
      const hash = committed(made, where);
      rmSync(join(where, 'conf'));
      made.git(where, 'config', 'include.path', '/proc/self/cwd/conf');
      return [where, hash];
    },
  ],
  [
    'a relative include through a link in `.git`',
    (): [string, string] => {
      const where = filtering(made, 'relative');
      const hash = harmfulWhenCommitted(where);
      symlinkSync('/proc/self/cwd', join(where, '.git', 'here'));
      made.git(where, 'config', 'include.path', 'here/conf');
      return [where, hash];
    },
  ],
  [
    'a `config` that is a link',
    (): [string, string] => {
      const where = filtering(made, 'linked-config');
      const config = join(where, '.git', 'config');
      const own = readFileSync(config, 'utf8');
      cpSync(config, join(where, 'conf'));
      harmful(made, join(where, 'conf'));
      const hash = committed(made, where);
      writeFileSync(join(where, 'conf'), own);
      throughItsFolder(config, 'conf');
      return [where, hash];
    },
  ],
  [
    'a `config.worktree` that is a link',
    (): [string, string] => {
      const where = filtering(made, 'linked-worktree-file');
      const hash = harmfulWhenCommitted(where);
      made.git(where, 'config', 'extensions.worktreeConfig', 'true');
      throughItsFolder(join(where, '.git', 'config.worktree'), 'conf');
      return [where, hash];
    },
  ],
  [
    'a `commondir` that names a folder',
    (): [string, string] => {
      const where = filtering(made, 'commondir');
      const shaped = shapedInside(where, 'cd');
      const hash = committed(made, where);
      rmSync(shaped, { recursive: true });
      cpSync(join(where, '.git'), shaped, { recursive: true });
      writeFileSync(join(where, '.git', 'commondir'), '/proc/self/cwd/cd\n');
      return [where, hash];
    },
  ],
  [
    'a `.git` that is a link',
    (): [string, string] => {
      const where = filtering(made, 'linked-git');
      const shaped = shapedInside(where, 'gd');
      const hash = committed(made, where);
      rmSync(shaped, { recursive: true });
      renameSync(join(where, '.git'), shaped);
      throughItsFolder(join(where, '.git'), 'gd');
      return [where, hash];
    },
  ],
  [
    'a `.git` file, a folder below it opened',
    (): [string, string] => {
      const where = filtering(made, 'pointed');
      mkdirSync(join(where, 'sub'));
      writeFileSync(join(where, 'sub', 'x'), '');
      cpSync(join(where, '.git'), join(where, 'sub', 'gd'), { recursive: true });
      const hash = committed(made, where);
      cpSync(join(where, '.git'), join(where, 'gd'), { recursive: true });
      rmSync(join(where, 'sub', 'gd'), { recursive: true });
      cpSync(join(where, '.git'), join(where, 'sub', 'gd'), { recursive: true });
      harmful(made, join(where, 'gd', 'config'));
      rmSync(join(where, '.git'), { recursive: true });
      writeFileSync(join(where, '.git'), 'gitdir: /proc/self/cwd/gd\n');
      return [join(where, 'sub'), hash];
    },
  ],
];

if (linux) {
  describe('settings reached through a folder that differs between processes', () => {
    it.each(PER_PROCESS)('are not read, nor is the repository, for %s', async (_name, make) => {
      const [opened, hash] = make();
      made.clear();
      expect(await readsOf(made, reader, opened, hash)).toEqual(
        every(made, reader, FailureKind.GitFailed),
      );
      expect(await pageOutcome(reader, opened)).toBe(FailureKind.GitFailed);
      expect(made.ran()).toBe(false);
    });
  });
}

if (linux) {
  describe('a git directory whose name is not UTF-8', () => {
    const notText = (path: string): Buffer =>
      Buffer.concat([Buffer.from(path), Buffer.from([0xff])]);

    it('does not hide its worktree file', async () => {
      const where = filtering(made, 'bytes-git');
      const hash = committed(made, where);
      made.git(where, 'config', 'extensions.worktreeConfig', 'true');
      harmful(made, join(where, '.git', 'config.worktree'));
      renameSync(join(where, '.git'), notText(join(where, 'gd')));
      writeFileSync(join(where, '.git'), notText('gitdir: gd'));
      made.clear();
      const asked = `filter.x.clean = ${made.command}\nfilter.x.smudge = ${made.command}`;
      expect({ page: await pageOutcome(reader, where), ran: made.ran() }).toEqual({
        page: asked,
        ran: false,
      });
      expect(await readsOf(made, reader, where, hash)).toEqual(every(made, reader, asked));
      mkdirSync(join(where, 'sub'));
      expect(await pageOutcome(reader, join(where, 'sub'))).toBe(asked);
      expect(made.ran()).toBe(false);
    });
  });
}

/** The line `key = value` of the settings asked about, for a plain key. */
const line = (key: string): string => `${key} = ${made.command}`;

const BOTH = (): string => `${line('filter.x.clean')}\n${line('filter.x.smudge')}`;

describe('the file of a conditional include', () => {
  it('is listed whether the condition holds or not, and reads the same', async () => {
    const [where] = quiet(made, 'on-a-branch');
    harmful(made, join(where, '.git', 'more'));
    made.git(where, 'config', 'includeIf.onbranch:other.path', 'more');
    made.git(where, 'config', 'diff.tool', 'own');
    const message = `diff.tool = own\n${BOTH()}`;
    expect(await pageOutcome(reader, where)).toBe(message);
    accepted.set(where, digestOf(message));
    made.git(where, 'checkout', '--quiet', '-b', 'other');
    expect(await pageOutcome(reader, where)).toBe('read');
    expect(made.ran()).toBe(false);
  });

  it('is listed once however many conditions name it, with what it includes', async () => {
    const [where] = quiet(made, 'nested');
    const git = join(where, '.git');
    mkdirSync(join(git, 'deep'));
    harmful(made, join(git, 'deep', 'last'));
    // Conditions that hold and that do not, and a file that names the first again.
    made.git(where, 'config', 'includeIf.gitdir:**.path', 'deep/first');
    made.git(where, 'config', 'includeIf.gitdir:/nowhere/.path', 'deep/first');
    const first = join(git, 'deep', 'first');
    made.git(where, 'config', '--file', first, 'includeIf.onbranch:other.path', 'second');
    const second = join(git, 'deep', 'second');
    made.git(where, 'config', '--file', second, 'include.path', 'last');
    made.git(where, 'config', '--file', second, 'includeIf.onbranch:none.path', 'first');
    expect(await pageOutcome(reader, where)).toBe(BOTH());
    // The same list where the condition inside the included file holds.
    made.git(where, 'checkout', '--quiet', '-b', 'other');
    expect(await pageOutcome(reader, where)).toBe(BOTH());
    expect(made.ran()).toBe(false);
  });

  it('is skipped where it is not there', async () => {
    const [where] = quiet(made, 'nothing-there');
    made.git(where, 'config', 'includeIf.gitdir:**.path', 'none');
    made.git(where, 'config', 'includeIf.onbranch:main.path', '~/none');
    expect(await pageOutcome(reader, where)).toBe('read');
  });

  it('is refused where git cannot read it', async () => {
    const [where] = quiet(made, 'not-a-file');
    made.git(where, 'config', 'includeIf.onbranch:none.path', 'objects');
    expect(await pageOutcome(reader, where)).toBe(FailureKind.GitFailed);
  });
});

if (!windows) {
  describe('a path followed by hand', () => {
    it('is where its links lead, `..` taken from where a link led', () => {
      const base = join(made.folder, 'followed');
      mkdirSync(join(base, 'a', 'b'), { recursive: true });
      symlinkSync('a/b', join(base, 'link'));
      symlinkSync(join(base, 'link'), join(base, 'chain'));
      const real = followed(rawOf(base));
      expect(followed(rawOf(`${base}/chain/../c`))).toBe(`${real}/a/c`);
      expect(followed(rawOf(`${base}//./none/below`))).toBe(`${real}/none/below`);
      expect(followed('/..')).toBe('/');
    });

    it.each(['/proc/version', '/dev/null', '/tmp/../proc'])('refuses %s', (path) => {
      expect(() => followed(path)).toThrow();
    });

    it('refuses a link that leads to itself', () => {
      const loop = join(made.folder, 'loop');
      symlinkSync('loop', loop);
      expect(() => followed(rawOf(loop))).toThrow();
    });
  });
}

describe('the folder a top level is checked against', () => {
  it('is none where a folder holding a `HEAD` comes before any `.git`', () => {
    const [where] = quiet(made, 'headed');
    const shaped = join(where, 'shaped', 'below');
    mkdirSync(shaped, { recursive: true });
    writeFileSync(join(where, 'shaped', 'HEAD'), 'ref: refs/heads/main\n');
    expect(holdingFolder(where)).not.toBeNull();
    expect(holdingFolder(shaped)).toBeNull();
    expect(topLevelOf(shaped, Buffer.from(`${slashed(where)}\n`)).ok).toBe(false);
  });

  it('is refused where git printed no folder', () => {
    const [where] = quiet(made, 'printed-none');
    expect(topLevelOf(where, Buffer.from('\n')).ok).toBe(false);
    expect(topLevelOf(where, Buffer.alloc(0)).ok).toBe(false);
  });

  it('is told apart from the object names printed after it', () => {
    const [where] = quiet(made, 'printed');
    const names = ['1'.repeat(40), '2'.repeat(64)];
    const printed = Buffer.from(`${[slashed(where), ...names].join('\n')}\n`);
    expect(placePrinted(where, printed)).toEqual({
      ok: true,
      value: { top: slashed(where), names },
    });
  });
});
