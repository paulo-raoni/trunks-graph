import { beforeAll, describe, expect, it } from 'vitest';

import type { CommitDetails, Result, UncommittedDetails } from '../contracts/index';

import { fixtureAt, gitLines } from './fixtures.spec-support';
import { fileDiffPathspecs } from '../core/parse/index';

import {
  archiveArgs,
  commitDetailsArgs,
  diffPlaceArgs,
  diffToolArgs,
  directoryDiffArgs,
  directoryDiffCheckArgs,
  fileAtRevisionArgs,
  fileDiffArgs,
  fileMoveDiffArgs,
  fileUnstagedArgs,
  objectTypeArgs,
  settingsArgs,
  stashArgs,
  statusArgs,
  tagDetailsArgs,
  uncommittedDiffArgs,
  worktreeSettingsFileArgs,
} from './git-commands';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * The details read on the git this project states as its requirement, 2.25
 * (`docs/SETUP.md`), and under the two settings its forms for git 2.25 left to
 * be overridden.
 *
 * **Only a newer git is installed on this machine**, so no run here can show git
 * 2.25 refusing an option. What this suite holds instead is that every option
 * the details read passes is one whose first documentation is at or below 2.25,
 * by the version E04-M01-S16 read for each from git's own documentation at its
 * release tag; the slice document carries the table and how each line was read.
 * An option added to a list that is not in the table fails here until its first
 * version is read and written into both.
 */

/**
 * The first git release whose documentation names each option the details read
 * passes, as `[major, minor]`: read by E04-M01-S16 from `Documentation/` of
 * git/git at the `vX.Y.0` tags, present at the version given and absent at the
 * minor before it, or present at the oldest tag read (v1.6.0) where it says so in
 * the slice document. `--no-use-mailmap` is the negation of `--use-mailmap`
 * (v1.8.2), which git's `gitcli` documents for every long option from then on;
 * `git-log` names the negated form itself from v2.23.0. `--` is entered at 2.25,
 * where the synopses of `git log`, `git diff` and `git status` name it; earlier
 * tags were not searched for it.
 */
const FIRST_DOCUMENTED: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['--no-pager', [1, 6]],
  ['--no-optional-locks', [2, 15]],
  ['-C', [1, 8]],
  ['-c', [1, 7]],
  ['-<number>', [1, 6]],
  ['--format', [1, 7]],
  ['--date=raw', [1, 7]],
  ['--no-use-mailmap', [1, 8]],
  ['-m', [1, 7]],
  ['--first-parent', [1, 6]],
  ['--raw', [1, 6]],
  ['--numstat', [1, 6]],
  ['-z', [1, 6]],
  ['-M', [1, 6]],
  ['--porcelain=v2', [2, 11]],
  ['--branch', [1, 7]],
  ['--untracked-files=all', [1, 7]],
  ['--', [2, 25]],
  // Read by E04-M02-S04 for a file's diff, by the same method; its slice document has the table.
  ['--show-toplevel', [1, 7]],
  ['--revs-only', [1, 6]],
  ['<rev>^@', [1, 7]],
  ['--no-ext-diff', [1, 6]],
  ['--no-textconv', [1, 7]],
  ['--submodule=short', [1, 6]],
  ['-U<number>', [1, 6]],
  ['--inter-hunk-context=0', [1, 6]],
  [':(<magic words>)', [1, 7]],
  ['literal', [1, 8]],
  ['glob', [1, 8]],
  ['exclude', [1, 9]],
  ['-t', [1, 6]],
  // Read by E04-M02-FIX-08 the same way; its slice document has the table.
  ['--quiet', [1, 6]],
  // Read by E04-M02-S11 the same way, 2026-12-04, with `gh api` on Documentation/ of git/git at each `vX.Y.0`
  // tag; its slice document has the table. `git-difftool.txt` first exists at v1.6.3, where `--no-prompt` and
  // `--tool=<tool>` are named; `--dir-diff` is named at v1.7.11 and not at v1.7.10; `--no-symlinks` is named at v1.8.0 and not at v1.7.12; `--get-regexp` of
  // `git-config.txt` is present at v1.6.0, the oldest tag read.
  ['--get-regexp', [1, 6]],
  ['--no-prompt', [1, 6]],
  ['--no-symlinks', [1, 8]],
  ['--tool', [1, 6]],
  ['--dir-diff', [1, 7]],
  // Read by E05-M01-S02 the same way, 2026-12-14, with `gh api` on Documentation/ of git/git at each `vX.Y.0` tag;
  // its slice document has the table. `--output=<file>` of `git-archive.txt` is named at v1.6.3 and not at v1.6.2.
  ['--output', [1, 6]],
  // Read by E02-M04-S01, 2026-12-25, from Documentation/ of git/git at release tags:
  // `--ignore-submodules[=<when>]` is named at v1.7.2 and not at v1.7.1, `--includes` of `git-config.txt`
  // at v1.7.10 and not at v1.7.9, `--local` there at v1.7.12 and not at v1.7.10, `--worktree` at v2.20.0
  // and not at v2.19.0, and `--git-path` of `git-rev-parse.txt` at v2.5.0 and not at v2.4.0. `--list` is
  // present at v1.6.0.
  ['--ignore-submodules=dirty', [1, 7]],
  ['--local', [1, 7]],
  ['--includes', [1, 7]],
  ['--list', [1, 6]],
  ['--worktree', [2, 20]],
  ['--git-path', [2, 5]],
  // Read by E02-M04-S01 the same way, 2026-12-26, from Documentation/git-config.txt of git/git at release
  // tags: `--show-origin` is named at v2.8.0 and not at v2.7.6, and `--file` is present at v1.6.0.
  ['--show-origin', [2, 8]],
  ['--file', [1, 6]],
]);

