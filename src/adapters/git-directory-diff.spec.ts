import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { DirectoryDiffOpened, Result } from '../contracts/index';

import { createGitRepositoryReader } from './git-repository-reader';

/**
 * A commit's changes opened in the diff tool configured for git (E04-M02-S11), read
 * through the adapter against real git, on scratch repositories this suite builds and
 * removes, with the user's own configuration hidden (`GIT_CONFIG_NOSYSTEM`, and
 * `GIT_CONFIG_GLOBAL` an empty file).
 *
 * The tool is a shell command of the repository's own configuration, which writes what
 * its two folders hold to a file and exits. Each case gives git a `TMPDIR` of its own,
 * which is where `git-difftool.*` is made, and reads that folder alone. A tool that
 * waits for a file the case writes once the reply has come is what shows the reply is
 * given at the start of the tool and not at its end.
 */

const reader = createGitRepositoryReader();

const NO_TOOL =
  "No diff tool is configured for git: set `diff.guitool` or `diff.tool` to open a commit's changes in one.";
const NO_CHANGE =
  'This commit changes no file against its first parent, so there is nothing to open in the diff tool.';
const NOT_A_COMMIT = 'The external diff tool opens the changes of a commit only.';

/** The refusal of this application's own that says `message`. */
const refusedWith = (message: string): Result<never> => ({
  ok: false,
  kind: FailureKind.BadRequest,
  message,
});

let scratch = '';
let emptyGlobal = '';
let counter = 0;

/** What one case made: a repository, a folder git makes its own in, and where the tool writes. */
interface Case {
  readonly repository: string;
  readonly temporary: string;
  readonly marks: string;
  readonly git: (...args: string[]) => string;
  readonly commit: (message: string) => string;
}

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-directory-diff-'));
  emptyGlobal = join(scratch, 'empty.gitconfig');
  writeFileSync(emptyGlobal, '');
});

afterAll(() => {
  // Git is the last to leave a repository: it ends once the tool has, with the repository as its folder.
  rmSync(scratch, { recursive: true, force: true, maxRetries: 50, retryDelay: 200 });
});

/**
 * A repository of its own with the tool `rec`: it writes its name, then the files of
 * its left folder, `---`, and the files of its right folder, to `out` of the marks
 * folder, once a file `go` exists there when the case asks for it to wait.
 */
