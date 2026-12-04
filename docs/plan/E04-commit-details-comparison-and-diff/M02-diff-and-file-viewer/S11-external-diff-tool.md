# E04-M02-S11 · A commit's changes in the external diff tool

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S11 the external diff tool

A commit's file menu in the Commit Details View now ends with one more entry, `Open External Directory Diff`. Choosing it
starts the diff tool the person configured for git on the whole commit, one folder of the files each side holds, and
gives the window back at once: the tool, and the `git difftool` that runs it, are not waited for and are not ended by
this application. No new view, no new store: one channel, `repository:directory-diff`, one bridge method, and three git
commands behind it.

Every measurement below was taken by this slice on 2026-12-04 on the development machine (Windows, git
2.56.0.windows.4, Electron 44.3.0), in scratch repositories and folders outside this repository that were removed
afterwards, with the user's global and system git configuration hidden (`GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL` an
empty file), unless it names another author. The command of each is given with it.

## What comes from `docs/PLAN.md` and what is a choice

- **From `docs/PLAN.md` §2 (E04, lines 207 to 208): "a directory diff opens in the user's `diff.tool` or `diff.guitool`."**
  That is the whole of what the plan says, and the label `Open External Directory Diff` traces to it: *directory diff*
  is its phrase, and *external* says the tool is not this application's.
- **From the Marketplace page of Git Graph** (the task's author read its listing and settings list on 2026-12-04; this
  slice did not read the page again): nothing. The author found no mention of an external diff tool, a directory diff,
  `diff.tool` or `diff.guitool`, of where such an action is offered, or of what it does when no tool is configured. The
  page's Changelog tab did not load through the author's fetch and was not read. **No label was taken from the
  reference's interface, which was never observed.**
- **Choices of this slice**, because neither source says: where the entry is offered, its label's wording beyond the
  plan's phrase, how the tool is chosen, every refusal's sentence, and that the reply comes when the tool has started.

## Which file's menu offers the entry

| menu | the entry |
| --- | --- |
| a changed file of a commit (any status, any kind of file) | last entry, after `Copy Relative File Path` |
| a changed file of a stash (its tracked and its untracked files) | last entry, because a stash is a commit |
| a changed file of the uncommitted changes | none: there is no commit to open |

The label says *Directory* because it opens **the whole commit**, not the file whose menu it is in. Under a stash the
entry opens the stash commit against its first parent, which is the pair its tracked files are listed against; **the
stash's untracked files are in its third parent and are not part of the pair**, so they do not appear in the tool.

**Why no other place was used.** The owner may overrule this.

- *A commit menu on the graph's rows* does not exist: the only context menus are the files pane's and its options menu,
  and building the first commit menu is E05's, whose epic holds the actions a commit's menu carries.
- *A fifth button in the details' controls column* does not fit at `MIN_DETAILS_HEIGHT`: the column holds 22-pixel
  buttons with a gap of 2 and a top padding of 4, so five need 4 + 5 × 22 + 4 × 2 = 122 pixels before the area's border,
  against a minimum height of 120 (arithmetic from the stylesheet, not measured in a window).
- *A line in the info pane* changes what nineteen end-to-end suites read (`grep -l` over `.details__info`).

## The request and which tool

`directoryDiffRequestOf` (`src/contracts/directory-diff.ts`) accepts `{ target }` only for a target of kind `commit` that
`detailsTargetOf` accepts, and answers a new object of that one field. Every other value is refused by the main process,
before the utility process is asked anything, with `The external diff tool opens the changes of a commit only.`

`diffToolOf` (`src/core/parse/diff-tool.ts`) reads the output of
`git config -z --get-regexp '^(diff|merge)\.(gui)?tool$'`, run in the repository's top level, and answers the tool
`git difftool --gui` would pick, or `null`. Measured, by running git in a scratch repository:

- **The output's form.** `git config -z --get-regexp` printed `key`, a line feed, `value` and a NUL for each value of
  each key, in the order the files gave them, the key in lower case even where the file spelt `[Diff] GuiTool`. A key
  written with no value (`[diff]` then `guitool` alone) printed as the key and the NUL, with no line feed. With none of
  the four keys set it printed nothing and exited 1. A value with a space (`"x y"`) printed whole.
- **Which value of a key counts.** With `diff.guitool` set to a tool in a global file and to the empty value in the
  repository's file, the output listed both, and `git difftool --gui` ran `diff.tool`: the last value counts, and an
  empty one is unset. With `guitool` written with no value and `diff.tool` set, it ran `diff.tool` too.
