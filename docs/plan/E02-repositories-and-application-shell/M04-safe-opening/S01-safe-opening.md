# E02-M04-S01: Safe opening

Reading a repository runs no program the repository's own settings name and contacts no network. Where git
offers no switch for that, the person is asked once before git reads the repository. The settings the person is
asked about are the ones every read obeys, and no path git printed is acted on as another path than the one
checked.

## What is guaranteed

For every git process a read starts:

- `core.fsmonitor` is empty, `safe.bareRepository` is `explicit`, `lfs.url` is `invalid` and `core.hooksPath` is
  the null device, given on the command line beside the other configuration every invocation carries
  (`src/adapters/git-configuration.ts`), so no hook in a repository's hooks folder runs;
- no transport is allowed, no missing object is fetched and nothing prompts, whatever the person's environment
  says, and `GIT_CONFIG` is removed with the variables that redirect what git reads
  (`src/adapters/git-process.ts`);
- the changes inside a submodule are not looked into, so a submodule's own settings are not read for them;
- no external diff is passed to the checks that only ask whether something changed, and the revisions of the
  directory diff end with `--`;
- git is looked for in the absolute entries of `PATH` only.

`safe.bareRepository` is read by git 2.38 and later, and `GIT_NO_LAZY_FETCH` by git 2.45 and later: each is in
git's documentation at that tag and not in the one before. An older git ignores it; a lazy fetch is stopped there
by the transports not being allowed.

The list of spell-checker languages is emptied before the first window, so no dictionary is asked for over the
network. Measured on 2026-12-25 on Linux with a local listener set as the application's proxy: no connection to a
dictionary host.

Before each read of a repository (the page, the details, a file's place, a file's diff, the diff tool, a tag's
details and an archive), the repository's own settings are read with their included files. When one of them is on
the list below, the read is refused and the person is asked, unless they already answered for exactly those
settings.

Settings are read by one git process and the repository by others, not all of them run in the same folder. So two
more things hold (`src/adapters/git-stable-path.ts`):

- **One file for every process.** Before git reads the settings, every path it goes through to them is followed one
  component and one link at a time: `.git` of each folder from the one opened up to the repository, the folder a
  `.git` file names, the folder `commondir` names, `config`, `config.worktree` and the file every include names,
  whether or not it exists. A path that enters `/proc` or `/dev`, needs more than 40 links, or cannot be followed
  for a reason other than being absent refuses the repository. So does, on Windows, a path written `\x` or `C:x`,
  and an include that names something that is neither a file nor a folder. Any other link is followed: tools make
  `.git` and `.git/config` links.
- **One repository for every read.** The top level git prints is used by a file's place, a file's diff, the diff
  tool and an archive only when it is UTF-8 and the first folder at or above it that holds `.git` is the first at
  or above the folder opened. A folder holding a `HEAD`, met before any `.git`, counts as none.

## Why the list is closed

Tools write sections of their own names into a repository's configuration, and an ordinary repository must not be
asked about. So the check names what asks and lets the rest be (`src/core/trust/asked-settings.ts`):

- a clean, smudge or process filter, except the exact values `git lfs install --local` writes;
- the command of a hook the configuration defines (`hook.<name>.command`);
- the programs of git-lfs extensions and transfer agents, of the diff and merge tools, of an archive format and
  of `gpg`;
- an address rewrite that would change the address given to git-lfs;
- a conditional include on a remote's address;
- an include that only git can expand: one that begins with `%`, or with `~` and a user's name;
- a working tree, ignore file, attributes file, mailmap, diff order file or large-file store named by path. A
  working tree is not asked about only when git's top level is the folder that holds `.git`, as a submodule's is.

An include written as a relative path, an absolute one or `~/` is quiet, and what is in the file it names is
judged with the rest. **A conditional include is judged as though its condition held**, because a condition can
hold for one process and not for another: the file it names is listed with `git config --file`, and so is the file
of a condition found in it, each once. So an ordinary `gitdir` or `onbranch` include is quiet, a setting on the
list in its file asks whatever the branch or the folder, and the list reads the same whether the condition holds.

## Where the check stands

The check is put around the repository reader where the process that reads repositories makes it
(`src/adapters/git-trust.ts`, `src/app/repository-host.ts`). The object it returns is written out member by
member, so a read added to the port does not compile until it is checked too. Nothing is remembered between
reads: a setting added while a repository is open refuses the next read, and the window says the settings changed.

The settings are read with `git config --local --show-origin --includes`, and with `--worktree` as well when any
`extensions.worktreeconfig` listed is true and the worktree's file exists. A repository whose settings cannot be
read is not read.

That read costs one git process, one more for a worktree file's path, one for each file a conditional include leads to
and one for the top level where `core.worktree` is set. A page's reads run without asking first whether the path is a repository, and `git rev-parse --git-dir` runs only when one of them
fails (`src/adapters/git-page.ts`). If it fails too, its failure is the answer; otherwise the read's own is.
`test/e2e/budgets-git.spec.ts` counts the processes of an open, a refresh and a load more against
`perf/baselines.json`.

## The question and the answer

The main process asks with a message box of the system, so the page cannot answer. `Don't open` is the default.
The box lists the settings, cuts a long value or a long list and says that it did. `Trust and open` is kept in
the folder `trusted-repositories` of the profile, by the path opened and the SHA-256 of the whole list
(`src/app/trust.ts`). A record that cannot be read is no answer; one that cannot be written does not stop the
open.

An answer covers the settings listed. It does not cover what is inside the programs they name, and it does not
tell one folder from another later put at the same path with the same settings.

## What is given up

- A partial clone's missing objects are not fetched: what needs one says that it could not be read. A diff tool
  started by the application inherits the same environment, so it cannot fetch either.
- A submodule with changes of its own and no new commit is not shown as changed.
- A diff tool started by the application, and any git it starts, runs no hook from a hooks folder either.
- A repository that turns the worktree file on only in an included file, and has a linked worktree, is not
  opened: git refuses to list that file.
- A folder shaped as a bare repository, or a folder inside `.git`, is answered with git's own message about
  `safe.bareRepository`, under the headline for a folder that is not a repository. A git that allows the folder
  inside `.git` says that it needs a work tree instead (measured on Linux: 2.43.0 the former, 2.47.3 and 2.55.0
  the latter).
- A repository whose settings are reached through `/proc` or `/dev` is not read.
- In a folder whose name is not UTF-8 no file, diff, diff tool or archive is read; the graph is.
- Those four reads are refused as well where the working tree is named outside the repository, and where the
  folder opened, or one between it and the top of the repository, holds a file or folder named `HEAD`.

## When git changes

A new version of git can add settings that name programs, and new ways of reading a repository. To look again,
read the version's release notes and `git help config` for keys that name a command or a path, and add each to the
list with its case in `src/core/trust/asked-settings.test.ts`. `src/adapters/git-reading.spec.ts` and
`src/adapters/git-trust.spec.ts` run against the git of the machine.
