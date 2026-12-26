import { dirname, basename, resolve } from 'node:path';

import type { Result } from '../contracts/index';
import {
  askedSettings,
  isConditionalInclude,
  isExpandedByGit,
  isInclude,
  readsWorktreeSettings,
} from '../core/trust/asked-settings';
import type { ListedSetting } from '../core/trust/asked-settings';

import { settingsArgs, worktreeSettingsFileArgs } from './git-commands';
import { readTopLevel } from './git-file-place';
import { runGit } from './git-process';
import {
  followed,
  followRepository,
  holdingFolder,
  isAbsoluteRaw,
  joined,
  kindOf,
  rawOf,
  realRaw,
  textOf,
  UNSTABLE,
} from './git-stable-path';

/**
 * The settings of a repository that the person is asked about, read before git
 * reads the repository (E02-M04-S01): one git process, and more only where the
 * repository has a worktree file of its own, has a conditional include or sets
 * `core.worktree`.
 *
 * Which settings those are is `src/core/trust/asked-settings.ts`'s. Here they are
 * read: `git config --local --show-origin --includes -z --list`, so that a setting
 * in an included file is listed with the rest, and the same with `--worktree` when
 * the extension is on and the file exists. With the extension off and a linked
 * worktree, git refuses `--worktree`, so it is not asked for then. Not
 * `--show-scope`, which git 2.25 does not have.
 *
 * **The settings listed are those every later process obeys.** Every file git goes
 * through to them, and every file an include names, is followed to the same file for
 * any process, or the repository is refused (`./git-stable-path.ts`). A condition of
 * an include is not judged: a process run elsewhere or later may judge it another
 * way, so the file of every conditional include is listed as though its condition
 * held, with every file it includes, one git process for each such file.
 *
 * **Keys and values are the bytes git printed**, each byte one character
 * (`latin1`), so that nothing is replaced before the person is shown them
 * (`./git-trust.ts`).
 */

/** One entry, and the file git says it read it from. */
interface ReadSetting extends ListedSetting {
  readonly origin: string;
}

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
function settingOf(origin: string, record: string): ReadSetting {
  const end = record.indexOf('\n');
  const file = origin.replace(/^file:/, '');
  return end < 0
    ? { origin: file, key: record, value: null }
    : { origin: file, key: record.slice(0, end), value: record.slice(end + 1) };
}

/** The entries of one configuration file of the repository, includes followed. */
async function listed(
  executable: string,
  repositoryPath: string,
  file: Parameters<typeof settingsArgs>[1],
): Promise<Result<ReadSetting[]>> {
  const said = await printed(executable, settingsArgs(repositoryPath, file));
  if (!said.ok) {
    return said;
  }
  // Each entry is two records: where it was read from, and the key with its value.
  const records = said.value.split('\0');
  const entries: ReadSetting[] = [];
  for (let at = 0; at + 1 < records.length; at += 2) {
    entries.push(settingOf(records[at] ?? '', records[at + 1] ?? ''));
  }
  return { ok: true, value: entries };
}

/** The entries of the worktree's own file, or none when there is no such file. */
async function ofWorktree(
  executable: string,
  repositoryPath: string,
): Promise<Result<ReadSetting[]>> {
  const said = await printed(executable, worktreeSettingsFileArgs(repositoryPath));
  if (!said.ok) {
    return said;
  }
  // Git prints a path relative to the folder it was run in, which is the real one.
  const path = said.value.replace(/\r?\n$/, '');
  const file = isAbsoluteRaw(path) ? path : `${realRaw(repositoryPath)}/${path}`;
  return kindOf(file) === null
    ? { ok: true, value: [] }
    : listed(executable, repositoryPath, '--worktree');
}

/** The folder part of `path`, its last separator kept, as git takes it for an include. */
const folderPart = (path: string): string => path.replace(/[^\\/]*$/, '');

/**
 * Every path `path`, as git named a settings file, may be: itself when absolute, and
 * otherwise read from each of the `folders` git may have been in.
 */
function pathsOf(path: string, folders: readonly string[]): string[] {
  return isAbsoluteRaw(path) ? [path] : folders.map((folder) => joined(folder, path));
}

/**
 * The paths the include of `value`, written in the file git named `origin`, may
 * lead to. None for a value only git can expand, which is asked about.
 */
function includedPaths(value: string, origin: string, folders: readonly string[]): string[] {
  if (isExpandedByGit(value)) {
    return [];
  }
  if (value.startsWith('~')) {
    // The home folder the git processes are given.
    const home = process.env['HOME'] ?? process.env['USERPROFILE'];
    if (home === undefined) {
      throw new Error('no home folder to read an include from');
    }
    return [`${rawOf(home)}${value.slice(1)}`];
  }
  return isAbsoluteRaw(value)
    ? [value]
    : pathsOf(joined(folderPart(origin) || '.', value), folders);
}

