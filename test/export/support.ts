import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

import { hexHashOf, readSnapshot, subjectOf } from '../../src/contracts/index';
import type { Snapshot, SnapshotRead } from '../../src/contracts/index';

/**
 * What the exporter's checks share: folders of their own, a git that no setting of
 * the machine reaches, and the command run as `scripts/export.js`.
 */

export const packageFolder = fileURLToPath(new URL('../..', import.meta.url));

const script = join(packageFolder, 'scripts', 'export.js');

const made: string[] = [];

afterAll(() => {
  for (const folder of made.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A new empty folder, removed when the file's checks are done. */
export function folder(): string {
  const one = realpathSync(mkdtempSync(join(tmpdir(), 'trunks-graph-export-test-')));
  made.push(one);
  return one;
}

const globalSettings = join(folder(), 'gitconfig');
writeFileSync(globalSettings, '');

/** The environment of every program started here, `changes` over it. */
function environment(changes: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(
    ([name]) => !name.startsWith('GIT_') && name !== 'INIT_CWD',
  );
  return {
    ...Object.fromEntries(inherited),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: globalSettings,
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'author@fixture.invalid',
    GIT_COMMITTER_NAME: 'Fixture Committer',
    GIT_COMMITTER_EMAIL: 'committer@fixture.invalid',
    ...changes,
  };
}

/** What git wrote, run in `repository`. */
export function git(
  repository: string,
  args: readonly string[],
  changes: Readonly<Record<string, string>> = {},
): string {
  return execFileSync('git', ['-C', repository, ...args], {
    encoding: 'utf8',
    env: environment(changes),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** A clone of `source` in a folder of its own, under `name`. */
export function clone(source: string, args: readonly string[] = [], name = 'clone'): string {
  const parent = folder();
  git(parent, ['clone', '--quiet', ...args, source, name]);
  return join(parent, name);
}

export interface Run {
  readonly status: number | null;
  readonly said: string;
  readonly error: string;
}

/** Run the command with `args`, from `cwd`, with `changes` over the environment. */
export function run(
  args: readonly string[],
  cwd: string = packageFolder,
  changes: Readonly<Record<string, string>> = {},
): Run {
  const done = spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: 'utf8',
    env: environment(changes),
  });
  return { status: done.status, said: done.stdout, error: done.stderr };
}

export interface Written {
  readonly text: string;
  readonly json: Snapshot;
  readonly read: SnapshotRead;
  readonly said: string;
}

/** Export `repository` and read back what was written, with the reader of the format. */
export function exportOf(repository: string, args: readonly string[] = []): Written {
  const out = join(folder(), 'snapshot.json');
  const done = run([repository, '--out', out, ...args]);
  if (done.status !== 0) {
    throw new Error(`the export failed with ${String(done.status)}: ${done.error}`);
  }
  const text = readFileSync(out, 'utf8');
  const json = JSON.parse(text) as Snapshot;
  const read = readSnapshot(JSON.parse(text));
  if (!read.ok) {
    throw new Error(read.message);
  }
  return { text, json, read: read.value, said: done.said };
}

/** The commits of a snapshot as read back, one `hash subject` a line. */
export function commitsRead({ read }: Written): string[] {
  const { commits } = read.page;
  return Array.from(
    { length: commits.count },
    (_, row) => `${hexHashOf(commits, row)} ${subjectOf(commits, row)}`,
  );
}

/** What `git log` lists for `revisions`, in the order a page has them. */
export function commitsLogged(repository: string, revisions: readonly string[]): string[] {
  return git(repository, ['log', '--date-order', '--format=%H %s', ...revisions, '--'])
    .split('\n')
    .filter((line) => line !== '');
}

/** The revisions of every branch: branches, tags, remote-tracking branches and HEAD. */
export const EVERY_BRANCH = ['--branches', '--tags', '--remotes', 'HEAD'];
