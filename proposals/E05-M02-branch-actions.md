# E05-M02 · Branch actions — proposal

**Status:** a proposal, not approved, written against `ed7e4de`. No task file exists and none may be written before
the owner approves the milestone (`AGENTS.md` §2). It is the first milestone that writes to a repository.

**Recommendation in one line:** deliver the inventory as three milestones, safest first: *create, check out, rename,
delete* (this one, S01 to S05), *merge, rebase, reset* (a new E05-M04, S06 to S08), *remotes* (a new E05-M05, S09 to
S11). All three are drafted here, so the owner can also keep them together.

**How git facts were measured.** *(measured)* means measured for this proposal on 2026-12-24, on Linux, git 2.43.0, in
throwaway repositories with bare directories as remotes. *(measured, both)* means also with git 2.25.1 built from its
source release, the project's floor being 2.25 (`docs/SETUP.md`). Nothing was measured on Windows, where the
application ships: S01 repeats there what the design rests on.

## Goal

From the menu of a branch, a remote branch or a commit, or by double-clicking a label, a person can:

- **first milestone:** create a branch, check one out (a remote branch into a local one), rename it and delete it;
- **second:** merge a branch or commit into the current branch, rebase the current branch, reset it, and undo a merge
  or rebase that stopped on conflicts;
- **third:** push a branch to one or several remotes, pull into the current branch, fetch a remote branch into its
  local branch, and delete a branch on its remotes.

After each, the graph shows the new state without a press of Refresh, at the scroll position it had.

**Deliberately out**, each argued below or asked of the owner:

- **Interactive rebase.** The plan says it runs in a terminal (`docs/PLAN.md` §2, E05); E02-M02 builds the terminal.
- **Create Pull Request**, listed for M02 and for E06-M02, whose provider settings it needs; **a branch from a
  stash**, listed for M02 and for M03, to be observed there.
- **Resolving conflicts, staging and committing**, for which there is no view yet; **fetching or pruning a whole
  remote and adding remotes** (E06-M01); **askpass** (E02-M02).

The commit's menu gains *create branch*, *merge*, *rebase onto* and *reset* in these milestones, because M02's lines
name a commit. M03's line lists merge and reset for a commit again (question 2).

## What exists today

**Menus and dialogs**
- `menuGroupsOf` (`src/contracts/context-menus.ts`) decides the entries. A write action is absent until built, never
  shown disabled (its module comment). Each needs a key in `MENU_ACTION_KEYS` (`src/contracts/menu-visibility.ts`).
  `MenuTarget`'s `branch` arm holds a name only: not whether it is checked out, though `RefFlag.CheckedOut` is on the
  page (`src/contracts/refs.ts`), nor which commit it was drawn on.
- `src/ui/dialog.ts` is one native `<dialog>` with a title, lines, a text and *Close*. A `keydown` listener in the
  capture phase closes it on any plain Enter or Escape, wherever the focus is, and does not look at
  `event.isComposing`. With a text field, the Enter that accepts an input method's candidate would act on the dialog.
- A click on a label does nothing (`clicked`, `src/ui/graph-context.ts`), so a double-click is free to use.

**Running git**
- `runGit` (`src/adapters/git-process.ts`) passes an argument array with `shell: false`, closes standard input, and
  settles on the child's `close`, which waits for every process that inherited its pipes.
- **It can kill git in two ways:** when `onOutput` throws (`takeOutput`), and when the signal of `endedBy` aborts
  (`endTree`: `taskkill /T /F` on Windows, `child.kill()` elsewhere). Only `endable` in `src/app/repository-host.ts`
  uses that signal, for opens and selections; an archive or a details read is not under it.
- **Closing the window or quitting does not wait.** `src/app/main.ts` calls `client.stop()` on `window-all-closed` and
  on `before-quit`; `stop` (`src/app/repository-client.ts`) answers everything outstanding as failed and kills the
  utility process, whatever git child it has. `readOpen` (`src/app/open-reads.ts`) also drops a reply when another
  repository was opened meanwhile, which is wrong for a write.
- No code sets `GIT_TERMINAL_PROMPT`, `GIT_EDITOR` or an askpass variable (searched in `src/`).

**Trust boundary**
- Each request from the page is checked in the main process into a new object (`tagDetailsRequestOf`,
  `archiveWriteRequestOf`), and names again in the adapter (`isRefName`, `src/core/page/ref-name.ts`).
  `isRefName('refs/heads/-f')` is true by its rules, and git agrees: `git check-ref-format refs/heads/-f` exits 0
  while `--branch -f` exits 128 *(measured)*. Only the archive asks for more: a pair chosen in the *system's* dialog
  (`src/app/archive-handler.ts`).

