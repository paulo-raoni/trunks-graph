import { commitWalk, orderOption, walksTags } from '../contracts/index';
import type { BranchSelection } from '../contracts/index';
import { isRefName } from '../core/page/index';
import {
  COMMIT_DETAILS_FORMAT,
  COMMIT_LOG_FORMAT,
  mailmapped,
  REFERENCE_FORMAT,
  STASH_FORMAT,
  TAG_DETAILS_FORMAT,
} from '../core/parse/index';

import { baseArgs, PARSING_CONFIGURATION } from './git-configuration';

export { PARSING_CONFIGURATION };

/**
 * Every git invocation this application makes, in one place.
 *
 * They are argument arrays and never command strings, and they are built here
 * rather than at each call site so that the whole of what this process runs can
 * be read at once — including by the reviewer checking what the user's own
 * configuration is allowed to keep doing.
 *
 * **What is overridden, and why.** Three configuration variables in every
 * invocation, one more in the reads of changed files and of a file's diff
 * ({@link CHANGED_FILE_CONFIGURATION}), and two more in a commit's details
 * ({@link commitDetailsArgs}), each because a user who has set it would otherwise
 * change the shape of the output rather than its content. A file's diff overrides
 * the rest of what it needs with options of `git diff` rather than settings
 * ({@link fileDiffArgs}). Every invocation also carries the settings that keep a
 * read from running what a repository names (`SAFE_CONFIGURATION` of
 * `./git-configuration.ts`). The three of every invocation that keep the shape:
 *
 * - `log.showSignature=false`. With it on, `git log` runs the signature verifier
 *   and writes its lines into the log output, between the records. They are not
 *   part of the format asked for, so the parser would read them as a record and
 *   fail on the first signed commit.
 * - `i18n.logOutputEncoding=UTF-8`. Git re-encodes a commit message to this
 *   encoding on the way out. The parser decodes UTF-8, so a user who has set a
 *   legacy encoding would otherwise get mojibake for every message with a
 *   character outside ASCII in it.
 * - `color.diff=never`. A file's diff is a patch, which `color.diff=always`
 *   colours: git 2.56.0 printed escape sequences in `git diff` with it and none
 *   with this override given as well (measured by E04-M02-S04, which
 *   `git-file-diff.spec.ts` holds). Before that slice no format read here asked
 *   for colour, and none of the five commands printed an escape sequence with `color.ui`,
 *   `color.branch`, `color.diff`, `color.status`, `color.decorate` or
 *   `color.showBranch` set to `always` (git 2.51.0, measured by E03-M01-S11;
 *   `src/adapters/git-colour.spec.ts` holds it for the commands as they are).
 *   But a `%C(…)` placeholder in a `git log` or `git stash list` format is
 *   coloured whenever colour is on, so the first format that used one would put
 *   escape sequences into a subject or a stash name for every user who has
 *   colour on. `color.diff` is the key those two commands read, and it outranks
 *   `color.ui`: with `-c color.ui=never` alone, a user's `color.diff=always`
 *   still coloured `%C(red)` in both (same measurement). Given on the command
 *   line, it also outranks the user's files and the `GIT_CONFIG_COUNT` and
 *   `GIT_CONFIG_PARAMETERS` variables, each of which was measured setting
 *   `color.diff=always` against it and losing. `for-each-ref` reads no colour
 *   key for its `%(color)` atoms (it coloured them only for `--color=always`)
 *   and porcelain `status` is never coloured, so a command added later that
 *   reads a key of its own, such as `git branch` and `color.branch`, needs that
 *   key overridden beside this one.
 *
 * **What is deliberately not overridden.** The locale is left alone, so git's
 * own diagnostics reach the user in the user's own language; every format read
 * here is a machine format that a locale does not move. `.mailmap` is turned
 * off with the command-line option `--no-use-mailmap` rather than by writing to
 * `log.mailmap`, in every list. A repository whose selection says `useMailmap`
 * has `.mailmap` applied by **the format** instead: `%aN`, `%aE`, `%cN` and `%cE`
 * in place of `%an`, `%ae`, `%cn` and `%ce` (`mailmapped` of
 * `src/core/parse/commit-log.ts`), because measured by the author of E01-M02-S05
 * (git 2.56.0, one scratch repository) `--use-mailmap` left `%an` and `%ae` as
 * written while `%aN` and `%aE` printed the mapped name and address with
 * `--no-use-mailmap` passed too, so a list differs from the unmapped one in its
 * `--format=` alone. `PersonTable` says which identity a page holds.
 */