/** The requirement `docs/SETUP.md` states. */
const STATED: readonly [number, number] = [2, 25];

/** The words of `args` that are options: everything that begins with `-`, keyed as the table keys it. */
function optionsOf(args: readonly string[]): string[] {
  return args.flatMap((word) => {
    if (word.endsWith('^@')) {
      return ['<rev>^@'];
    }
    if (word.startsWith(':(')) {
      return [':(<magic words>)', ...word.slice(2, word.indexOf(')')).split(',')];
    }
    if (!word.startsWith('-')) {
      return [];
    }
    if (/^-\d+$/.test(word)) {
      return ['-<number>'];
    }
    if (word.startsWith('--tool=')) {
      return ['--tool'];
    }
    if (word.startsWith('--output=')) {
      return ['--output'];
    }
    if (word.startsWith('--file=')) {
      return ['--file'];
    }
    return [/^-U\d+$/.test(word) ? '-U<number>' : word.startsWith('--format=') ? '--format' : word];
  });
}

/** Every option of every list is in the table, first documented at or below the version the setup states. */
function expectDocumentedAtTheFloor(lists: readonly (readonly string[])[]): void {
  for (const list of lists) {
    for (const option of optionsOf(list)) {
      const first = FIRST_DOCUMENTED.get(option);
      expect(first, `${option} has no first version read`).toBeDefined();
      const [major = 0, minor = 0] = first ?? [];
      const [floorMajor, floorMinor] = STATED;
      expect(major * 1000 + minor, option).toBeLessThanOrEqual(floorMajor * 1000 + floorMinor);
    }
  }
}

const reader = createGitRepositoryReader();

let where = '';

beforeAll(async () => {
  where = fixtureAt('details');
  expect((await reader.describe()).ok).toBe(true);
});