**Room left** (ESLint's own count, blank lines and comments skipped, run in a scratch clone; the limit is 300)
- `src/ui/renderer.ts` 300, `src/ui/graph-table.ts` 299, `src/adapters/git-commands.ts` 296, `src/app/handlers.ts`
  291, `src/contracts/context-menus.test.ts` 281, `src/contracts/index.ts` 241.
- Bytes: `renderer.js` 91 317 of 91 428, `renderer.css` 27 812 of 27 911, `repository.cjs` 59 705 of 59 744,
  `main.cjs` 21 728 of 21 783, as recorded in the comments of `scripts/gates/size-budget.json`. Every slice that ships
  code moves a budget.

**Text that becomes false:** `README.md` line 16 (the badge), line 29 (*without ever changing them*), lines 97 to 100
(*Safe by design*); `.github/SECURITY.md` line 9 and its list (*change the repository*, *reaching the network when it
should not*); the comment over `baseArgs` in `src/adapters/git-commands.ts` (*this milestone's promise*).
`docs/PLAN.md` §4 speaks of the MVP and stays true.

## Slices and waves

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| | ***E05-M02 · create, check out, rename, delete*** | | |
| S01 | the write runner and the branch commands | 1 | The adapter creates, checks out, renames and deletes a branch, first checking that what the person saw is still so; nothing ends a write half-way. |
| S02 | the dialog's form and creating a branch | 2 | A dialog with a form creates a branch on a commit; the graph follows; the window does not close under a running write. |
| S03 | checking out | 3 | A menu entry or a double-click checks out a branch, or a remote branch into a local one. |
| S04 | renaming and deleting | 4 | A branch is renamed or deleted; a forced deletion says what it loses and leaves the way back on screen. |
| S05 | the dialogs' defaults | 5 | What a person keeps in a dialog is what it opens with, across restarts. |
| | ***E05-M04 · merge, rebase, reset*** | | |
| S06 | merge, rebase, reset and undoing a stop | 1 | The adapter does the three, says what would be lost before and what stopped after, and undoes what it began. |
| S07 | merge and rebase from the window | 2 | Both work from the menus, and a stop on conflicts is shown with *Abort*. |
| S08 | reset from the window | 3 | The current branch is reset, after a dialog naming the commits and files that go. |
| | ***E05-M05 · remotes*** | | |
| S09 | the remote commands | 1 | The adapter pushes, fetches into a branch, pulls and deletes on a remote, one answer per address. |
| S10 | push and delete on remotes | 2 | A branch is pushed to chosen remotes, with Force With Lease or Force, and deleted on those that have it. |
| S11 | a remote branch's pull, fetch and deletion | 3 | A remote branch is pulled into the current one, fetched into its local one, or deleted. |

Each milestone numbers its own slices from S01 when planned; M03 is taken and numbers are never reused (`AGENTS.md`
§3).

**Every wave has one lane.** Each action a person sees edits the same registers, so two such lanes cannot share a wave
(`AGENTS.md` §5); the two adapter slices, S06 and S09, share `mutation-survivors.json` with them.

**The registers.** Every slice from S02 on, except S06 and S09, has these paths in its boundary, written *R* below:
`src/contracts/context-menus.ts`, `src/contracts/menu-visibility.ts`, `src/contracts/index.ts`,
`src/contracts/context-menus.test.ts`, `src/contracts/context-menus-tags.test.ts`,
`src/contracts/context-menus-archive.test.ts`, `src/contracts/menu-visibility.test.ts`, `src/contracts/write-menus.ts`
and `src/contracts/write-menus.test.ts` (both new in S02, since `context-menus.test.ts` has 19 lines left),
`src/ui/renderer.css`, `test/contract/shapes.snapshot.txt`, `scripts/gates/size-budget.json`,
`scripts/gates/module-manifest.json`, `scripts/gates/mutation-survivors.json`, `test/e2e/context-menus.spec.ts`,
`test/e2e/context-menus-support.ts`, `test/e2e/menu-visibility.spec.ts` (its count of boxes),
`test/e2e/menu-visibility-kept.spec.ts`, `test/e2e/graph-options.spec.ts` (its walk over the controls); the counts are
those at each slice's Base (thirteen and thirty-five at `ed7e4de`).

**The channel files**, written *C*: `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/preload/bridge.ts`,
`src/app/handlers.ts`, `src/app/repository-protocol.ts`, `src/app/repository-host.ts`, and the browser build's bridge
that E08-M01 adds in `web/`.

### S01 · The write runner and the branch commands

**Files.** New: `src/contracts/branch-actions.ts` and `.test.ts`, `src/ports/repository-writer.ts`,
`src/adapters/git-write-process.ts` and `.spec.ts`, `src/adapters/git-write-commands.ts` and `.spec.ts`,
`src/adapters/git-branch-actions.ts` and `.spec.ts`, `src/adapters/git-operation-state.ts` and `.spec.ts`,
`src/adapters/git-action-facts.ts` and `.spec.ts`, `src/adapters/git-repository-writer.ts`,
`src/core/parse/action-facts.ts` and `.test.ts`. Changed: `src/contracts/index.ts`, `src/ports/index.ts`,
`src/core/parse/index.ts`, `src/adapters/git-process.ts` (exports what the runner shares),
`src/adapters/git-commands.ts` (its comment), `src/adapters/git-floor.spec.ts`, `test/contract/shapes.snapshot.txt`,
`scripts/gates/mutation-survivors.json`. Tier: full.

**Design.**
- **A second port, `RepositoryWriter`, not more methods on `RepositoryReader`.** A read may be killed, dropped and
  repeated; a write may not. The reading paths stay read-only by construction. Rejected: a `write` flag on `runGit`,
  one forgotten argument away from a killed write.
- **One closed union, `BranchAction`**, on `kind`, each arm with only its own fields, and one check, `branchActionOf`.
  The page sends names, choices and object names, never arguments.
- **Two readings protect each write.** *Seen* is the commit the label or row was drawn on, from the page. *Facts* are
  read when the dialog opens: current branch and commit, the target's commit and upstream, the other worktrees'
  branches, changed files, an operation in progress, `index.lock`, and the commits only this branch holds. Where facts
  differ from seen, the dialog says so and names the commits that arrived. Every command that reads facts starts with
  `baseArgs` (`--no-optional-locks`, `src/adapters/git-commands.ts`), because a plain `git status` rewrites the index,
  which E01-M03's watcher would hear as a change each time a dialog opens; none may compare with the working tree
  through `git diff`, which rewrote it even with that option *(measured, both)*. The request carries the facts back as
  `expected`, and the writer reads them again just before the command: on any difference it writes nothing and the
  dialog shows the new facts. Rejected: widening `GraphPage`, which costs every open and refresh and enters E08's
  snapshot.
- **Create and check out leave the person's settings alone**, `submodule.recurse` too: with it on, git refuses a
  checkout when a submodule holds an edit *(measured, both)*. Switching it off would leave the submodule at its old
  commit, ready to be committed by mistake.
- **The commands**, in the exact form measured on both gits:
  - check out: `git switch --no-guess --no-overwrite-ignore -- <name>`;
  - create and check out: `git switch --no-overwrite-ignore --no-track -c <name> <commit>`, with `-C` to replace: a
    refused switch then leaves the branch where it was, which `branch -f` followed by a switch does not;
  - create only: `git branch --no-track -- <name> <commit>`, with `-f` to replace;
  - rename: `git branch -m -- <old> <new>`; delete: `git branch -d -- <name>`, or `-D`.
- **The writer refuses by itself a branch open in another worktree**, from `git worktree list --porcelain`, and from
  the `head-name` file of `rebase-merge` or `rebase-apply` and from `BISECT_START` in every worktree's git folder,
  because a branch being rebased or bisected there is listed only as `detached` *(measured, both)*. Git does not
  always: `switch -C` moved such a branch on both gits, and `branch -f` and `fetch` did on 2.25.1; the other worktree
  then shows changes nobody made. `switch -C` also moved one being rebased: that rebase could not finish on 2.43.0,
  and silently undid the replacement on 2.25.1 *(measured)*. *Replace* is never offered for the current branch.
- **An operation in progress refuses every write but its own undo.** `git-operation-state.ts` looks for `MERGE_HEAD`,
  `MERGE_AUTOSTASH`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `rebase-merge`, `rebase-apply` (and `applying` in it),
  `sequencer`, and unmerged files.
- **Success is read from the repository**, HEAD and the reference acted on, not from the exit status. A
  `post-checkout` hook that exits 1 makes `switch` exit 1 *after* the branch changed; with `config.lock` present,
  `branch -m` renames and then exits 128 *(measured; the second, both)*. After a checkout `git symbolic-ref HEAD` must
  be exactly `refs/heads/<name>`.
- **A write settles on the child's `exit` plus a short drain**, not on `close`. With a `post-checkout` hook that
  starts `sleep 4 &`, `exit` came after 10 ms and `close` after 4 010 *(measured, both)*.

**Proof.** Each case builds its own repository, never using the shared fixture copies. Each probe must turn its case
red: the name before `--` (a branch named `-f`, a modified and a staged file that must both survive); no
`--no-overwrite-ignore`; no comparison with `expected` (the branch moves between facts and write); no worktree check,
and the list alone with a rebase stopped in a second worktree; the runner under `endedBy` (an abort must not end the
write); settling on `close`; trusting the exit status; reading the facts with a plain status (the index must stay as
it was). The floor spec runs on a real 2.25 build where continuous integration can provide one.

**On Windows, before anything is built on it:** whether `taskkill /F` leaves `index.lock`; whether git ends with its
parent; whether a read holding a file open makes a write fail; two names that differ only by case; whether E01-M03's
watches make git fail to delete or rename under `refs/` (the last branch of a folder, a branch renamed into a new
folder) or to remove a linked worktree.

**Risks.** `branch -D` takes no expected value, so milliseconds stay between check and command. `git update-ref -d
<ref> <old>` closes that but deletes even the checked-out branch, leaves HEAD on nothing and leaves the branch's
configuration *(measured)*: the greater harm.

### S02 · The dialog's form and creating a branch

**Files.** *R*, *C*. New: `src/app/action-handler.ts`, `src/app/writes.ts` (the queue of one),
`src/ui/dialog-form.ts`, `src/ui/branch-actions.ts`, `src/contracts/reference-input.ts` and `.test.ts`,
`test/e2e/branch-support.ts`, `test/e2e/branch-create.spec.ts`, `test/e2e/branch-guards.spec.ts`,
`test/e2e/branch-closing.spec.ts`. Changed: `src/app/live-watch.ts` (E01-M03), `src/app/main.ts`, `src/app/window.ts`,
`src/app/repository-client.ts`, `src/ui/dialog.ts`, `src/ui/menu-dialogs.ts`, `src/ui/graph-context.ts`,
`src/ui/graph-table.ts`, `src/ui/renderer.ts`. `renderer.ts` and `graph-table.ts` had no room at `ed7e4de`, but
E02-M01 and E01-M03 move code out of both first: the lines are counted again at this slice's Base, and a move still
needed (one `connect…` function, to a new `src/ui/renderer-connections.ts`) is a commit of its own.

**Design.**
- **Two channels for all three milestones**, `actionFacts` and `runAction`, each carrying a union that later slices
  extend.
- **The form.** Fields are text, checkbox and a native `<select>`, which scrolls by itself; the closed control is
  styled, the open list is the platform's. Rejected: a hand-made list, with keys and roles of its own. The dialog
  gains *primary* and *Cancel*. Enter submits, except on *Cancel* or while a field is refused. A key pressed while an
  input method is composing (`isComposing`) is the input method's: neither Enter nor Escape acts on the dialog.
- **Spaces.** `reference-input.ts` turns a space into `-`, `_` or nothing, as it is typed, and leaves a composition
  alone until it ends. Then the rules of `isRefName`, plus what git refuses only for branches: a leading `-` and the
  name `HEAD` *(measured: `git branch HEAD` exits 128)*.
- **A name that exists** turns the primary action into *Replace* and *Choose another*. Replace names both commits and
  how many commits only the old position holds.
- **Leaving a detached HEAD.** Whenever a write would move HEAD off commits that nothing else will hold, its dialog
  gives their number and HEAD's full hash and asks for a second press: *create and check out*, *Replace*, and every
  checkout. The number is `git rev-list --count HEAD --not <new commit> --branches --remotes --tags`, with
  `--exclude=<name>` before `--branches` for a replaced branch. Without it, both forms of `git switch` in S01 exited 0
  and left such a commit on no branch *(measured, both)*.
- **After every write, success or not**, the window runs the Refresh it already has, which keeps the commit being read
  once E01-M03-S02 is delivered (the pixels at `ed7e4de`), and rereads the uncommitted changes. E05-M01's deferred
  scroll case is here.
- **One write at a time**, in the utility process; a second is refused. Reads of the same repository wait for it. A
  write keeps the path it began with, and its result is always told and names the repository, by the path of
  `OpenedPage` (E02-M01-S01). The queue is per instance: two instances share a profile (E02-M01), and between them
  only git's own locks decide, the second seeing git's refusal as any failure.
- **Every write shows the running dialog from its start**, the double-click's included (`running`,
  `src/ui/dialog.ts`). It is modal (`showModal`, same file), so E02-M01's repository list cannot start a switch
  meanwhile, and E01-M03's automatic refresh waits for it. An open that arrives another way (macOS `activate`,
  E02-M01-S01) waits for the write.
