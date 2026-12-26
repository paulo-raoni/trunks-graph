/**
 * Which of a repository's own settings the person is asked about before git reads
 * the repository (E02-M04-S01).
 *
 * **A closed list asks, and everything else is quiet**, because tools write
 * sections of their own names into a repository's configuration, and an ordinary
 * repository must never be asked about. A setting is on the list when git, or
 * git-lfs, would run a program it names, or would read or write outside the folder
 * because of it, while this application reads.
 *
 * Keys arrive as `git config --list` prints them: section and key in lower case,
 * and the name between them as it is written, which may hold dots, spaces and
 * carriage returns. So every pattern lets `.` match any character.
 */

/** One entry of a configuration as git lists it. */
export interface ListedSetting {
  readonly key: string;
  /** `null` for a key written with no value. */
  readonly value: string | null;
}

/** The keys that name a file git reads more settings from. */
const INCLUDE = /^include(?:if\..*)?\.path$/s;

/** Whether `key` names a file git reads more settings from. */
export function isInclude(key: string): boolean {
  return INCLUDE.test(key);
}

/** Whether `key` names a file git reads more settings from only under a condition. */
export function isConditionalInclude(key: string): boolean {
  return isInclude(key) && key !== 'include.path';
}

/**
 * Whether only git can say which file an include's `value` names: a home folder
 * other than the person's own (`~name`), or a path below git's installation (`%`).
 */
export function isExpandedByGit(value: string): boolean {
  return /^(?:%|~(?!\/))/.test(value);
}

/** The keys that are asked about whatever their value, but for the exceptions below. */
const ASKED: readonly RegExp[] = [
  /^filter\..*\.(?:clean|smudge|process)$/s,
  /^hook\..*\.command$/s,
  /^lfs\.extension\..*\.(?:clean|smudge)$/s,
  /^lfs\.customtransfer\./s,
  /^lfs\.(?:.*\.)?standalonetransferagent$/s,
  /^(?:diff|merge)\.(?:gui)?tool$/,
  /^(?:difftool|mergetool)\..*\.(?:cmd|path)$/s,
  /^tar\..*\.command$/s,
  /^gpg\.(?:.*\.)?program$/s,
  /^includeif\.hasconfig:.*\.path$/s,
  /^core\.(?:worktree|excludesfile|attributesfile)$/,
  /^(?:mailmap\.file|diff\.orderfile|lfs\.storage)$/,
];

/** The keys that rewrite an address. */
const REWRITE = /^url\..*\.(?:insteadof|pushinsteadof)$/s;

/**
 * The address the application gives git-lfs (`lfs.url`), which a rewrite whose
 * value is a prefix of it would turn into another.
 */
const UNREACHABLE = 'invalid';

/** The keys of the `lfs` filter. */
const LFS_FILTER = /^filter\.lfs\.(?:clean|smudge|process)$/;

/** Every value `git lfs install --local` writes for them. */
const LFS_INSTALLS: readonly (string | null)[] = [
  'git-lfs clean -- %f',
  'git-lfs smudge -- %f',
  'git-lfs smudge --skip -- %f',
  'git-lfs filter-process',
  'git-lfs filter-process --skip',
];

/** The values git reads as false. */
const FALSE_VALUES: readonly string[] = ['false', 'no', 'off', '0', ''];

/**
 * Whether `setting` is asked about. `ownWorktree` is whether git's top level is the
 * first folder at or above the opened path that holds a `.git`, which is where a
 * submodule's `core.worktree` puts it. An include written as a path is quiet: what
 * is in the file it names is listed and judged with the rest (`git-settings.ts`).
 */
function isAsked({ key, value }: ListedSetting, ownWorktree: boolean): boolean {
  if (REWRITE.test(key)) {
    // Neither no value nor an empty one rewrites anything.
    return value ? UNREACHABLE.startsWith(value) : false;
  }
  if (LFS_FILTER.test(key) && LFS_INSTALLS.includes(value)) {
    return false;
  }
  // A key with no value becomes the text `null`, which git has nothing to expand in.
  if (isInclude(key) && isExpandedByGit(String(value))) {
    return true;
  }
  if (key === 'core.worktree' && ownWorktree) {
    return false;
  }
  return ASKED.some((pattern) => pattern.test(key));
}

/** The settings of `listed` to ask about, in the order listed. */
export function askedSettings(
  listed: readonly ListedSetting[],
  ownWorktree: boolean,
): ListedSetting[] {
  return listed.filter((setting) => isAsked(setting, ownWorktree));
}

/**
 * Whether the worktree's own configuration file is to be read too: **any**
 * `extensions.worktreeconfig` listed is true. Not the last one: git reads that
 * extension without following includes and the list follows them, so a later value
 * in an included file does not undo one git goes by. A key with no value is true,
 * and so is any value that is not one of git's words for false.
 */
export function readsWorktreeSettings(listed: readonly ListedSetting[]): boolean {
  return listed.some(
    ({ key, value }) =>
      key === 'extensions.worktreeconfig' &&
      (value === null || !FALSE_VALUES.includes(value.toLowerCase())),
  );
}