/** One name for one folder entry, however the path to its folder is written. */
const entryOf = (path: string): string =>
  // Windows keeps both separators, doubled ones too, in a path that is not followed.
  resolve(`${followed(dirname(path))}/${basename(path)}`);

/**
 * The file the include of `path` adds to the list, or `null` where it adds none:
 * that of a conditional include, and of any include found `underCondition`. It is
 * followed whether or not it is there: another process must not find another.
 */
function addedBy(key: string, path: string, underCondition: boolean): string | null {
  const kind = kindOf(followed(path));
  // A pipe would keep git waiting.
  if (kind === 'other') {
    throw new Error('an include that is no file');
  }
  return (underCondition || isConditionalInclude(key)) && kind !== null ? path : null;
}

/**
 * The entries written in `file` itself. Those of the files it includes are listed
 * from each of them, so that no condition decides what is listed or in which order.
 */
async function writtenIn(
  executable: string,
  repositoryPath: string,
  file: string,
): Promise<Result<ReadSetting[]>> {
  const entries = await listed(executable, repositoryPath, `--file=${textOf(file)}`);
  return entries.ok
    ? { ok: true, value: entries.value.filter(({ origin }) => origin === file) }
    : entries;
}

/** The entries `found` in conditional files put after the others, and taken out of them. */
function apart(
  direct: readonly ReadSetting[],
  found: readonly ReadSetting[],
  folders: readonly string[],
): ReadSetting[] {
  const taken = new Set(found.map((setting) => entryOf(setting.origin)));
  const isTaken = ({ origin }: ReadSetting): boolean => {
    const files = pathsOf(origin, folders).filter((path) => kindOf(path) === 'file');
    return files.length > 0 && files.every((path) => taken.has(entryOf(path)));
  };
  return found.length === 0
    ? [...direct]
    : [...direct.filter((setting) => !isTaken(setting)), ...found];
}

/** The paths the include `setting` may lead to, or none where it is no include. */
function pathsIncluded(
  { key, value, origin }: ReadSetting,
  folders: readonly string[],
): { readonly key: string; readonly path: string }[] {
  const paths = isInclude(key) && value !== null ? includedPaths(value, origin, folders) : [];
  return paths.map((path) => ({ key, path }));
}

/**
 * Follow the file of every include of `direct`, the entries git listed, and list the
 * file of every conditional one, and of every include found in those, each file
 * once. The entries of those files are answered after the others, and are taken out
 * of the others, so that the whole reads the same whether a condition holds or not.
 */
async function withConditional(
  executable: string,
  repositoryPath: string,
  folders: readonly string[],
  direct: readonly ReadSetting[],
): Promise<Result<ReadSetting[]>> {
  const found: ReadSetting[] = [];
  const read = new Set<string>();
  const queue = [...direct];
  // The queue grows as files are listed, with entries from under a condition.
  for (const [at, setting] of queue.entries()) {
    for (const { key, path } of pathsIncluded(setting, folders)) {
      const file = addedBy(key, path, at >= direct.length);
      if (file === null || read.has(entryOf(file))) {
        continue;
      }
      read.add(entryOf(file));
      const entries = await writtenIn(executable, repositoryPath, file);
      if (!entries.ok) {
        return entries;
      }
      found.push(...entries.value);
      queue.push(...entries.value);
    }
  }
  return { ok: true, value: apart(direct, found, folders) };
}

/**
 * Whether git's top level is the folder that holds the `.git` found from the opened
 * path, as in a submodule, whose `core.worktree` names its own folder. Anything that
 * keeps the two from being compared answers no, which asks.
 */
async function ownsWorktree(executable: string, repositoryPath: string): Promise<boolean> {
  const top = await readTopLevel(executable, repositoryPath);
  // A top level that is read leads to the same `.git` as the opened path.
  return top.ok && realRaw(top.value) === holdingFolder(repositoryPath);
}

/** The settings listed for the repository whose settings files lead where `folders` say. */
async function readListed(
  executable: string,
  repositoryPath: string,
  folders: readonly string[],
): Promise<Result<ReadSetting[]>> {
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
  const direct = [...local.value, ...worktree.value];
  return withConditional(executable, repositoryPath, folders, direct);
}

/** The settings of the repository at `repositoryPath` to ask the person about. */
export async function readAskedSettings(
  executable: string,
  repositoryPath: string,
): Promise<Result<ListedSetting[]>> {
  try {
    // Before git reads anything: the files it will read are the ones every process reads.
    const folders = followRepository(repositoryPath);
    const all = await readListed(executable, repositoryPath, folders);
    if (!all.ok) {
      return all;
    }
    const own = all.value.some((setting) => setting.key === 'core.worktree')
      ? await ownsWorktree(executable, repositoryPath)
      : true;
    const asked = askedSettings(all.value, own);
    return { ok: true, value: asked.map(({ key, value }) => ({ key, value })) };
  } catch {
    return UNSTABLE;
  }
}