- **The utility process starts no check while a write runs or waits.** Events E01-M03's watcher hears meanwhile leave
  one check owed. The refresh after the write carries the digest of its own readings, so the owed check finds no
  difference and sends nothing.
- **The window waits.** `close` and `before-quit` are held while a write runs. If the person asks a second time, a
  system dialog says git is still working and what may be left, and offers to quit anyway. A reload would leave git
  running with nobody to tell: no code sets an application menu (searched in `src/`), so Electron's default one
  applies, and whether it reloads the packaged page on a key is to be measured. E01-M03 replaces that menu; if its
  replacement is missing or holds a reload, S02 withholds it during a write.

**Proof.** Cases read the result with `git` itself. A case that changes the repository from outside and then presses
something first stops the following through the bridge member the page uses when hidden, as E01-M03-S02 does for older
specs; one that wants the automatic refresh says so. Probes: remove the hold (a case closes the window during a slow
`post-checkout` hook); remove the `isComposing` test (Enter, then Escape); drop the detached-HEAD number from *create
and check out*; let the check run during a write (a create-and-check-out that changes 200 files must draw the page
once and show no half-way state); accept a stale `expected`, an unknown `kind` or a name beginning with `-`, each of
which must start no writing git (counted with `GIT_TRACE2_EVENT`, as `budgets-git.spec.ts` does).

### S03 · Checking out

**Files.** *R*; `src/ui/branch-actions.ts`, `src/ui/dialog-form.ts`, `src/ui/menu-dialogs.ts`,
`src/ui/graph-context.ts`, `src/ui/graph-table.ts`; new `test/e2e/branch-checkout.spec.ts`,
`test/e2e/remote-branch-checkout.spec.ts`. S01's union and adapter already hold every arm that S03 and S04 use.

**Design.**
- **A double-click on a local label** checks it out with no question asked, since git refuses when it would lose a
  change (below). The facts are still read first. A dialog appears only for S02's detached HEAD; a remote branch's
  dialog carries the same line.
- **A remote branch** is checked out locally: `git switch --no-overwrite-ignore -c <name> --track
  refs/remotes/<remote>/<name>` *(measured, both; right even when a tag has the short name)*. When the name exists,
  the dialog offers another name or the existing branch, and says by how many commits that one is behind or ahead
  (`git rev-list --left-right --count`). *And pull* joins it in S11.