- **Which key wins.** `git difftool --gui --dir-diff --no-prompt <a> <b>` was run once under each of the 15 non-empty
  combinations of `diff.guitool`, `merge.guitool`, `diff.tool` and `merge.tool`, each naming a tool of its own that wrote
  its name to a file. The tool that ran was the first set of `diff.guitool`, `merge.guitool`, `diff.tool`, `merge.tool`,
  in all 15. `diffToolOf` follows that order, and its unit cases hold every one of the 15, every key alone, an empty
  value beside a set one, a key printed twice, a set value followed by an empty one, a key with no value, and no output.
- **Git guesses a tool when none is named** (the task's author, 2026-12-04, one run each): `git difftool --dir-diff` with
  nothing configured started `vim`; with `diff.tool` set to the empty value it did too. So the application never runs
  `git difftool` without `--tool=`, and refuses before it when `diffToolOf` is `null`.

## The reading

`readGitDirectoryDiff` (`src/adapters/git-directory-diff.ts`) checks the target again, then, in order:

1. `git rev-parse --show-toplevel <hash>^@` (`diffPlaceArgs`, parsed by `diffPlaceOf`), which gives the top level and the
   commit's parents; the pair is `diffPairOf`'s for a commit's file: the first parent, or the empty tree for a root
   commit, as base, and the commit as revision. **Never `<hash>^!`**, which compared a root commit with the working tree
   (the task's author, 2026-12-04).
2. `git config` for the tool (`diffToolArgs`). None: refused with
   ``No diff tool is configured for git: set `diff.guitool` or `diff.tool` to open a commit's changes in one.``,
   before anything is started.
3. `git diff --quiet <base> <revision>` (`directoryDiffCheckArgs`): exit status 0 is no change, and is refused with
   `This commit changes no file against its first parent, so there is nothing to open in the diff tool.` (an empty commit,
   a stash whose only changes are untracked files); 1 is a change; any other is git's own failure, answered as it is.
   Two equal revisions made `git difftool` print nothing and start no tool (the task's author), which is why this is
   asked: the reply would otherwise say a tool was started when none was.
4. `git difftool --dir-diff --no-prompt --no-symlinks --tool=<tool> <base> <revision>` (`directoryDiffArgs`), in the top
   level (`-C <top>`), **started and not waited for** (`startGit` of `src/adapters/git-process.ts`), answered `{ tool }` on
   the process's `spawn` event.

**`--no-symlinks` is this slice's addition to the task's command, and why.** The first push of the lane failed the unit
job on `windows-latest` (run 47320958645, git 2.56.1.windows.1): for every case whose commit was the repository's HEAD
the tool never ran. A probe that ran the same `git difftool` and printed its standard error (probe branch, run
47326829860, deleted afterwards) read `error: could not symlink '<repository>/a.txt' to '<git-difftool.*>/right/a.txt':
Function not implemented`, status 1, and git's folder left behind. With the right-hand commit equal to HEAD's and the
working file unchanged, git makes the right-hand file a link to the working file, and that runner could not. `git
difftool` documents `--no-symlinks` (named from v1.8.0) to create copies instead, so it is always given; a case that sets
`core.symlinks=true` in its repository, as the runner's git had, fails here without the option (31 s, the tool never
wrote) and passes with it. Whether the runner's git could make no link at all, or only none there, was not measured.

**A finding for the orchestrator, git's own and not changed by this slice** (measured 2026-12-04 in two scratch
repositories, git 2.56.0.windows.4, with a tool command that appends a line to the right-hand `a.txt`): when the
right-hand commit is HEAD's and the working file is unchanged, an edit the tool makes to the right-hand file ends up in the
**working file**, with and without `--no-symlinks`, and with the commits named as trees. A person who edits the right-hand
side in the tool while looking at the checked-out commit changes their working folder. The same happens to
`git difftool --dir-diff <parent> HEAD` typed by hand, so this application does not add it, and it is not built around.

**Nothing of the page reaches a command line.** `shell: false` and an argument array: the values are the top level git
printed, two object names (the commit's, checked by `isObjectName`, and the parent git printed) and the tool name read
from git's configuration, passed as the one element `--tool=<name>`. Git runs the tool's command through its own shell,
which is the user's configuration and the reason for the feature; this application runs no shell. A tool named
`my tool & "one" ; echo pwned` was passed whole, and the tool that ran was written to a file by a command that quoted it.

**The process that is not ended.** `startGit` spawns detached, with standard input, output and error ignored, `unref`ed,
the environment of `readingEnvironment`, and outside `endedBy`, so a cancelled read, a refresh, a closed window or the
application's quit does not end it. Killing `git difftool` while its tool runs left its `git-difftool.*` folder in the
temporary directory (the task's author, 2026-12-04); only git removes it, once the tool exits. The header of
`git-process.ts` says this is the one process the application starts and does not end.

**The `-c` settings** of `baseArgs` (`log.showSignature=false`, `i18n.logOutputEncoding=UTF-8`, `color.diff=never`) are
given to `git difftool` like to every other command, and so reach the tool through `GIT_CONFIG_PARAMETERS`.
`git-colour.spec.ts` lists the three new argument lists and holds each to carry them ahead of the command.

### What a person meets, measured

All with `application` built from this lane and driven by a throwaway Playwright script outside the repository (one
repository of two commits, a tool of the repository's own configuration, the window's `TMPDIR` its own), and in
`git-directory-diff.spec.ts` and `directory-diff.spec.ts`:

- **The tool's window is shown.** With `diff.tool` naming a command that opens a window (a Windows PowerShell form titled
  `difftool-probe`, a visible window of its own), `EnumWindows` listed that window as visible 5 s after the entry was
  chosen, and no visible window of `git`, `sh` or a console. `windowsHide` is not set on the spawn, so that is its
  default; a hidden window would have been `windowsHide` reaching the tool, and was not seen.
- **Git and the tool outlive the application's quit.** Measured twice. From a scratch Electron utility process that
  started a detached, `unref`ed `git difftool` with a tool that sleeps for 40 s and quit the application 3 s after the
  reply: the `git.exe`, `git difftool--helper`, `sh.exe` and `sleep.exe` were all running afterwards, the tool wrote its
  marker once it was running, and 45 s later it had written its end marker and git's folder was gone. From the built
  application, the tool above open and the application then closed by Playwright's `application.close()`: after 4 s the
  `git.exe`, the helper, three `sh.exe` and the tool's `powershell.exe` were all still running, and the folder was still
  there. Ending the tool's process then made git remove its folder and exit within 6 s.
- **A tool git cannot run** (`diff.tool` set to `nosuch`, no `difftool.nosuch.cmd`): the reply was `{ tool: 'nosuch' }`,
  git exited with status 1 at once and left no folder, no window and no process, and the notice stayed empty. The person
  sees nothing happen. That is a limit of answering at the start, **recorded and not built around**: git's failure after
  the reply is not read. The same holds of a tool that fails later.
- **A terminal tool** (`diff.tool=vimdiff`, nothing else set; Git for Windows ships `vim`): no window appeared, 15 s after
  the entry was chosen no `git`, `vim` or `sh` process was left and there was no folder, and at 45 s the same. With its
  standard input ignored `vim` ended at once and git cleaned up after it. **Nothing remained to be ended**, so there is no
  finding to raise for the orchestrator, and no list of terminal tools was built.
- **A path Windows cannot check out.** The `details` fixture's commit *rename, delete, add and modify, by two people* adds
  `question?.txt`. For it `git difftool --dir-diff` printed `error: invalid path 'question?.txt'` and
  `error: could not write 'question?.txt'`, ended without running the tool and **left its `git-difftool.*` folder behind**.
  The reply had been given. That is git's own behaviour on Windows, and the window shows nothing. The end-to-end case that
  starts a tool therefore uses the commit *move main on* of that fixture, whose one changed file any platform can check
  out. Git's leftover folder is raised in the audit.
- **Another repository opened while the open is read.** `repository-host.ts` drops the reply (`readOpen`) although the tool
  may have started: accepted. The window is told the reply was dropped.
- **Behaviour on Linux and macOS is not gated.** The unit job and the end-to-end job run on `windows-latest` only, and
  every tool command is written in `sh` syntax, which git runs through its own shell. The code reads no path and starts no
  process that is specific to Windows.
- **A SHA-256 repository** was not tried: the empty tree of a root commit is `EMPTY_TREE` of `src/core/parse/uncommitted-files.ts`,
  the SHA-1 empty tree, as a commit's file diff reads it. An inference, not a measurement.

## The menu and the notice

`fileEntries` (`src/ui/file-menu.ts`) appends `Open External Directory Diff` when its target is a commit; choosing it calls
`window.gitGraphical.directoryDiff({ target })` from `src/ui/file-context.ts`, as `connectKept` of `details-controls.ts`
calls the bridge, and the pane's notice shows the failure, or nothing on success. `follow` of `src/ui/file-notice.ts` now
takes any `Promise<Result<unknown>>`, so it serves a file action and this alike.

## What moved, to make room under the 300-line limit

No line was joined and no comment dropped; each is a whole concept moved with its text unchanged but for what it is given.

- `src/app/handlers.ts` (295 lines at Base, room 5): `fileAction` and its helpers (`refused`, `exists`, `resolvedPath`,
  `leadsInside`, `copyAbsolute`, the two constants) to `src/app/file-action-handler.ts`, which takes the client in place of
  the handlers' context. The header's count is corrected: seven of the sixteen channels are a message to the utility
  process whose answer is handed back.
- `src/app/repository-host.ts` (295, room 5): `listedBranches` and `readListed` to `src/app/listed-page.ts`, which takes
  the reader.
- `src/ui/file-pane.ts` (299, room 1): `perform` and the opening of a file's context menu to `src/ui/file-context.ts`,
  which reads of the pane only what it needs (`ContextScope`); `ActionListener` lives there and is re-exported by the pane.

Lint lines (`max-lines`, blank lines and comments skipped), read at the head by
`npx eslint <file> --rule '{"max-lines":["error",{"max":1,"skipBlankLines":true,"skipComments":true}]}'`:
`handlers.ts`, `repository-host.ts` (256) and `file-pane.ts` (282) all have room again.

## Gates watched failing

- `npm run gates:contract`: red (`3 finding(s)`, the shapes differ) after the three exports and before the snapshot was
  re-recorded with `npm run contract:record`; green after.
- `npm run gates:size`: red on the manifest (six modules named as arriving, with their bytes) and on the budgets (main,
  repository and renderer over theirs, and the total) before the manifest and the budgets were moved; green after.
- `diffToolOf`: with `diff.tool` put before `diff.guitool` in the order, two cases failed (`follows the order…`,
  `prefers diff.guitool to diff.tool…`); with `directoryDiffRequestOf` accepting the uncommitted changes, the case that
  refuses them failed. A mutation run over the two files (`npx stryker run --mutate <file>`, one file at a time) killed
  16 of 16 mutants of `directory-diff.ts` and 22 of 22 of `diff-tool.ts`; a first form of `diffToolOf` left two survivors
  (an equivalent `feed <= 0` and an unreachable default) and was rewritten so that neither exists.
- `git-colour.spec.ts`: with `directoryDiffArgs` removed from its list of lists, `names every exported argument list…`
  failed. `git-floor.spec.ts`: with `--dir-diff` removed from its table, `--dir-diff has no first version read` failed.
- `git-directory-diff.spec.ts`: with `--tool=` dropped, `runs the tool it found, and never lets git choose…` failed (the
  only case where git's own choice differs from the configured one); with the base read as the parent's parent, four cases
  failed; with `runGit` in place of `startGit`, `answers once the tool has started…` failed after 42 s (the tool ran to its
  end before the reply); with `--no-symlinks` dropped, `copies of the files, never links…` failed after 32 s.
- `directory-diff.spec.ts`: with the entry offered under the uncommitted changes' menu, the first case failed on
  `not.toContain(ENTRY)`; with the handler forwarding the page's whole request, the last case failed with `path` and `tool`
  among the keys the utility process received.

## The floor

`git-floor.spec.ts` lists `git config -z --get-regexp`, `git diff --quiet` and `git difftool --dir-diff --no-prompt
--tool=` and holds each option to a first version at or below 2.25. Read on 2026-12-04 with `gh api` over `Documentation/`
of git/git at each `vX.Y.0` tag, as the earlier slices read theirs:

| option | first version read | how |
| --- | --- | --- |
| `--get-regexp` | 1.6 | `git-config.txt` names it at v1.6.0, the oldest tag read |
| `-z` (of `git config`) | 1.6 | `git-config.txt` names `-z` and `--null` at v1.6.0; the table already held `-z` at 1.6 |
| `--no-prompt` | 1.6 | `git-difftool.txt` first exists at v1.6.3 and names it; absent as a file at v1.6.2 |
| `--tool=<tool>` | 1.6 | the same file, the same tag |
| `--dir-diff` | 1.7 | named at v1.7.11 and not at v1.7.10 |
| `--no-symlinks` | 1.8 | `git-difftool.txt` names `--symlinks` and `--no-symlinks` at v1.8.0 and not at v1.7.12 |

`--quiet` was already in the table.

## The sizes

`npm run gates:size`, production build, at Base (a scratch copy of `09dbfac` made with `git archive`, outside the
repository, with this worktree's `node_modules` linked in, removed afterwards) and at the head:

| bundle | Base | head | budget now |
| --- | --- | --- | --- |
| `main.cjs` | 14397 | 14834 (+437) | 14883 |
| `repository.cjs` | 50227 | 52856 (+2629) | 52885 |
| `preload.cjs` | 1516 | 1596 (+80) | 2048 (unchanged) |
| `renderer.js` | 54180 | 54439 (+259) | 54612 |
| total | 157261 | 160666 (+3405) | 161769 |

`renderer.css` and `index.html` did not change. `comment-e04-m02-s11` in `scripts/gates/size-budget.json` carries each
module's bytes.

## Seen

The built application on a repository of its own, in the light and the dark scheme, by screenshots of the window taken by
Playwright, which were looked at and deleted: the file menu with `Open External Directory Diff` last, in both schemes; and
the notice with the no-tool sentence, in both schemes. Nothing was changed after seeing them. **The tool's own window was
not looked at as a picture**: the machine's screen capture from a script failed (`CopyFromScreen`, invalid handle), so its
presence was read from `EnumWindows` as above, and no screenshot of it exists. The tool was a Windows PowerShell form,
not an installed diff program, none of which was tried.