/** Ask git whether this path is a repository at all. */
export function repositoryProbeArgs(repositoryPath: string): string[] {
  return [...baseArgs(repositoryPath), 'rev-parse', '--git-dir'];
}

/**
 * Ask git for the repository's top level: the directory the working tree is
 * rooted at, which a path of a changed file is relative to (E04-M01-S10).
 *
 * It carries the same configuration every list does (`baseArgs`).
 * `git-colour.spec.ts` holds it in its closed list of every list this module
 * exports, as it holds the `...Args` ones (E07-M01-S01).
 */
export function topLevelArguments(repositoryPath: string): string[] {
  return [...baseArgs(repositoryPath), 'rev-parse', '--show-toplevel'];
}

/** What a page shows when nothing was chosen: every branch, remote-tracking ones included. */
const EVERY_BRANCH: BranchSelection = { branches: null, showRemoteBranches: true };

/** The prefix of a local branch's full reference name. */
const LOCAL_BRANCHES = 'refs/heads/';

/** The prefix of a remote-tracking branch's full reference name. */
const REMOTE_BRANCHES = 'refs/remotes/';

/**
 * Whether one selected name is read: a local branch always, a remote-tracking
 * branch only while remote-tracking branches are shown, and only when the name is
 * one git's ref-name rules accept ({@link isRefName}); anything else never.
 *
 * The two checks make the list safe to put on a command line a renderer chose,
 * and each does a part of it. **The prefix**: a name that begins with
 * `refs/heads/` or `refs/remotes/` cannot begin with `-`, so no name can be read
 * by git as an option. **The ref-name rules**: the prefix alone let a revision
 * expression ride in behind a branch's name. Review round 04 of E03-M01 measured
 * `refs/heads/side...refs/stash` and `refs/heads/side..HEAD` passing it and git
 * reading the stash's and HEAD's commits; `isRefName` refuses both, because each
 * holds `..`, and with them every name holding the `~`, `^`, `:`, `@{` or
 * pattern characters the other revision expressions are made of. The fixtures
 * suite holds both of round 04's names on the `colour-config` fixture: the page
 * each selection gives holds neither the stash's commits nor HEAD's, where git
 * given the same names reads them (`git-colour.spec.ts`). A refused name is
 * dropped exactly as a name without either prefix is, and the rest of the
 * selection is read.
 *
 * **What neither check refuses.** A name that passes both is still resolved by
 * git's own rules for a name, which try it under `refs/`, `refs/tags/`,
 * `refs/heads/` and `refs/remotes/` as well as alone. So where `refs/heads/gone`
 * names no branch, a tag spelled `refs/heads/gone` — the reference
 * `refs/tags/refs/heads/gone` — is read in its place: git 2.51.0 printed that
 * tag's history for `log --ignore-missing refs/heads/gone --` on a scratch
 * repository with no branch `gone` (measured by E04-M01-S02). The Branches
 * dropdown builds a selection from the branches a page lists (E03-M01-S10), so
 * through it such a name can reach git only for a branch deleted since it was
 * chosen, in a repository holding a reference of that spelling; that is an
 * inference from how the dropdown builds names, not a measurement. That gap is
 * closed above this module: the utility process answers only a page whose own
 * reference listing names every name its log was given as a branch or a remote
 * branch (`readListed` of `src/app/repository-host.ts`, since E04-M01-S16).
 */
function isReadBranch(name: string, showRemoteBranches: boolean): boolean {
  return (
    (name.startsWith(LOCAL_BRANCHES) || (showRemoteBranches && name.startsWith(REMOTE_BRANCHES))) &&
    isRefName(name)
  );
}