**Proof.** Probes: drop `--no-overwrite-ignore` from the remote form (an ignored file must survive); take the name
from the first `/` when the remote's own name holds one; run the double-click without reading the facts (a stopped
rebase must stay as it is).

**Risks.** In a partial clone git may fetch missing files during a checkout, so it can wait for a network with no
*Stop*.

### S04 · Renaming and deleting

**Files.** *R*; `src/ui/branch-actions.ts`, `src/ui/dialog-form.ts`, `src/ui/menu-dialogs.ts`,
`src/ui/graph-context.ts`, `src/ui/shell.ts` (the notice); new `test/e2e/branch-delete.spec.ts`,
`test/e2e/branch-rename.spec.ts`.

**Design.**
- **Delete** runs `-d`. On a refusal the writer asks git whether the branch is an ancestor of its upstream, or of HEAD
  without one, because git's sentence is translated and its status is 1 for other refusals too. If that is the reason,
  the same dialog offers the forced deletion with its number: `git rev-list --count refs/heads/<name> --not
  --exclude=<name> --branches --remotes --tags`. The short name is needed: with `--exclude=refs/heads/<name>` the same
  command answers 0 where the truth is 2 *(measured, both)*, and would tell a person that nothing is lost.
- **After any deletion** a notice under the bar keeps the name and full commit hash until dismissed: that hash is the
  way back.
- **Rename** carries the reflog and configuration *(measured)*. It does not rename on a remote, and says so when there
  is an upstream.

**Proof.** Probes: treat every `-d` failure as *not merged* (a branch open in a second worktree); use the wrong
`--exclude`; trust the status when `config.lock` exists. A deleted branch still named by the Branches selection must
not leave the page empty.

### S05 · The dialogs' defaults

**Files.** *R*, *C*; new `src/contracts/dialog-defaults.ts` and `.test.ts`, `src/app/dialog-defaults-store.ts`,
`test/e2e/dialog-defaults.spec.ts`; `src/ui/dialog-form.ts`, `src/ui/branch-actions.ts`, `src/ui/graph-options.ts`
(the control for spaces), `src/ui/renderer.ts`.

**Design.** The inventory makes every default a setting, and the settings window is E02-M03. Until then each dialog
has one box, *Use these choices next time*, writing one checked record of its own, as `graph-options-store.ts` does;
E02-M03 reads the same record. Question 4 is the same decision as E01-M03's on its shortcuts: a control in the view
until the settings window, as the owner ruled on 2026-11-02 for the graph's options. **What can lose work is never
kept**: forced deletion, *Replace*, a hard reset and both forced pushes always open unset. **Proof.** Two launches on
one user-data folder. Probe: let *forced deletion* into the record.

### S06 · Merge, rebase, reset and undoing a stop

**Files.** New: `src/contracts/history-actions.ts` and `.test.ts` (not exported by the index until S07),
`src/adapters/git-history-commands.ts` and `.spec.ts`, `src/adapters/git-history-actions.ts` and `.spec.ts`,
`src/adapters/git-history-facts.ts` and `.spec.ts`, `src/core/parse/files-in-the-way.ts` and `.test.ts` (imported by
path until S07). Changed: `scripts/gates/mutation-survivors.json`. Tier: full.

**Design.**
- **All three take the commit's object name, not the branch's**, so what is merged is what was shown. `git merge side`
  merges the **tag** `side` when one exists, and `git merge refs/heads/side` writes that long name in the message
  *(measured)*. `git fmt-merge-msg`, fed one line naming the commit and the branch, gives git's usual sentence
  *(measured)*, passed with `-m`.
- **They need a branch.** With HEAD detached, or on a branch with no commit yet, the entries are absent.
- **All three start with five settings**, each switching off a silent loss measured below: `-c submodule.recurse=false
  -c rebase.autoStash=false -c merge.autoStash=false -c rebase.updateRefs=false -c merge.directoryRenames=false`. They
  override the person's own, so when the person has set one differently, the dialog names it in one line and says it
  is not used here. Rejected: respecting autostash, since git can report success while the edit sits only in the
  stash.
- **The commands**, after those settings:

| choice | command | note |
| --- | --- | --- |
| merge | `git merge -m <message> <commit>` | fast-forward stays the person's `merge.ff` |
| No Commit | `git merge --no-ff --no-commit -m <message> <commit>` | without `--no-ff` a branch that is ahead moves HEAD at once *(measured)* |
| Squash | `git merge --squash --ff <commit>`, then `git commit --no-edit` or `-m <message>` | `--squash` with `--no-ff`, or with the setting `merge.ff=false`, exits 128; `--ff` overrides the setting *(measured, both)* |
| Squash, No Commit | the first of the two | leaves `SQUASH_MSG` for the person's own commit |
| rebase | `git rebase <commit>` | |
| reset | `git reset --soft`, `--mixed` or `--hard <commit>` | |

- **The squash message format** (an inventory line) has two choices: the list of commits git writes in `SQUASH_MSG`,
  which `git commit --no-edit` uses *(measured, both)*, or one line naming the branch. The reference's own choices are
  to be observed. Squash is refused while anything is staged: with a branch that is simply ahead, git accepted it and
  the staged file would have joined the commit *(measured, both)*.
- **Files in the way** are untracked or ignored files the action would replace. The candidates are the paths of `git
  diff --name-only -z --no-renames HEAD <commit>`, and for a rebase also of `git log --format= --name-only -z
  --no-renames <commit>..HEAD`, since a commit that adds a file another later removes is replayed too. Each path, each
  folder above it and everything below it is compared with the disk and the index. A trial of this rule named the file
  in the four loss cases tried: an added file, a file only in the branch's own history, a file over a folder, a folder
  over a file *(measured, both)*. Merge and rebase are refused, naming the files; a hard reset names them in its
  dialog.
- **Undo is offered only for what this application began**, in the same run of it:

| state found | words | *Abort* |
| --- | --- | --- |
| our merge, conflicts or a refused commit | merge stopped | `git merge --abort` |
| our merge, *No Commit* chosen | merged, not committed, as asked | the same, named *Undo the merge* |
| our squash, conflicts or a refused commit | squash stopped | `git reset --merge`: there is no `MERGE_HEAD`, and `merge --abort` exits 128 *(measured)* |
| our rebase | rebase stopped; the branch has not moved | `git rebase --abort` |
| any merge, rebase, `am`, cherry-pick, revert or sequence begun elsewhere | names it: finish or undo it where it began | none |
| unmerged files and no operation | lists the files | none |

  The last row matters: `git checkout -m` leaves exactly that, and there `git reset --merge` destroyed the only copy
  of the edit *(measured, both)*. `rebase-apply` alone says nothing, since 2.25.1 stops an ordinary rebase there and
  `am` uses it too *(measured)*.