function makeCase(): Case {
  counter += 1;
  const home = join(scratch, `case-${String(counter)}`);
  const folder = (name: string): string => {
    mkdirSync(join(home, name), { recursive: true });
    return join(home, name);
  };
  const [repository, temporary, marks] = [folder('repository'), folder('tmp'), folder('marks')];
  const git = (...args: string[]): string =>
    execFileSync(
      'git',
      [
        '-C',
        repository,
        '-c',
        'user.name=Scratch',
        '-c',
        'user.email=scratch@fixture.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { encoding: 'utf8' },
    ).trim();
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', repository]);
  return {
    repository,
    temporary,
    marks,
    git,
    commit: (message): string => {
      git('add', '--all');
      git('commit', '--quiet', '--allow-empty', '-m', message);
      return git('rev-parse', 'HEAD');
    },
  };
}

/** The shell command of a tool named `name`: wait for `go` if `waits`, then write the listing. */
function toolCommand(name: string, waits: boolean): string {
  const wait = waits
    ? 'n=0; while [ ! -e "$MARK/go" ] && [ $n -lt 150 ]; do sleep 0.2; n=$((n+1)); done; '
    : '';
  const list = (folder: string): string => `(cd "${folder}" && find . -type f | sort)`;
  return (
    `${wait}{ echo '${name}'; ${list('$LOCAL')}; echo ---; ${list('$REMOTE')}; } ` +
    '> "$MARK/out.tmp" && mv "$MARK/out.tmp" "$MARK/out"'
  );
}

/** Configure the tools `names` in `made`'s repository, and the keys that name them. */
function configure(made: Case, keys: Record<string, string>, waits = false): void {
  for (const name of new Set(Object.values(keys))) {
    if (name !== '') {
      made.git('config', `difftool.${name}.cmd`, toolCommand(name, waits));
    }
  }
  for (const [key, name] of Object.entries(keys)) {
    made.git('config', key, name);
  }
}

/** Run `work` with the environment of `made`'s case: the user's configuration hidden, git's folder its own. */
async function under<T>(made: Case, work: () => Promise<T>): Promise<T> {
  const variables: Record<string, string> = {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: emptyGlobal,
    TMPDIR: made.temporary,
    MARK: made.marks,
  };
  const saved = new Map<string, string | undefined>();
  for (const [name, value] of Object.entries(variables)) {
    saved.set(name, process.env[name]);
    process.env[name] = value;
  }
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

/** Open `hash` (a commit of `made`) in the tool, the way the reader is asked. */
function open(made: Case, hash: string): Promise<Result<DirectoryDiffOpened>> {
  return under(made, () =>
    reader.openDirectoryDiff({
      repositoryPath: made.repository,
      target: { kind: 'commit', hash },
    }),
  );
}

/** Wait, for at most thirty seconds, until `done` holds. */
async function until(what: string, done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 150; tries += 1) {
    if (done()) {
      return;
    }
    await new Promise((settle) => setTimeout(settle, 200));
  }
  throw new Error(`gave up waiting for ${what}`);
}

/** What the tool wrote, once it has. */
async function written(made: Case): Promise<string> {
  const out = join(made.marks, 'out');
  await until('the tool to write its listing', () => existsSync(out));
  return readFileSync(out, 'utf8').replaceAll('\r\n', '\n');
}

/** Git's folders in the case's temporary folder. */
const foldersOf = (made: Case): string[] =>
  readdirSync(made.temporary).filter((name) => name.startsWith('git-difftool.'));

/** Add the three commits of the first case: files `a`, `d`, then `n` added, `d` deleted and `a` changed. */
function threeCommits(made: Case): string[] {
  writeFileSync(join(made.repository, 'a.txt'), 'one\n');
  writeFileSync(join(made.repository, 'd.txt'), 'gone soon\n');
  const first = made.commit('first');
  writeFileSync(join(made.repository, 'b.txt'), 'second file\n');
  const second = made.commit('second');
  writeFileSync(join(made.repository, 'a.txt'), 'one\ntwo\n');
  writeFileSync(join(made.repository, 'n.txt'), 'new\n');
  rmSync(join(made.repository, 'd.txt'));
  const third = made.commit('third');
  return [first, second, third];
}

describe('the commit opened, against its first parent', () => {
  it('shows the changed files of the first parent on the left and of the commit on the right', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' });
    const [, , third = ''] = threeCommits(made);
    const opened = await open(made, third);
    expect(opened).toEqual({ ok: true, value: { tool: 'rec' } });
    expect(await written(made)).toBe('rec\n./a.txt\n./d.txt\n---\n./a.txt\n./n.txt\n');
    await until('git to remove its folder', () => foldersOf(made).length === 0);
  });

  it('shows a root commit against nothing', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' });
    writeFileSync(join(made.repository, 'a.txt'), 'one\n');
    writeFileSync(join(made.repository, 'b.txt'), 'two\n');
    const root = made.commit('root');
    expect(await open(made, root)).toEqual({ ok: true, value: { tool: 'rec' } });
    expect(await written(made)).toBe('rec\n---\n./a.txt\n./b.txt\n');
  });

  it('shows a merge against its first parent', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' });
    writeFileSync(join(made.repository, 'a.txt'), 'one\n');
    made.commit('base');
    made.git('switch', '--quiet', '--create', 'side');
    writeFileSync(join(made.repository, 'side.txt'), 'side\n');
    made.commit('side');
    made.git('switch', '--quiet', 'main');
    writeFileSync(join(made.repository, 'main.txt'), 'main\n');
    made.commit('main');
    made.git('merge', '--quiet', '--no-ff', '-m', 'merge', 'side');
    const merge = made.git('rev-parse', 'HEAD');
    expect((await open(made, merge)).ok).toBe(true);
    expect(await written(made)).toBe('rec\n---\n./side.txt\n');
  });

  it('answers once the tool has started, and not once it has ended', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' }, true);
    const [, , third = ''] = threeCommits(made);
    const opened = await open(made, third);
    expect(opened).toEqual({ ok: true, value: { tool: 'rec' } });
    expect(existsSync(join(made.marks, 'out'))).toBe(false);
    await until('git to make its folder', () => foldersOf(made).length === 1);
    writeFileSync(join(made.marks, 'go'), '');
    expect(await written(made)).toContain('./n.txt');
    await until('git to remove its folder', () => foldersOf(made).length === 0);
  });
});