/**
 * The revisions a page's log walks from.
 *
 * **Every branch** is read as **every local branch, every remote-tracking branch
 * while they are shown, every tag, and HEAD** — the same set a user sees
 * without having chosen anything. With remote-tracking branches shown, that is
 * exactly the list every page was read with before selections existed, which
 * `git-selection.spec.ts` holds to the argument.
 *
 * It is spelled out rather than written `--all`, and the reason is measurable:
 * on the `stash` fixture, `--all` returns four commits and this list returns
 * two, because `--all` walks `refs/stash` as well and a stash is two commits of
 * git's own making. Git documents `--all` as every reference under `refs/`, so
 * whatever else a host or a tool has put there — notes, replacements, a
 * `refs/pull/*` namespace — is walked too. Only the stash was measured here;
 * the rest follows from what `--all` is documented to mean.
 *
 * **The stashes** are rows of the page since E04-M01-S14 and are still not
 * walked. On every branch the list ends with the object name of each commit a
 * stash was made on, given by the caller from the stash list read before the
 * log, so that a commit only a stash reaches, such as one on a branch deleted
 * since, is read (the reference behaviour of that slice, item 4). The stash
 * itself is put in from the stash list (`interleaveStashes` of
 * `src/core/parse/stash-list.ts`), so the index and untracked-files commits git
 * makes for a stash are never read at all. On the `stash` fixture this list
 * still returns the two commits it returned before, and the page holds three
 * rows, the stash among them (`git-page.spec.ts`). A name here is forty
 * hexadecimal digits read from git's own output, so it cannot be read as an
 * option. With `viaStdin` they are the lines of git's standard input instead
 * of arguments (see {@link commitLogArgs}). Under a selection none is given, and the slice document says what a
 * selection shows of a stash.
 *
 * **A selection** is read as the selected names alone, each a full reference
 * name, so a tag or a local branch of the same short name is never read in its
 * place: with a tag `side` beside a branch `side`, git 2.51.0 resolves `side` to
 * the tag and warns that it is ambiguous, and resolves `refs/heads/side` to the
 * branch (measured by E03-M01-S09 on a scratch repository).
 *
 * **With `viaStdin`** the selected names are the lines of git's standard input
 * instead of arguments, and `--stdin` takes their place. Windows refuses a
 * process whose command line is past 32 767 characters, and one argument a name
 * reached that: with 53-character names, 400 and 500 of them were read and 600
 * and more answered `spawn ENAMETOOLONG` (review round 08 of E04-M01, git
 * 2.51.0). Every name begins `refs/heads/` or `refs/remotes/`
 * ({@link isReadBranch}), so no line begins with `-` and none can be read as an
 * option, and none is `--`, which ends the revisions on standard input. Git's
 * documentation at tag v2.25.0 (`rev-list-options.txt`, read on 2026-11-11)
 * says `--stdin` reads the revisions "in addition to the '<commit>' listed on
 * the command line", and that `--ignore-missing`, "upon seeing an invalid
 * object name in the input", pretends "the bad input was not given". Git 2.51.0
 * skipped a line that resolves to nothing silently (review round 08 of E04-M01,
 * probe R1), and `git-selection.spec.ts` holds it.
 *
 * `--ignore-missing` is what lets a name be given that resolves to nothing. On
 * every branch that name is `HEAD`: in a repository with no commits yet, HEAD
 * resolves to nothing and naming it would otherwise be a fatal error rather
 * than an empty page. Under a selection it is a branch deleted since it was
 * chosen, which is skipped, and a selection whose every name is skipped reads
 * nothing: git 2.51.0 printed no commit for `--ignore-missing refs/heads/gone`
 * and exited 0, and printed the other branch's history alone for
 * `--ignore-missing refs/heads/gone refs/heads/side`, and it failed with `bad
 * revision` without `--ignore-missing` (measured by E03-M01-S09 on a scratch
 * repository; the fixture suite holds the first two on the `remotes` fixture).
 */
function revisionArgs(
  selection: BranchSelection,
  stashBases: readonly string[],
  viaStdin: boolean,
): string[] {
  if (selection.branches === null) {
    let tips = stashBases;
    if (viaStdin) {
      tips = stashBases.length > 0 ? ['--stdin'] : [];
    }
    return [
      '--branches',
      ...(walksTags(selection) ? ['--tags'] : []),
      ...(selection.showRemoteBranches ? ['--remotes'] : []),
      ...(commitWalk(selection).includeCommitsMentionedByReflogs ? ['--reflog'] : []),
      '--ignore-missing',
      'HEAD',
      ...tips,
    ];
  }
  return viaStdin
    ? ['--ignore-missing', '--stdin']
    : ['--ignore-missing', ...readBranches(selection.branches, selection.showRemoteBranches)];
}

/** The selected names that are read (see {@link isReadBranch}), in the order given. */
function readBranches(branches: readonly string[], showRemoteBranches: boolean): string[] {
  return branches.filter((name) => isReadBranch(name, showRemoteBranches));
}

/**
 * Whether the log of a page under `selection` has any revision to walk from.
 *
 * It has none when a selection names no branch that is read. Git's log, given
 * no revision at all, walks HEAD — measured with git 2.51.0, where
 * `log --ignore-missing --` printed HEAD's history — so a selection naming
 * nothing would show HEAD's history rather than the nothing it names. The
 * adapter asks this before it runs the log, and does not run it when the answer
 * is no.
 */
export function selectsAnyRevision(selection: BranchSelection = EVERY_BRANCH): boolean {
  return (
    selection.branches === null ||
    selection.branches.some((name) => isReadBranch(name, selection.showRemoteBranches))
  );
}