/** Run `work` with `variables` set in this process's environment, and restore it whatever happens. */
async function under<T>(variables: Record<string, string>, work: () => Promise<T>): Promise<T> {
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

/** One setting given to git the way a user's own configuration would be. */
const setting = (key: string, value: string): Record<string, string> => ({
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: key,
  GIT_CONFIG_VALUE_0: value,
});

/** The files of the commit `revision` names, read through the adapter. */
async function filesOf(revision: string): Promise<CommitDetails['files']> {
  const [hash = ''] = gitLines(where, ['rev-parse', revision]);
  const reply: Result<CommitDetails | UncommittedDetails> = await reader.readDetails({
    repositoryPath: where,
    target: { kind: 'commit', hash },
  });
  if (!reply.ok) {
    throw new Error(`${reply.kind}: ${reply.message}`);
  }
  return reply.value.files;
}

/** The settings read before git reads a repository (E02-M04-S01). */
const SETTINGS_LISTS = [
  settingsArgs('repository', '--local'),
  settingsArgs('repository', '--worktree'),
  settingsArgs('repository', '--file=a'),
  worktreeSettingsFileArgs('repository'),
];

describe('the details read, on the git the setup states', () => {
  it('passes only options git documents at or below 2.25', () => {
    const lists = [
      commitDetailsArgs('repository', '0'.repeat(40)),
      stashArgs('repository'),
      statusArgs('repository'),
      uncommittedDiffArgs('repository', '0'.repeat(40)),
      diffPlaceArgs('repository', '0'.repeat(40)),
      diffPlaceArgs('repository', null),
      fileDiffArgs(
        'repository',
        '0'.repeat(40),
        '1'.repeat(40),
        fileDiffPathspecs(['a', 'b'], false),
      ),
      // A file moved into a folder of its name, or out of it: the two sides as blobs, and the unstaged check.
      fileMoveDiffArgs('repository', '0'.repeat(40), '1'.repeat(40), 'x', 'x/a.txt'),
      fileMoveDiffArgs('repository', '0'.repeat(40), null, 'x', 'x/a.txt'),
      fileUnstagedArgs('repository', 'x/a.txt', false),
      fileUnstagedArgs('repository', 'x/a.txt', true),
      objectTypeArgs('repository', `${'0'.repeat(40)}:a`),
      fileAtRevisionArgs('repository', '0'.repeat(40), 'a'),
      // A commit's changes in the diff tool (E04-M02-S11): which tool, whether anything changed, and the tool itself.
      diffToolArgs('repository'),
      directoryDiffCheckArgs('repository', '0'.repeat(40), '1'.repeat(40)),
      directoryDiffArgs('repository', 'a tool', '0'.repeat(40), '1'.repeat(40)),
      ...SETTINGS_LISTS,
    ];
    expectDocumentedAtTheFloor(lists);
  });

  it('passes only options git documents at or below 2.25, in a tag’s details and in an archive', () => {
    expectDocumentedAtTheFloor([
      tagDetailsArgs('repository', 'refs/tags/v1.0'),
      archiveArgs('repository', 'zip', 'archive.part', 'refs/heads/main'),
      archiveArgs('repository', 'tar', 'archive.part', 'refs/tags/v1.0'),
    ]);
  });

  it('reads a merge against its first parent, whatever log.diffMerges says', async () => {
    const plain = await filesOf('main');
    expect(plain.map((changed) => changed.path)).toEqual(['side.txt']);
    for (const value of ['combined', 'dense-combined', 'separate', 'remerge']) {
      const files = await under(setting('log.diffMerges', value), () => filesOf('main'));
      expect(files, value).toEqual(plain);
    }
  });

  it('reads a root commit against the empty tree, whatever log.showRoot says', async () => {
    const plain = await filesOf('main~4');
    expect(plain).toHaveLength(4);
    const hidden = await under(setting('log.showRoot', 'false'), () => filesOf('main~4'));
    expect(hidden).toEqual(plain);
  });
});

describe('the names the file diff gives git for the index', () => {
  it('names a file of the index with its stage, so that a path like 0:x/a.txt is not read as a stage', () => {
    const args = fileMoveDiffArgs('repository', '0'.repeat(40), null, '0:x', '0:x/a.txt');
    expect(args).toContain(':0:0:x/a.txt');
    expect(args).toContain(`${'0'.repeat(40)}:0:x`);
  });
});