describe('the tool that is run', () => {
  it('runs the tool it found, and never lets git choose: diff.guitool outranks diff.tool', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'plain', 'diff.guitool': 'graphical' });
    const [, , third = ''] = threeCommits(made);
    expect(await open(made, third)).toEqual({ ok: true, value: { tool: 'graphical' } });
    expect((await written(made)).split('\n')[0]).toBe('graphical');
  });

  it('runs the merge tool when only that is configured', async () => {
    const made = makeCase();
    configure(made, { 'merge.tool': 'merging' });
    const [, , third = ''] = threeCommits(made);
    expect(await open(made, third)).toEqual({ ok: true, value: { tool: 'merging' } });
    expect((await written(made)).split('\n')[0]).toBe('merging');
  });

  it('holds the tool name as one argument, whatever it holds', async () => {
    const made = makeCase();
    const name = 'my tool & "one" ; echo pwned';
    configure(made, { 'diff.tool': name });
    const [, , third = ''] = threeCommits(made);
    expect(await open(made, third)).toEqual({ ok: true, value: { tool: name } });
    expect((await written(made)).split('\n')[0]).toBe(name);
  });
});

describe('what the tool is given', () => {
  it('copies of the files, never links into the working folder, when the commit is the one checked out', async () => {
    const made = makeCase();
    const shape =
      'for f in "$REMOTE"/*; do if [ -L "$f" ]; then echo "link ${f##*/}"; else echo "copy ${f##*/}"; fi; done ' +
      '> "$MARK/out.tmp" && mv "$MARK/out.tmp" "$MARK/out"';
    made.git('config', 'difftool.shape.cmd', shape);
    made.git('config', 'diff.tool', 'shape');
    // As on the runner of continuous integration, whose git links where it can, and where it cannot fails.
    made.git('config', 'core.symlinks', 'true');
    // The third commit is HEAD's and the working folder is clean: where git would link each file.
    const [, , third = ''] = threeCommits(made);
    expect(await open(made, third)).toEqual({ ok: true, value: { tool: 'shape' } });
    expect(await written(made)).toBe('copy a.txt\ncopy n.txt\n');
  });
});

describe('what is refused, before git is asked to open anything', () => {
  it('refuses a repository with no tool configured, and makes no folder', async () => {
    const made = makeCase();
    const [, , third = ''] = threeCommits(made);
    const opened = await open(made, third);
    expect(opened).toEqual(refusedWith(NO_TOOL));
    expect(foldersOf(made)).toEqual([]);
    expect(existsSync(join(made.marks, 'out'))).toBe(false);
  });

  it('refuses a tool configured as the empty value, which git would have guessed one for', async () => {
    const made = makeCase();
    made.git('config', 'diff.tool', '');
    const [, , third = ''] = threeCommits(made);
    expect(await open(made, third)).toEqual(refusedWith(NO_TOOL));
    expect(foldersOf(made)).toEqual([]);
  });
});

describe('what is refused of the commit asked for', () => {
  it('refuses a commit that changes nothing against its first parent', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' });
    threeCommits(made);
    const empty = made.commit('empty');
    expect(await open(made, empty)).toEqual(refusedWith(NO_CHANGE));
    expect(foldersOf(made)).toEqual([]);
    expect(existsSync(join(made.marks, 'out'))).toBe(false);
  });

  it('refuses the uncommitted changes and a name that is not a full object name', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' });
    threeCommits(made);
    const refusals = [
      { kind: 'uncommitted' },
      { kind: 'commit', hash: 'HEAD' },
      { kind: 'commit', hash: '--output=x' },
    ];
    for (const target of refusals) {
      const opened = await under(made, () =>
        reader.openDirectoryDiff({
          repositoryPath: made.repository,
          target: target as never,
        }),
      );
      expect(opened, JSON.stringify(target)).toEqual(refusedWith(NOT_A_COMMIT));
    }
    expect(foldersOf(made)).toEqual([]);
    expect(existsSync(join(made.marks, 'out'))).toBe(false);
  });

  it('answers git’s own failure for an object name that is not a commit of the repository', async () => {
    const made = makeCase();
    configure(made, { 'diff.tool': 'rec' });
    threeCommits(made);
    const opened = await open(made, 'ab'.repeat(20));
    expect(opened.ok).toBe(false);
    expect(opened).toMatchObject({ kind: FailureKind.GitFailed });
    expect(foldersOf(made)).toEqual([]);
  });
});