/**
 * Read the newest `limit` commits of the branches `selection` shows.
 *
 * Which revisions those are is {@link revisionArgs}'s to say, and its comment
 * says why each is there. `stashBases` are the object names of the commits the
 * stashes were made on (`stashBaseNames` of `src/core/parse/stash-list.ts`),
 * given on every branch only.
 *
 * **`viaStdin`** puts those names, or under a selection the selected names
 * ({@link revisionArgs}), on git's standard input, one a line, and `--stdin`
 * takes their place among the arguments when there are any. Git's
 * documentation of `--stdin` (`rev-list-options.txt` at tag v2.25.0, read on
 * 2026-11-10) says: "In addition to the <commit> listed on the command line,
 * read them from the standard input." Each name is forty characters, and Windows
 * refuses a process whose command line is past 32 767, which about 800 stashes
 * each on a commit of its own reached (review round 07 of E04-M01). The caller
 * writes the names as the run's `input` (`revisionInput`).
 *
 * **`--date-order`, so no commit is listed before any of its children**
 * (E04-M01-S14, scope 10). Without an ordering option git's walk takes commits
 * by commit time, and two tips of one second can be taken parent first: on a
 * scratch repository whose `main two` and its child `on gone`, on `gone`, share
 * a commit time, git 2.51.0 listed `main two` first for
 * `log refs/heads/main refs/heads/gone`, and the page drew `on gone` as a dot
 * with no line to its parent; with `--date-order` it listed `on gone` first.
 * Git documents `--date-order`, `--author-date-order` and `--topo-order` alike as
 * showing no parent before all its children, which the layout relies on, so the
 * order is the selection's (`orderOption` of `src/contracts/commit-walk.ts`) and
 * every one keeps children first. `--date-order` is the default and otherwise
 * keeps commit-time order, which is the order the stash rows are put in by
 * (`interleaveStashes`); the measurements, the cost to the first page and the
 * choice against `--topo-order` are in the slice document of E04-M01-S14, and the
 * other two orders are in that of E01-M02-S05.
 *
 * **`--first-parent`** is passed when the selection only follows first parents,
 * and the format asks for the names `.mailmap` maps when it uses one (see the
 * head of this file).
 */
export function commitLogArgs(
  repositoryPath: string,
  limit: number,
  selection: BranchSelection = EVERY_BRANCH,
  stashBases: readonly string[] = [],
  viaStdin = false,
): string[] {
  const walk = commitWalk(selection);
  return [
    ...baseArgs(repositoryPath),
    'log',
    '-z',
    `--format=${formatFor(COMMIT_LOG_FORMAT, walk.useMailmap)}`,
    '--date=raw',
    '--no-use-mailmap',
    orderOption(walk.commitOrder),
    ...(walk.onlyFollowFirstParent ? ['--first-parent'] : []),
    `--max-count=${String(limit)}`,
    ...revisionArgs(selection, stashBases, viaStdin),
    '--',
  ];
}

/**
 * List the commits `commitLogArgs` will list under a selection that follows only
 * first parents, and nothing else: `git rev-list --first-parent` with the very
 * revisions the log is given and the same standard input, with no count, no
 * format and no order. `git log --first-parent` prints both parents of a merge
 * while it never lists the second's history, so the page asks this first which
 * later parents it will draw (`src/core/parse/listed-parents.ts`).
 */
export function listedArgs(
  repositoryPath: string,
  selection: BranchSelection,
  stashBases: readonly string[],
  viaStdin: boolean,
): string[] {
  return [
    ...baseArgs(repositoryPath),
    'rev-list',
    '--first-parent',
    ...revisionArgs(selection, stashBases, viaStdin),
    '--',
  ];
}

/** `format`, asking for the names and addresses `.mailmap` maps when `useMailmap`. */
function formatFor(format: string, useMailmap: boolean): string {
  return useMailmap ? mailmapped(format) : format;
}

/**
 * Read every reference that decorates a commit: the local branches, the
 * remote-tracking ones while they are shown, and the tags while they are shown.
 *
 * It reads them whatever branches are selected, so a reference that is not
 * selected still labels a commit a selected branch reaches; a reference whose
 * commit is not on the page points at `UNKNOWN_INDEX`, as every reference past a
 * page always has.
 */
export function referenceArgs(
  repositoryPath: string,
  showRemoteBranches = true,
  showTags = true,
): string[] {
  return [
    ...baseArgs(repositoryPath),
    'for-each-ref',
    `--format=${REFERENCE_FORMAT}`,
    'refs/heads',
    ...(showRemoteBranches ? ['refs/remotes'] : []),
    ...(showTags ? ['refs/tags'] : []),
  ];
}

