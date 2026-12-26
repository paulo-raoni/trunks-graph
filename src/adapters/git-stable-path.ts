import { lstatSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { FailureKind } from '../contracts/index';
import type { Failure, Result } from '../contracts/index';

/**
 * That every git process of a read reaches the same repository and the same settings
 * files as the check that read them (E02-M04-S01).
 *
 * The settings are read by one git process and the repository by others, which are
 * not all run in the same folder. So two things are held here, both against the disk
 * and with no git process.
 *
 * **One file for every process.** Every path git goes through to a repository's
 * settings is followed by hand, one component and one link at a time
 * ({@link followed}): `realpath` cannot do this, because it answers for this process.
 * A path that enters `/proc` or `/dev`, which answer each process differently, is
 * refused.
 *
 * **One repository for every read.** A top level git prints is used only when it
 * leads to the same `.git` as the folder opened ({@link topLevelOf}).
 *
 * **A path here is its bytes, each one character** (`latin1`), so that a name that is
 * not UTF-8 is followed as it is. It reaches `node:fs` as a `Buffer`, and never
 * `spawn`, which decodes one and would run git in a folder of another name.
 */

/** The folders whose files differ from one process to another. */
const PER_PROCESS = new RegExp('^/(?:proc|dev)(?:/|$)', process.platform === 'darwin' ? 'i' : '');

/** The links one path may go through. */
const MAX_LINKS = 40;

/** The longest `.git` or `commondir` file that is read. */
const LONGEST_POINTER = 64 * 1024;

/** A repository whose settings are not the same file for every process, or cannot be followed. */
export const UNSTABLE: Failure = {
  ok: false,
  kind: FailureKind.GitFailed,
  message:
    'This repository’s settings are reached through a path that cannot be followed to the same file for every program that reads it, so nothing was read.',
};

/** A top level that is not the folder that was checked. */
const ANOTHER_FOLDER: Failure = {
  ok: false,
  kind: FailureKind.GitFailed,
  message:
    'Git would read this repository’s files from a folder other than the one that was checked, or from one whose name is not text, so this was not read.',
};

const bytesOf = (path: string): Buffer => Buffer.from(path, 'latin1');

/** The bytes of a path this process holds as text, each one character. */
export const rawOf = (path: string): string => Buffer.from(path, 'utf8').toString('latin1');

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The text `raw` is, which is what git can be given; it throws when the bytes are not UTF-8. */
export const textOf = (raw: string): string => decoder.decode(bytesOf(raw));

/** Whether `cause` says that there is nothing at a path. */
function isAbsent(cause: unknown): boolean {
  const { code } = cause as NodeJS.ErrnoException;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

/** What `read` answers, or `null` where there is nothing; any other failure is thrown. */
function unlessAbsent<T>(read: () => T): T | null {
  try {
    return read();
  } catch (cause) {
    if (isAbsent(cause)) {
      return null;
    }
    throw cause;
  }
}

/** What is at `path`, its links followed, or `null` when nothing is. */
export function kindOf(path: string): 'file' | 'folder' | 'other' | null {
  const found = unlessAbsent(() => statSync(bytesOf(path)));
  if (found === null) {
    return null;
  }
  if (found.isFile()) {
    return 'file';
  }
  return found.isDirectory() ? 'folder' : 'other';
}

/** Whether `path` is an entry of its folder, a link that leads nowhere included. */
const present = (path: string): boolean => unlessAbsent(() => lstatSync(bytesOf(path))) !== null;

/** Where the link at `path` points, or `null` when it is no link. */
function linkAt(path: string): string | null {
  return unlessAbsent(() =>
    lstatSync(bytesOf(path)).isSymbolicLink()
      ? readlinkSync(bytesOf(path), { encoding: 'buffer' }).toString('latin1')
      : null,
  );
}

/** `path` without its last component. */
const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** {@link linkAt}, refused in a folder that differs between processes. */
function linkOfEvery(path: string): string | null {
  if (PER_PROCESS.test(path)) {
    throw new Error('a folder that differs between processes');
  }
  return linkAt(path);
}

/**
 * Where `path`, an absolute one, leads for every process: its links followed one at a
 * time. It throws when a step enters a folder that differs between processes, needs
 * more than {@link MAX_LINKS} links, or cannot be read. Windows has no such folder,
 * and there the path is answered as it is.
 */
export function followed(path: string): string {
  if (process.platform === 'win32') {
    return path;
  }
  const left = path.split('/').reverse();
  let done = '';
  let links = 0;
  for (let part = left.pop(); part !== undefined; part = left.pop()) {
    if (part === '..') {
      done = parentOf(done);
    } else if (part !== '' && part !== '.') {
      const here = `${done}/${part}`;
      const link = linkOfEvery(here);
      if (link === null) {
        done = here;
      } else {
        links += 1;
        if (links > MAX_LINKS) {
          throw new Error('too many links');
        }
        done = link.startsWith('/') ? '' : done;
        left.push(...link.split('/').reverse());
      }
    }
  }
  return done === '' ? '/' : done;
}

/** Whether `path` begins at a root of its own. */
export function isAbsoluteRaw(path: string): boolean {
  return process.platform === 'win32'
    ? /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(path)
    : path.startsWith('/');
}

/**
 * `path` as it is read from `folder`. On Windows a path written `\x` or `C:x` is
 * read from the drive or the folder of the process that reads it, and is refused.
 */
export function joined(folder: string, path: string): string {
  if (isAbsoluteRaw(path)) {
    return path;
  }
  if (process.platform === 'win32' && /^(?:[\\/]|[A-Za-z]:)/.test(path)) {
    throw new Error('a path that depends on the process that reads it');
  }
  return `${folder}/${path}`;
}

/** The path a `.git` or `commondir` file holds, or `null` when `path` is no file. */
function pointerAt(path: string): string | null {
  if (kindOf(path) !== 'file') {
    return null;
  }
  if (statSync(bytesOf(path)).size > LONGEST_POINTER) {
    throw new Error('too long a pointer');
  }
  return readFileSync(bytesOf(path))
    .toString('latin1')
    .replace(/[\r\n]+$/, '');
}

/** Follow the settings files of the git directory `directory`, and answer its common directory. */
function followGitDirectory(directory: string): string {
  const pointer = pointerAt(followed(`${directory}/commondir`));
  const common = pointer === null ? directory : followed(joined(directory, pointer));
  followed(`${common}/config`);
  followed(`${directory}/config.worktree`);
  return common;
}

/** Whether git is certain to take `directory` as a git directory, and so to look no higher. */
function isGitDirectory(directory: string, common: string): boolean {
  const head = `${directory}/HEAD`;
  const link = linkAt(head);
  const points =
    link === null
      ? /^(?:ref:[ \t]*refs\/|[0-9a-f]{40})/.test(pointerAt(head) ?? '')
      : link.startsWith('refs/');
  return (
    points && kindOf(`${common}/objects`) === 'folder' && kindOf(`${common}/refs`) === 'folder'
  );
}

/** Follow what `folder`'s `.git` leads to, and answer whether git stops there. */
function followDotGit(folder: string): boolean {
  const target = followed(`${folder}/.git`);
  if (kindOf(target) === 'folder') {
    return isGitDirectory(target, followGitDirectory(target));
  }
  const pointer = pointerAt(target);
  if (pointer === null) {
    return false;
  }
  followGitDirectory(followed(joined(folder, pointer.replace(/^gitdir: /, ''))));
  return true;
}

/** The real path of `path`, a text of this process. */
export const realRaw = (path: string): string =>
  realpathSync.native(Buffer.from(path, 'utf8'), { encoding: 'buffer' }).toString('latin1');

/**
 * Follow every path git may go through to the settings of the repository at
 * `repositoryPath`, and answer the folders git may name a settings file from: the
 * folder opened, and each one up to the repository whose `.git` was looked at. It
 * throws where one is not to be followed. A path that is not there is git's to answer.
 */
export function followRepository(repositoryPath: string): string[] {
  const opened = unlessAbsent(() => realRaw(repositoryPath));
  if (opened === null) {
    return [];
  }
  const folders = [opened];
  for (let folder = opened; ; folder = dirname(folder)) {
    // A folder git may take as a git directory itself.
    if (present(join(folder, 'HEAD'))) {
      followGitDirectory(folder);
    }
    if (present(join(folder, '.git'))) {
      folders.push(folder);
      if (followDotGit(folder)) {
        return folders;
      }
    }
    if (dirname(folder) === folder) {
      return folders;
    }
  }
}

/**
 * The first folder at or above `path` that holds a `.git`, or `null` when there is
 * none, or when a folder holding a `HEAD`, which may be a repository, comes first.
 */
export function holdingFolder(path: string): string | null {
  for (let folder = realRaw(path); ; folder = dirname(folder)) {
    if (present(join(folder, '.git'))) {
      return folder;
    }
    if (present(join(folder, 'HEAD')) || dirname(folder) === folder) {
      return null;
    }
  }
}

/**
 * What `git rev-parse` printed for a diff (`diffPlaceArgs`), apart: the object names,
 * one a line at the end, and the top level before them, which may itself hold line
 * feeds. A name of the top level that ends like an object name is taken for one, and
 * what is left of it is then not the folder checked.
 */
export function placePrinted(
  repositoryPath: string,
  printed: Uint8Array,
): Result<{ readonly top: string; readonly names: readonly string[] }> {
  const lines = Buffer.from(printed).toString('latin1').replace(/\n$/, '').split('\n');
  let first = lines.length;
  while (first > 1 && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(lines[first - 1] ?? '')) {
    first -= 1;
  }
  const top = topLevelOf(repositoryPath, bytesOf(`${lines.slice(0, first).join('\n')}\n`));
  return top.ok ? { ok: true, value: { top: top.value, names: lines.slice(first) } } : top;
}

/**
 * The top level `printed` names, as `git rev-parse --show-toplevel` wrote it for
 * `repositoryPath`, when it is UTF-8 and leads to the same `.git`.
 */
export function topLevelOf(repositoryPath: string, printed: Uint8Array): Result<string> {
  const end = printed.at(-1) === 0x0a ? printed.length - 1 : printed.length;
  try {
    const top = decoder.decode(printed.subarray(0, end));
    const holding = holdingFolder(repositoryPath);
    return holding !== null && holdingFolder(top) === holding
      ? { ok: true, value: top }
      : ANOTHER_FOLDER;
  } catch {
    return ANOTHER_FOLDER;
  }
}
