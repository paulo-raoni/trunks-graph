import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import type { Result } from '../contracts/index';
import { askedSettings, readsWorktreeSettings } from '../core/trust/asked-settings';
import type { ListedSetting } from '../core/trust/asked-settings';

import { settingsArgs, worktreeSettingsFileArgs } from './git-commands';
import { readTopLevel } from './git-file-place';
import { runGit } from './git-process';

/**
 * The settings of a repository that the person is asked about, read before git
 * reads the repository (E02-M04-S01): one git process, and more only where the
 * repository has a worktree file of its own or sets `core.worktree`.
 *
 * Which settings those are is `src/core/trust/asked-settings.ts`'s. Here they are
 * read: `git config --local --includes -z --list`, so that a setting in an
 * included file is listed with the rest, and the same with `--worktree` when the
 * extension is on and the file exists. With the extension off and a linked
 * worktree, git refuses `--worktree`, so it is not asked for then. Not
 * `--show-scope`, which git 2.25 does not have.
 *
 * **Keys and values are the bytes git printed**, each byte one character
 * (`latin1`), so that nothing is replaced before the person is shown them
 * (`./git-trust.ts`).
 */

/** What git printed for `args`, each byte one character. */
async function printed(executable: string, args: string[]): Promise<Result<string>> {
  const chunks: Uint8Array[] = [];
  const outcome = await runGit({
    executable,
    args,
    onOutput: (chunk) => {
      chunks.push(chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  return { ok: true, value: Buffer.concat(chunks).toString('latin1') };
}

/** One record of `config -z --list`: the key, then a line feed and the value when it has one. */
function settingOf(record: string): ListedSetting {
  const end = record.indexOf('\n');
  return end < 0
    ? { key: record, value: null }
    : { key: record.slice(0, end), value: record.slice(end + 1) };
}

/** The entries of one configuration file of the repository, includes followed. */
async function listed(
  executable: string,
  repositoryPath: string,
  file: '--local' | '--worktree',
): Promise<Result<ListedSetting[]>> {
  const said = await printed(executable, settingsArgs(repositoryPath, file));
  if (!said.ok) {
    return said;
  }
  const records = said.value.split('\0').filter((record) => record !== '');
  return { ok: true, value: records.map(settingOf) };
}

/** The entries of the worktree's own file, or none when there is no such file. */
async function ofWorktree(
  executable: string,
  repositoryPath: string,
): Promise<Result<ListedSetting[]>> {
  const said = await printed(executable, worktreeSettingsFileArgs(repositoryPath));
  if (!said.ok) {
    return said;
  }
  // Git prints a path relative to the folder it was run in, which is the real one.
  const bytes = Buffer.from(said.value.replace(/\r?\n$/, ''), 'latin1');
  const file = resolve(await realpath(repositoryPath), bytes.toString('utf8'));
  return existsSync(file)
    ? listed(executable, repositoryPath, '--worktree')
    : { ok: true, value: [] };
}

/** The first folder at or above `from` that holds a `.git`, or `null`. */
function folderHoldingGit(from: string): string | null {
  for (let folder = from; ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) {
      return folder;
    }
    if (dirname(folder) === folder) {
      return null;
    }
  }
}

/**
 * Whether git's top level is the first folder at or above the opened path that
 * holds a `.git`, as in a submodule, whose `core.worktree` names its own folder.
 * Anything that keeps the two from being compared answers no, which asks.
 */
async function ownsWorktree(executable: string, repositoryPath: string): Promise<boolean> {
  const top = await readTopLevel(executable, repositoryPath);
  if (!top.ok) {
    return false;
  }
  try {
    return folderHoldingGit(await realpath(repositoryPath)) === (await realpath(top.value));
  } catch {
    return false;
  }
}

/** The settings of the repository at `repositoryPath` to ask the person about. */
export async function readAskedSettings(
  executable: string,
  repositoryPath: string,
): Promise<Result<ListedSetting[]>> {
  const local = await listed(executable, repositoryPath, '--local');
  if (!local.ok) {
    return local;
  }
  const worktree = readsWorktreeSettings(local.value)
    ? await ofWorktree(executable, repositoryPath)
    : ({ ok: true, value: [] } as const);
  if (!worktree.ok) {
    return worktree;
  }
  const all = [...local.value, ...worktree.value];
  const own = all.some((setting) => setting.key === 'core.worktree')
    ? await ownsWorktree(executable, repositoryPath)
    : true;
  return { ok: true, value: askedSettings(all, own) };
}