/**
 * Read one tag (E05-M01-S02): `git for-each-ref` asked for the fields
 * {@link TAG_DETAILS_FORMAT} names, for `name`, a full name under `refs/tags/` that
 * {@link isRefName} accepted, so it is never read as an option. `for-each-ref`
 * matches a pattern up to a slash, so the output may list the tags below the
 * name too, and the parser takes the record of the name itself
 * (`src/core/parse/tag-details.ts`).
 */
export function tagDetailsArgs(repositoryPath: string, name: string): string[] {
  return [...baseArgs(repositoryPath), 'for-each-ref', `--format=${TAG_DETAILS_FORMAT}`, name];
}

/**
 * Write an archive of the tree of `reference` (E05-M01-S02): `git archive` in
 * `format`, written to the file `output`, each option one argument, and the
 * reference last. The reference is a full name under `refs/heads/`,
 * `refs/remotes/` or `refs/tags/` that {@link isRefName} accepted, so it is not read
 * as an option, and it is the only tree-ish given, so git reads nothing after it
 * as a path. No `--prefix` is given, so the archive holds the tree's own paths.
 * `output` is not the file the person chose but one beside it
 * (`src/adapters/git-archive.ts`), because git creates the output before it
 * resolves the reference.
 */
export function archiveArgs(
  repositoryPath: string,
  format: string,
  output: string,
  reference: string,
): string[] {
  return [
    ...baseArgs(repositoryPath),
    'archive',
    `--format=${format}`,
    `--output=${output}`,
    reference,
  ];
}

/**
 * Read the stash entries, each as the commit a page row is made of: its name,
 * then the fields a log record has, with raw dates and the identities as git
 * recorded them (`--no-use-mailmap`), as the page's log reads them, because a
 * stash is a row of the page beside them (E04-M01-S14); with `useMailmap` the format asks
 * for the mapped names (see the head of this file). `git stash list` hands
 * every option after `list` to `git log`, which git documents as its
 * `<log-options>`.
 */
export function stashArgs(repositoryPath: string, useMailmap = false): string[] {
  return [
    ...baseArgs(repositoryPath),
    'stash',
    'list',
    '-z',
    `--format=${formatFor(STASH_FORMAT, useMailmap)}`,
    '--date=raw',
    '--no-use-mailmap',
  ];
}

/**
 * Read the working tree.
 *
 * `--untracked-files=all` rather than git's default `normal`, because
 * `WorkingTree.untrackedFileCount` is documented as files: the default reports an
 * untracked directory as one entry, so a directory of forty new files would be
 * counted as one.
 *
 * `--ignore-submodules=dirty`, here and in every read of the working tree's
 * changes, so that no submodule's own settings are read. A submodule whose only
 * change is edited files is not listed as changed; one checked out at another
 * commit is.
 */
export function statusArgs(repositoryPath: string): string[] {
  return [
    ...baseArgs(repositoryPath),
    'status',
    '--porcelain=v2',
    '--branch',
    '--untracked-files=all',
    '--ignore-submodules=dirty',
    '-z',
  ];
}

/**
 * The configuration both reads of changed files override, ahead of the command:
 * `diff.relative=false`, because with `diff.relative=true` a repository opened
 * from a folder inside it lists only the files under that folder, by paths
 * relative to it: git 2.51.0 listed `in.txt` alone for a commit that changed
 * `out.txt` and `sub/in.txt`, run from `sub`, and both by their whole paths with
 * `--no-relative` (measured by E04-M01-S06 on a scratch repository).
 *
 * A setting and not that option, because the option is first documented by git
 * 2.28.0 and git 2.25 is the stated requirement (`docs/SETUP.md`). The setting is
 * first documented by 2.28.0 as well, so a git older than that has no
 * `diff.relative` to guard against, and reads a key it does not know as nothing:
 * git documents `-c` as overriding the configuration files, and git 2.51.0 ran
 * `log` with `-c no.such.key=1` as without it. Each version is read from git's own
 * documentation at its release tag (E04-M01-S16's slice document).
 *
 * Two settings that look as though they need the same were measured and do not:
 * a `diff.<driver>.textconv` changed a patch and left `--numstat`'s counts as they
 * were, in `log` and in `diff`, and `notes.displayRef` added nothing to a
 * `--format` that does not ask for `%N` (measured by E04-M01-S06).
 */
const CHANGED_FILE_CONFIGURATION = ['-c', 'diff.relative=false'];

/**
 * The options both reads of changed files share, after the revisions they are
 * given: the changed files as `--raw` entries and `--numstat` line counts, every
 * path ended by a NUL (`-z`) and written as it is, renames detected (`-M`).
 */