- **When an operation of ours stops, the writer records HEAD and every status line** (`git status --porcelain=v2 -z`).
  *Abort* reads them again and names what goes: the files in conflict, every tracked file whose line is new or
  different, files in the way of the return, and the commits made since (`git rev-list --count <HEAD at the
  stop>..HEAD`).

**Proof.** One case per table row and per loss in *What is measured to be lost*. Probes: `reset --merge` for any
unmerged file; read the exit status in place of the state (a failed signature stops without a conflict); drop the
replayed commits from the candidates; drop the comparison of status lines at *Abort*; put `--no-ff` in the squash;
merge by name with a tag of that name.

**Risks.** `merge.directoryRenames=false` leaves a file where the other side put it, where git would have reported a
conflict about a folder renamed here. It is chosen because with the default, on 2.43, that conflict replaced an
ignored file and undoing it deleted the file *(measured)*.

### S07 · Merge and rebase from the window

**Files.** *R*; `src/contracts/history-actions.ts` and `.test.ts`, `src/adapters/git-repository-writer.ts`,
`src/ports/repository-writer.ts`, `src/ports/index.ts`, `src/core/parse/index.ts`, `src/contracts/dialog-defaults.ts`
and `.test.ts`, `src/app/action-handler.ts`, `src/app/repository-host.ts`, `src/app/repository-protocol.ts`,
`src/ui/menu-dialogs.ts`, `src/ui/graph-context.ts`; new `src/ui/history-actions.ts`, `test/e2e/branch-merge.spec.ts`,
`test/e2e/branch-rebase.spec.ts`, `test/e2e/branch-stopped.spec.ts`.

**Design.**
- Each dialog names the current branch and the thing it acts with. Rebase gives the number of commits it rewrites and,
  when there are merges among them (`git rev-list --count --merges <commit>..HEAD`), says that they are dropped **with
  whatever was changed only in them**: a file added in a merge commit was gone afterwards *(measured, both)*.
- **A stop is its own dialog**: what stopped, the files, *Abort* and *Leave it*. It opens after the action, and in
  place of any later action's dialog while the state lasts, since the facts are read first. Rejected: a notice read at
  every refresh, one more process on top of the five a refresh costs now (`gitProcessesPerRefresh`,
  `perf/baselines.json`).
- *Abort* is pressed twice when anything but the conflicted files would go. *Continue* is not offered (question 6).

**Proof.** Work is done between *Leave it* and *Abort* in one case per kind: a staged new file, an unstaged edit, a
commit. Probe: open the *Abort* step from the list recorded at the stop instead of a fresh one.

### S08 · Reset from the window

**Files.** *R*; `src/contracts/dialog-defaults.ts` and `.test.ts`, `src/adapters/git-repository-writer.ts`,
`src/ui/history-actions.ts`, `src/ui/menu-dialogs.ts`, `src/ui/graph-context.ts`; new `test/e2e/branch-reset.spec.ts`.

**Design.** The dialog opens on *mixed* unless observation says otherwise, never on *hard*. For all three modes it
gives the number of commits no branch, tag or remote branch will hold: `git rev-list --count refs/heads/<current>
--not <commit> --exclude=<current> --branches --remotes --tags` *(measured, both)*. For *hard* it lists the changed
files, the files in the way, and submodules with changes of their own, which are left alone. A file edited while the
dialog is open changes the status, so the writer refuses and the dialog lists it. **Proof.** Probe: leave the status
out of `expected` (a case edits a clean file between dialog and press, and it must survive). Probe: let *hard* be the
first choice.

### S09 · The remote commands

**Files.** New: `src/contracts/remote-actions.ts` and `.test.ts`, `src/adapters/git-remote-commands.ts` and
`.spec.ts`, `src/adapters/git-remote-actions.ts` and `.spec.ts`, `src/core/parse/push-report.ts` and `.test.ts`.
Changed: the network runner E06-M01 leaves and its spec (path known then), `scripts/gates/mutation-survivors.json`.
Tier: full.

**Design.**
- **A remote is a name git lists**, compared with `git remote` before use, never a URL, and always after `--`.
  `--upload-pack=…` given to `git fetch` as if it were a remote **ran a command** *(measured)*; a remote whose name
  begins with `-` works after `--` *(measured, both)*.
- **Push**: `git push --porcelain --no-follow-tags -- <remote> <commit>:refs/heads/<name>`, one process per remote in
  turn: the commit is the one shown, and `push.followTags` cannot add tags nobody named. The upstream is set after it,
  by `git branch --set-upstream-to=refs/remotes/<remote>/<name> -- <name>`.
- **Force With Lease** adds `--force-with-lease=refs/heads/<name>:<commit on the remote>`; **delete** is the same with
  `:refs/heads/<name>` as the last argument, so a deletion too is refused when the remote has moved.
- **One answer per address.** A remote may have two push URLs: with the second unreachable, the first was updated and
  git exited 128 *(measured, both)*. `push-report.ts` reads the lines and says *updated, then failed*. A mirror remote
  refuses any single branch, and says so.
- **Already gone.** The lease rejects that deletion as *stale info* *(measured, both)*. The writer then asks `git
  ls-remote --exit-code -- <remote> refs/heads/<name>`: only on status 2 does it remove the tracking branch, with `git
  branch -d -r -- <remote>/<name>`. Unreachable is 128.
- **The default remote**: `%(push:remotename)` of `git for-each-ref` follows `branch.<name>.pushRemote`, then
  `remote.pushDefault`, then the branch's remote, and is empty otherwise *(measured)*; then `origin` is ours to add.
- **Pull is fetch, then S06's merge** with its checks, not `git pull`, which rebased under `pull.rebase=true`
  *(measured)*.
- **Fetch into a branch**: `git fetch --no-tags --no-prune -- <remote> refs/heads/<name>:refs/heads/<name>`, with
  `--force` for Force Fetch, and S01's own check of the worktrees.
- **Stop, prompts off and the list of remotes come from E06-M01**, which builds them for fetch. *Stop* is for network
  steps only, since a hidden prompt could otherwise wait for ever; the merge half of a pull has none.

**Proof.** Only bare directories made by the case, and a loopback server answering 401. Probes: the bare lease (a
fetch moves the tracking branch first); a deletion without the lease (a colleague pushes first); a tracking branch
removed on *unreachable*.

### S10 · Push and delete on remotes

**Files.** *R*, *C* (the stop channel E06-M01 leaves, if it must name a push); `src/contracts/remote-actions.ts` and
`.test.ts`, `src/contracts/dialog-defaults.ts` and `.test.ts`, `src/ports/repository-writer.ts`, `src/ports/index.ts`,
`src/core/parse/index.ts`, `src/adapters/git-repository-writer.ts`, `src/app/action-handler.ts`, `src/app/writes.ts`,
`src/app/repository-client.ts`, `src/ui/dialog.ts` (the *Stop* button, if E06-M01 did not add it),
`src/ui/branch-actions.ts`, `src/ui/menu-dialogs.ts`, `src/ui/graph-context.ts`; new `src/ui/remote-actions.ts`,
`test/e2e/branch-push.spec.ts`, `test/e2e/branch-delete-remote.spec.ts`, `test/e2e/branch-stop.spec.ts`.