const CHANGED_FILE_OPTIONS = ['--raw', '--numstat', '-z', '-M'];

/**
 * Read one commit's details, its changed files with them, in one process.
 *
 * The log of `hash` alone (`-1`), its header in {@link COMMIT_DETAILS_FORMAT}
 * with raw dates and the identities as git recorded them (`--no-use-mailmap`,
 * as a page reads them).
 *
 * **A merge's files are against its first parent**, so a merge lists what it
 * brought to the branch it was made on: `-m --first-parent`, which git 2.25's
 * documentation of `-m` names as showing "only diff against the first parent".
 * `--first-parent` changes nothing else here, because `-1` shows `hash` itself.
 * And `-c log.diffMerges=first-parent`, because from git 2.32.0 that setting
 * chooses what `-m` shows: with `log.diffMerges=combined`, git 2.51.0 printed a
 * merge with no changed file at all under `-m --first-parent --raw`, and its files
 * against the first parent with the override (measured by E04-M01-S16 on a
 * scratch repository).
 *
 * **A root commit's files are against the empty tree**: `-c log.showRoot=true`.
 * With `log.showRoot=false`, git 2.51.0 printed a root commit with no changed
 * file at all, and every file as added with the override (measured by
 * E04-M01-S16; S06 measured the same of `--root`, an option git 2.25's
 * `git log` documentation does not name).
 *
 * `hash` is put on the command line only once `detailsTargetOf` of
 * `src/contracts/commit-details.ts` has found it a full object name, so it can
 * never be read as an option.
 */
export function commitDetailsArgs(
  repositoryPath: string,
  hash: string,
  useMailmap = false,
): string[] {
  return [
    ...baseArgs(repositoryPath),
    ...CHANGED_FILE_CONFIGURATION,
    '-c',
    'log.showRoot=true',
    '-c',
    'log.diffMerges=first-parent',
    'log',
    '-1',
    `--format=${formatFor(COMMIT_DETAILS_FORMAT, useMailmap)}`,
    '--date=raw',
    '--no-use-mailmap',
    '-m',
    '--first-parent',
    ...CHANGED_FILE_OPTIONS,
    hash,
    '--',
  ];
}

/**
 * Read the uncommitted changes of every tracked path: the working tree, staged or
 * not, against `base`, which is HEAD's commit as the status named it, or the
 * empty tree when HEAD has none yet (`src/core/parse/uncommitted-files.ts`).
 * Untracked files are the status's to list (`statusArgs`).
 */
export function uncommittedDiffArgs(repositoryPath: string, base: string): string[] {
  return [
    ...baseArgs(repositoryPath),
    ...CHANGED_FILE_CONFIGURATION,
    'diff',
    ...CHANGED_FILE_OPTIONS,
    '--ignore-submodules=dirty',
    base,
    '--',
  ];
}

/**
 * Ask git where a file's diff is read (E04-M02-S04): the repository's top level,
 * then, for a commit, every parent of `hash` (`<hash>^@`, none for a root
 * commit), or, for the uncommitted changes (`hash` `null`), HEAD's commit when HEAD
 * has one. `--revs-only` is what makes a HEAD with no commit yet print nothing
 * rather than fail: git 2.56.0 printed the top level alone for it, and exited 0
 * (measured by E04-M02-S04 on a scratch repository).
 *
 * `hash` is put on the command line only once `detailsTargetOf` has found it a
 * full object name, and `^@` after it is this module's own, so it can never be read
 * as an option. A tree's or a blob's name, or one the repository does not hold,
 * fails with git's own message.
 */
export function diffPlaceArgs(repositoryPath: string, hash: string | null): string[] {
  return [
    ...baseArgs(repositoryPath),
    'rev-parse',
    '--show-toplevel',
    ...(hash === null ? ['--revs-only', 'HEAD'] : [`${hash}^@`]),
  ];
}

/**
 * What kind of object `name` is (`<revision>:<path>`, or `:0:<path>` for the index),
 * which `git cat-file -t` prints as `blob`, `tree` or `commit`. Used only where
 * every pathspec is literal and the diff cannot leave a folder's files out of a
 * file's: `fileDiffPathspecs` of `src/core/parse/file-diff.ts`. `name` is built
 * from an object name read from git's own output and a path the main process
 * checked, and is not an option however it begins.
 */
export function objectTypeArgs(top: string, name: string): string[] {
  return [...baseArgs(top), 'cat-file', '-t', name];
}

/**
 * Read the bytes of the file `path` as the commit `revision` holds it
 * (`git cat-file blob <revision>:<path>`, E04-M02-S06): the commit's own blob, with
 * no filter, no textconv and no end-of-line conversion applied. A path the commit
 * does not hold, and a submodule's entry, end git with status 128. `revision` is an
 * object name read from git's own output, checked by `diffPlaceOf`, so
 * `<revision>:<path>` is never read as an option; the path was checked by the main
 * process.
 */
export function fileAtRevisionArgs(top: string, revision: string, path: string): string[] {
  return [...baseArgs(top), 'cat-file', 'blob', `${revision}:${path}`];
}

/**
 * The options of a file's diff, each because a user's own configuration or
 * environment would otherwise change what the patch holds or replace it:
 *
 * - `--no-ext-diff`: with `diff.external` set, git 2.56.0 printed that program's
 *   output and no patch;
 * - `--no-textconv`: a `diff.<driver>.textconv` changed the patch's lines;
 * - `--submodule=short`: with `diff.submodule=log` or `diff`, a submodule's change
 *   was printed as a `Submodule …` line and no section;
 * - `-M`: renames detected, as the list of changed files detects them, whatever
 *   `diff.renames` says;
 * - `-U3`: three lines of context, whatever `diff.context` says;
 * - `--inter-hunk-context=0`: with `diff.interHunkContext=10`, two hunks eight
 *   lines apart were printed as one.
 *
 * And `--ignore-submodules=dirty`, so that git does not run `status` inside a
 * submodule (`statusArgs`).
 *
 * Each was measured by E04-M02-S04 on scratch repositories and is held by
 * `git-file-diff-configuration.spec.ts`. `GIT_DIFF_OPTS=--unified=10` widened the
 * context to ten lines with `-U3` given as well, and nothing on the command line
 * was found that it does not outrank; the slice document records it.
 */
const FILE_DIFF_OPTIONS = [
  '--no-ext-diff',
  '--no-textconv',
  '--submodule=short',
  '--ignore-submodules=dirty',
  '-M',
  '-U3',
  '--inter-hunk-context=0',
];

/**
 * Read one file's diff between `base` and `revision`, or the working tree when
 * `revision` is `null`, run in the repository's top level `top` so that each of
 * `pathspecs` is a path from the top level as the list of changed files gives it
 * (`fileDiffPathspecs` of `src/core/parse/file-diff.ts` makes each one literal
 * and takes a folder of the same name out).
 *
 * It carries {@link CHANGED_FILE_CONFIGURATION}, as both reads of changed files
 * do, so it runs under the same overrides as the list that named the file. Run
 * from the top level, `diff.relative=true` would change nothing; run from a folder
 * inside it, git 2.56.0 printed nothing for a file outside that folder with
 * `diff.relative=true` and `:(top,literal)` (measured by the task's critic).
 *
 * `base` and `revision` are object names read from git's own output, checked by
 * `diffPlaceOf`, or the empty tree, and the pathspecs come after `--`.
 */
export function fileDiffArgs(
  top: string,
  base: string,
  revision: string | null,
  pathspecs: readonly string[],
): string[] {
  return [
    ...baseArgs(top),
    ...CHANGED_FILE_CONFIGURATION,
    'diff',
    ...FILE_DIFF_OPTIONS,
    base,
    ...(revision === null ? [] : [revision]),
    '--',
    ...pathspecs,
  ];
}

/**
 * Read the diff of a file moved into a folder of its own name, or out of it
 * (E04-M02-FIX-08), as the two files themselves: `<base>:<oldPath>` against
 * `<revision>:<path>`, or against `:0:<path>`, the file the index holds at stage 0,
 * when `revision` is `null`. Two blobs are named and no pathspec is given. The stage
 * is named so that a path starting with a digit from 0 to 3 and a colon is not read
 * as a stage and another path (E04-M02-FIX-10).
 *
 * Git pairs renames only among the paths it is given, so over the pathspecs of the
 * two paths it paired the old path with another file below the folder that was
 * more like it, and answered that file's diff (measured by the reviewer of
 * REVIEW-06, B-06). Here nothing can be paired: the two sides are named.
 *
 * `base` and `revision` are object names read from git's own output, checked by
 * `diffPlaceOf`, so `<name>:<path>` is never read as an option; the paths were
 * checked by the main process. A `--` ends the revisions, so that a file of the
 * working tree named like `<name>:<path>` cannot make the argument ambiguous.
 */
export function fileMoveDiffArgs(
  top: string,
  base: string,
  revision: string | null,
  oldPath: string,
  path: string,
): string[] {
  return [
    ...baseArgs(top),
    ...CHANGED_FILE_CONFIGURATION,
    'diff',
    ...FILE_DIFF_OPTIONS,
    `${base}:${oldPath}`,
    `${revision ?? ':0'}:${path}`,
    '--',
  ];
}