**Design.** The push dialog lists the remotes as checkboxes with the default checked, *Set upstream*, and *None /
Force With Lease / Force*; it opens on *None*. For both forced modes it gives the number and subjects of the commits
that remote would lose (`git rev-list <commit on the remote> --not <commit pushed>`), whether or not their rows are
loaded. A deletion shows one number for the whole press, before the local deletion, leaving out every reference the
press deletes: `git rev-list --count <commits deleted> --not --exclude=<name> --branches --exclude=<remote>/<name>
--remotes --tags`, with one `--exclude` per chosen remote. Counted alone, a pushed, unmerged branch gives 0 on each
side, and `branch -d` and the leased deletion then removed its last copies *(measured, both)*. The result has a line
per remote when any failed, git's words under each, and *Try the failed ones again*. Deleting a branch runs the local
deletion first, the one git can refuse. **Proof.** Two remotes, one rejecting: the dialog names which was updated and
`git for-each-ref` of both agrees. Probes: count each deletion alone; report only the last answer; take the lease from
the tracking branch without listing what arrived.

### S11 · A remote branch's pull, fetch and deletion

**Files.** *R*; `src/contracts/remote-actions.ts` and `.test.ts`, `src/contracts/branch-actions.ts` and `.test.ts`,
`src/adapters/git-repository-writer.ts`, `src/ui/remote-actions.ts`, `src/ui/branch-actions.ts`,
`src/ui/menu-dialogs.ts`, `src/ui/graph-context.ts`; new `test/e2e/remote-branch.spec.ts`,
`test/e2e/remote-branch-pull.spec.ts`.

**Design.** The entries reuse S07's merge options, S09's fetch and S10's deletion. *Checkout and pull* completes S03's
dialog. A Force Fetch names the commits only the local branch holds. **Proof.** Probe: run pull's merge without S06's
check for files in the way.

## Contract changes

| where | change | slice |
| --- | --- | --- |
| `src/contracts/ipc.ts`, `bridge.ts`, `src/preload/bridge.ts` | `actionFacts`, `runAction`; then `dialogDefaults`, `keepDialogDefaults`; then `stopAction`, unless E06-M01 brings it, one member each | S02, S05, S10 |
| `src/contracts/context-menus.ts` | `MenuTarget`: `checkedOut` on `branch`, and the commit it was drawn on for `branch` and `remote-branch`; `menuGroupsOf` takes whether writing is possible | S02 |
| `menu-visibility.ts` and new modules | a key per entry; `branch-actions`, `write-menus`, `reference-input`, `dialog-defaults`, `history-actions`, `remote-actions` | as listed |
| `src/ports/` | `RepositoryWriter`, `ActionFacts` | S01, S07, S10 |
| `src/app/repository-protocol.ts` (internal) | the questions `action-facts`, `action`, `stop-action` | S02, S10 |

The reply of a write is a `Result` whose value says what happened: `done`, `stopped` with the operation and its files,
or a list of answers per remote. A partial success is a value, because `Failure` has room for one message only.
`GraphPage`, `Refs` and `WorkingTree` do not change, so E08's snapshot schema does not either.
`src/contracts/index.ts` had 59 lines left at `ed7e4de`, and E02-M01 and E01-M03 export modules of their own before
it. S01 counts again at its Base; if this proposal's six do not fit, splitting the index is S01's first commit, and
`shapes.snapshot.txt` proves that nothing exported changed.

## How a user's work is protected

### Per action

*Reflog* is git's local log of where a reference stood; entries expire (by git's documented defaults after 90 days, or
30 when nothing reaches the commit), so no dialog presents it as a backup.

| action | changes | way back | what can be lost | what the person confirms, and what the dialog names |
| --- | --- | --- | --- | --- |
| Create | one new reference | delete it | nothing, except commits left on a detached HEAD when it checks out | the form: name, commit, *check out*; the number of commits left and HEAD's hash |
| Create, replacing | moves an existing branch | its reflog *(measured, both)* | commits only its old position held, once the reflog expires; those of a detached HEAD, as above | a second press: both commits and each number |
| Checkout | HEAD, index, files | check out the former branch | nothing, except commits left on a detached HEAD: with the exact command above git refused over a changed, an untracked and an ignored file, and a folder of ignored files *(measured, both)* | nothing, except from a detached HEAD: that number and hash |
| Rename | reference, reflog, configuration | rename back | nothing | the new name; that remotes keep the old one |
| Delete, merged | the reference, **its reflog**, configuration | the hash in the notice | nothing | name and commit |
| Delete, forced | the same | the hash in the notice; else HEAD's reflog, only if it was checked out here | commits only it held, once git prunes them | their number, on a separate press |
| Reset, soft | the branch | `ORIG_HEAD`, the reflog *(measured)* | commits only it held, once the reflog expires | branch, target, mode, that number |
| Reset, mixed | branch, index | the same, for commits | also what was staged apart from the file's present content | the same |
| Reset, hard | branch, index, files | the same, for commits | also **every uncommitted change, for good**, staged new files, and files in the way | the same, and the files by name |
| Merge | branch, index, files | `ORIG_HEAD`, the reflog | nothing: refused when a file is in the way | current branch, other side, options |
| Rebase | rewrites the branch's commits | `ORIG_HEAD`, the reflog | merge commits and what was changed only in them | branch, target, number of commits and of merges |
| Abort | returns to before the stop | HEAD's reflog, for commits only | resolutions, and **work done since the stop** (below) | each file and the number of commits, on a second press |
| Push | references on the remote | push again | nothing: a non-fast-forward is rejected | remotes and branch |
| Push, Force With Lease | overwrites the remote branch | none to rely on: the bare remote kept no reflog *(measured)* | commits on the remote, all of which the dialog has listed | their number and subjects, per remote |
| Push, Force | the same | the same | **also commits nobody here has seen** | the same, and that unseen commits can go |
| Delete on a remote | the remote's reference, the tracking branch | push it again, from a local copy | commits nothing else holds once the whole press is done; never unseen ones, by the lease | remotes, branch, commit, that one number |
| Fetch into a branch | the local branch | its reflog | with Force only: local commits, once the reflog expires | with Force: both commits, that number |
| Pull | as Merge, and the tracking branch | as Merge | as Merge | current branch, remote and branch, options |

One gap stays: between the writer's last reading and git's own there are milliseconds in which another program can
save a file or move a branch. Only the lease closes it, and only on a remote.

### What is measured to be lost, and what prevents it