/**
 * Ask whether the file `path` of the working tree differs from the index's
 * (`--quiet`, which ends git with status 1 when it does). A moved file's diff in
 * the uncommitted changes is read from the index (`fileMoveDiffArgs`), which is
 * the working tree's only while this prints nothing. The pathspec is `:(literal)`
 * unless `literal` says git reads every pathspec so already.
 */
export function fileUnstagedArgs(top: string, path: string, literal: boolean): string[] {
  return [
    ...baseArgs(top),
    ...CHANGED_FILE_CONFIGURATION,
    'diff',
    '--no-ext-diff',
    '--ignore-submodules=dirty',
    '--quiet',
    '--',
    literal ? path : `:(literal)${path}`,
  ];
}

/**
 * Ask git which diff tools its configuration names (E04-M02-S11): every value of
 * `diff.tool`, `diff.guitool`, `merge.tool` and `merge.guitool`, as `key`, a line
 * feed, `value` and a NUL, which `diffToolOf` of `src/core/parse/diff-tool.ts` reads.
 * Run in the top level, so that the repository's own configuration is read. Git
 * ends with status 1 when none of the keys is set.
 */
export function diffToolArgs(top: string): string[] {
  return [...baseArgs(top), 'config', '-z', '--get-regexp', '^(diff|merge)\\.(gui)?tool$'];
}

/**
 * Ask whether `base` and `revision` differ at all, which `--quiet` answers with
 * git's exit status: 0 for no change, 1 for a change (E04-M02-S11). Both are object
 * names the reader checked, so neither can be read as an option.
 */
export function directoryDiffCheckArgs(top: string, base: string, revision: string): string[] {
  return [...baseArgs(top), 'diff', '--no-ext-diff', '--quiet', base, revision, '--'];
}

/**
 * Open the changes between `base` and `revision` in `tool`, as one directory on
 * each side (E04-M02-S11). **`--tool=` is always given**, so that git never guesses
 * a tool, which with none configured it did, and started `vim` (measured on
 * 2026-12-04, git 2.56.0.windows.4). `tool` is read from git's own configuration and
 * is one argument, whatever it holds; `base` and `revision` are object names the
 * reader checked, and the revisions are given in full, never as `<revision>^!`,
 * which compared a root commit with the working tree. **`--no-symlinks` is always
 * given**: with the right-hand commit equal to HEAD's and the working files unchanged,
 * git made each right-hand file a link to the working file, and on the Windows runner of
 * continuous integration it could not make the link and ended, after the reply was given
 * and before the tool ran (measured 2026-12-04, git 2.56.1.windows.1; the slice document
 * has git's message). Copies need no link. The configuration of {@link baseArgs} reaches
 * the tool through `GIT_CONFIG_PARAMETERS`.
 */
export function directoryDiffArgs(
  top: string,
  tool: string,
  base: string,
  revision: string,
): string[] {
  return [
    ...baseArgs(top),
    'difftool',
    '--dir-diff',
    '--no-prompt',
    '--no-symlinks',
    `--tool=${tool}`,
    base,
    revision,
    '--',
  ];
}

/** How the settings are listed. */
const LISTING = ['--show-origin', '--includes', '-z', '--list'];

/**
 * List the settings the repository's own configuration holds, includes followed:
 * for each, the file it was read from and a NUL, then `key`, a line feed, `value`
 * and a NUL, a key with no value without the line feed. `--local`, `--worktree` for
 * the worktree's own file, or `--file` for one a conditional include names
 * (E02-M04-S01, `./git-settings.ts`).
 */
export function settingsArgs(repositoryPath: string, file: string): string[] {
  return [...baseArgs(repositoryPath), 'config', file, ...LISTING];
}

/** Ask git where the worktree's own configuration file is, whether or not it exists. */
export function worktreeSettingsFileArgs(repositoryPath: string): string[] {
  return [...baseArgs(repositoryPath), 'rev-parse', '--git-path', 'config.worktree'];
}

/**
 * The standard input that goes with `commitLogArgs(…, true)`: one name a line,
 * the stash bases on every branch and the selected names that are read under a
 * selection, in the order the command line would have given them.
 */
export function revisionInput(
  selection: BranchSelection,
  stashBases: readonly string[],
): string | undefined {
  const names =
    selection.branches === null
      ? stashBases
      : readBranches(selection.branches, selection.showRemoteBranches);
  return names.length > 0 ? `${names.join('\n')}\n` : undefined;
}