| with git's plain command | loss | what the design does |
| --- | --- | --- |
| `git checkout --no-guess --no-overwrite-ignore -f --` on a branch named `-f` | exit 0, no output, every change gone, still on the old branch *(both)* | the name goes **after** `--` in `git switch`: right for `-f`, `--detach`, `HEAD` and a tag's name, with a modified and a staged file kept *(both)*. A branch named `-` means *the previous one*: refused |
| `git reset --hard`, target has a file where a folder of untracked files is | the whole folder *(both)* | listed as files in the way |
| `git rebase`, an ignored file has the name of one the branch once added and removed | the file is deleted, exit 0 | the replayed commits are searched too, and the rebase refused |
| `git merge --abort`, or `git reset --merge`, after work done during the stop | staged new files deleted, staged edits undone; an unstaged edit stays *(both for merge)* | named before the second press |
| `git rebase --abort`, the same | **unstaged** edits too, and commits made during the stop are on no branch *(both)*; an untracked file in the way was replaced on 2.25.1 and refused on 2.43 | the same |
| the setting `rebase.autoStash` | exit 0 with a file in conflict and the edit only in the stash *(both)* | switched off: git refuses and the edit stays in place *(both)* |
| the setting `submodule.recurse`, on a hard reset | an uncommitted edit *inside* a submodule *(both)* | switched off: the edit stays *(both)* |
| the setting `rebase.updateRefs` | moves other branches | switched off: the other branch stayed *(measured)*; 2.25.1 does not know it |
| `git push <remote> --delete refs/heads/x` after a colleague pushed | their commit *(both)* | the lease rejects it *(both)* |

### Failure and half-way states

| what happens | what git leaves | what the application does |
| --- | --- | --- |
| A write blocked by local changes | nothing changed *(measured for switch, merge, rebase)* | git's message, which lists the files. It never stashes by itself |
| Merge or squash conflict | files with markers; `MERGE_HEAD` for the merge only *(both)* | the stop dialog |
| Rebase conflict | **HEAD is detached**, the branch still at its old commit *(both)* | the same, saying the branch has not moved |
| Commit refused after a merge (hook or signature) | `MERGE_HEAD`, no conflict *(measured for a signature)* | the same, with git's message |
| Any action during an operation | `switch` refuses; `checkout` **goes through** and leaves the rebase behind *(both)* | the facts find it first and nothing is run |
| `index.lock` exists | switch and reset refuse cleanly; **merge half-starts**, saying *Automatic merge failed* *(measured)* | read again after a short one-shot wait, at most three times within about a second, since any `git status` of another program holds it for an instant (E01-M03's measurement); refused, with its path, only if still there. S01 argues the wait from an outside `git status` in a loop. **The application never deletes a lock**: another git may hold it |
| `config.lock` exists | a rename is made and then reported as failed *(both)* | the references are read again: *renamed, but its settings were not updated* |
| The branch moved since it was drawn | nothing | nothing is run; the dialog shows what arrived |
| Deleted here, not on a remote | the tracking branch stays *(measured)* | names both; the remote branch keeps its own menu, to try again |
| Already gone on the remote | the tracking branch | removed silently, as the inventory asks, once the remote itself says so |
| One of several remotes refuses | the others are updated *(measured)* | a line for each, and a retry of the failed ones |
| A hook fails after the change | **the change is made** and git reports failure *(measured)* | *done, but a hook failed*, with its words |

### Stopping a write is not stopping a read

A checkout, a reset and a merge over 4 000 files of 20 kB were each ended 0.12 s in *(measured)*:

- politely (`SIGTERM`), they removed their lock but left HEAD where it was and 1 131 to 2 346 files changed or added;
- killed (`SIGKILL`), the same with 908 to 2 050 files, **and `index.lock` stayed**, so later checkouts and resets
  fail. That `taskkill /F` does the same on Windows is an inference, for S01.

Ending only the *parent* is no better. Git went on after its parent was killed; when a hook wrote to the closed pipe
the merge did not happen, and otherwise it made its commit but left `MERGE_HEAD` *(measured, eight runs)*. On Windows
the parent's death may end git too: an inference, for S01; if so, holding the quit is essential. So:

| event | today | with these milestones |
| --- | --- | --- |
| Another repository is opened, or a selection applied | archives and details run on, their reply dropped | the write runs on under its own path; its result is told |
| Refresh | runs beside anything | waits for the write |
| An open is cancelled | `cancelOpen` kills reads under `endable` | a write is never under `endable` |
| The window closes, or the application quits | the utility process is killed at once | held until the write ends; quitting anyway needs a second request and a system dialog |
| Output handling throws | git is killed | the write runner collects and never throws into the stream |
| A hook leaves a process running | the request never ends | settles on git's own exit |
| The system shuts down, or the process crashes | a kill | cannot be prevented; the next action finds the lock or the operation and says so |
| *Stop* on a push or fetch | — | the client is ended. Stopped while the remote was finishing, **the remote was updated and the tracking branch was not** *(measured)*: the message says it may have been, and offers a fetch |

### Force With Lease while something fetches

The bare `--force-with-lease` compares the remote with the *tracking branch*. A fetch in the background, from an
editor or later from this application, moves that to commits nobody has looked at, and the lease then passes.
Measured: a colleague pushed, a plain fetch ran, and the bare form **overwrote their commit**; with the commit named,
the same push was rejected as *stale info*.

Naming a commit is not enough if it is read when the dialog opens, after such a fetch. So the dialog always lists the
commits that remote would lose, from the value it will name, and marks those that arrived since the graph was drawn.
If the reference moves again before the press, the writer refuses. For a branch the remote does not have, the value is
empty, which means *must not exist* *(measured)*.

### Hooks, signing, editors and credentials

- **Hooks run**, as in a terminal: they are the person's rules. A failing one is reported with its output, and
  `--no-verify` is not offered. So a repository can run code when a person acts on it, which `SECURITY.md` must say.
- **Signing** follows the person's configuration; a failure leaves the stop state above.
- **An editor must never open**: there is no terminal, and the write would wait for ever. Every write runs with
  `GIT_EDITOR=:`, which git takes as *keep the text* *(measured with `git commit --amend`)*.
- **Terminal prompts are off** with `GIT_TERMINAL_PROMPT=0`. A push to a server answering 401 then failed at once with
  *could not read Username … terminal prompts disabled* *(measured)*.
- **Credentials before E02-M02.** What signs in without typing works: a credential helper, an SSH agent, an askpass
  program in the environment (still asked with prompts off, *(measured)*). What needs typing fails with git's message
  and one added sentence: do it once in a terminal, then try again. **SSH** asking for a passphrase or an unknown host
  is not covered by git's variable; under a hidden console on Windows it is unmeasured, and *Stop* is the way out.

### Names, and the page that sends them

- The main process checks the `kind` and every field into a new object; the adapter checks again and builds full names
  itself.
- **`--` protects only what follows it**, so the page's names go after it, or inside a full reference, or are replaced
  by object names; the command lists are held to that by their own spec.
- **A remote branch is split by the list of remotes**, not at the first `/`, since a remote's name may hold one.
- **What this does not give:** proof that a person pressed the button. Script inside the page could ask for a write
  without a dialog. Against that stands what exists: no remote content, a policy of `script-src 'self'`, and names
  written only as text. A system dialog per action is rejected: it cannot hold a form.

### What the public text must say

Before the **review** of the first promotion that writes, since `AGENTS.md` §8 item 6 lets no other document change
after it, the orchestrator replaces the badge and the README passages with what is true: opening, reading and
refreshing never change a commit, a branch or a file (`git diff` may refresh git's own index cache, today as well:
measured 2026-12-24, git 2.43.0); an action changes them only when chosen; the ones that can lose work say so first.
For the first two milestones it may add that no action pushes, and that git itself may fetch missing files in a
partial clone. `SECURITY.md` gains *an action that does something other than what its dialog said* and *a write nobody
asked for*.

## Budgets

| ADR-0002 row | effect |
| --- | --- |
| Idle processor, timer wakeups | none: nothing polls. The hold on closing is an event |
| Load, parse, layout, memory per commit | none: no page field is added |
| Frame work | none expected: one `dblclick` listener on the spacer; `writeRow` unchanged. Paired verdict in S03 |
| Processes per refresh | stays 5; a write costs its own refresh and one check after it (3 git processes, 4 with a stash, by E01-M03's proposal). Cases count by command, not in total, because a window that regains the focus after a system dialog also checks once |
| Processes per dialog and per write | new: a few short reads, run twice. Four together took 9 ms in a two-commit repository *(measured)*; S01 counts them, S02 reads the time on Windows, where starting a process costs more. For the files in the way, S06 reads the time with 10 000 differing paths |
| Memory with 50 000 commits | one dialog, empty while closed; read by S02's paired job |

**Size.** Margins are 111 bytes in `renderer.js` and 39 in `repository.cjs`, so S02 to S05, S07, S08, S10 and S11 each
move budgets. Each also moves the browser build's own budget (E08-M01) in the same commit, with the same reason. For
scale, E05-M01-S01, a menu with no form, grew `renderer.js` by 5 027 bytes (its comment in `size-budget.json`). S02
measures the form; no estimate before that is honest.

## To be observed in the reference extension

On a throwaway clone with two local bare remotes, never on real work. Write behaviour in your own words; no
screenshots are kept. For each dialog: every control in order, what each is set to at first, which button is first,
what it names. **If never observed**, the choice written in the slice stands (owner's ruling of 2026-12-10).
1. *(S05)* On the Marketplace page, first: list every setting whose name begins with `dialog.` with its values and
   default.
2. *(S02, S03)* Right-click a commit, a branch that is not checked out, the checked-out branch, a remote branch: which
   entries, in which order, where are the dividers, which end in an ellipsis?
3. Create a branch: which controls? Type a space in the name: what appears? Use a name that exists: what is offered?
4. Double-click a local label, the checked-out one, a remote one, each half of a combined label, a tag. Is anything
   asked?
5. Check out with an uncommitted change that conflicts, and with one that does not. What is said?
6. Check out a remote branch when the local name is free, when it exists level, and when it exists behind.
7. While an action runs, what is shown? Are the scroll position, open details and branch selection kept?
8. *(S04)* Delete a merged branch, then an unmerged one: how is force offered, before or after the failure?
9. Rename a branch that has an upstream: does anything happen on the remote?
10. *(S06 to S08)* Merge a branch that is simply ahead: what results? Try each option alone, then together.
11. With Squash, is a commit made? Name each choice of message format and what the message holds.
12. Cause a conflict in a merge and in a rebase: what is shown, and what does the next right-click offer?
13. Rebase and reset: which options, which is first chosen, and is anything confirmed a second time?
14. *(S09 to S11)* Push with one remote, then with two, one failing: what is offered, set and shown? Which force
    modes, in which order, and with what warning?
15. Delete a local branch that also exists on two remotes; then a remote branch already deleted elsewhere.
16. Fetch a remote branch into a local one that has its own commit: what is offered, and when does force appear?
17. On a remote branch, how do *merge* and *pull* differ in the menu, and which options does pull have?

**For the owner, not the reference:** in S02's build, type a branch name with an input method for Japanese, Chinese or
Korean and press Enter to accept a candidate. The dialog must stay open.

## Questions for the owner

Questions 1 to 5 are needed before the first milestone; 6 and 7 can wait for the later ones.

1. Should branch actions ship as three milestones (create, checkout, rename and delete; then merge, rebase and reset;
   then everything on remotes), rather than as two (all local actions, then remotes) or as one? Recommended: three,
   because the first is useful alone and can never touch an uncommitted change, while the second holds the hard reset,
   the rebase and *Abort*.
2. May four entries be built with the milestone that has what they need: a branch from a stash in E05-M03, a commit's
   merge and reset here, interactive rebase in E02-M02, and Create Pull Request in E06-M02? Recommended: yes, each
   absent from the menus until then.
3. Should a checkout, merge or rebase be refused when it would replace a file git ignores, although git often replaces
   it silently? Recommended: yes, because such files are often local configuration with no other copy.
4. Until the settings window exists, may each dialog have a box that keeps its choices for next time, never for the
   ones that can lose work? Recommended: yes.
5. May the README's promise "writes to your repo: never" become "changes your repository only when you choose an
   action" with the first release that writes? Recommended: yes, because the present sentence would be false.
6. When a merge or rebase this application began stops on conflicts, is it enough to list the files and offer Abort,
   leaving the fixing, and anything begun elsewhere, to your editor or terminal? Recommended: yes, because the
   application cannot yet mark a file as resolved, nor know what an operation begun elsewhere holds.
7. May pushing ship before the credential prompt of E02-M02, working only when git can sign in without asking?
   Recommended: yes, with a sentence saying what to do when it cannot.

## Risks and what would change this plan

- **Size.** Unsplit, this is eleven slices in eleven waves, against five slices in four waves for E05-M01. A milestone
  is promoted whole, so checkout would wait for push. In two parts, the first release would already hold the hard
  reset, the rebase and *Abort*, where nearly every loss above was found.
- **E08-M01 comes first.** Its browser build offers no write (`MILESTONE.md`, S03) and implements the bridge a second
  time, so each new member needs an answer there. `menuGroupsOf` must be told that writing is impossible, so that
  entries are absent and a double-click does nothing.
- **The order.** The first two parts need no earlier feature, but S02 is written for E02-M01 and E01-M03 coming first.
- **E06-M01** comes before E05-M05 and builds the network part of S09 first, for fetch: the list of remotes as the
  only source of a remote's name, `--` before it, prompts off, and *Stop*. S09 then adds push, the lease, the deletion
  and the report per address to a runner already used.
- **Open finding #109** (focus goes to the page's body after a dialog closes) becomes worse with forms: S02 returns it
  to the open row or the table.
