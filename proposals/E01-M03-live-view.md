# E01-M03 · Live view — proposal

**Status:** a proposal, not approved. Written against `dev` at `ed7e4de`. No task file exists for it and none may be
written before the owner approves it (`AGENTS.md` §2).

**(probe)** marks what was measured for this proposal on 2026-12-24 in throwaway repositories (Linux, four cores, git
2.43.0, Node 22.24 unless said). Nothing here was measured on Windows; each sentence about it says so.

## Goal

After this milestone a person can leave the window open and trust it:

- A commit, checkout, stash or fetch made anywhere else shows in the graph by itself while the window is visible, and
  as soon as it becomes visible again when it was not. A file edited elsewhere does too on Windows and macOS; on Linux
  it shows on coming back to the window.
- What they were reading stays under their eyes: commits arriving on top do not push it down, and an automatic refresh
  waits for an open menu, dialog, list or drag. Open details and a diff stay open as long as their row still exists;
  they close, as today, when it does not (`keepDetails`, `src/ui/details-panel.ts`), for instance when the commit is
  amended.
- One key centres on HEAD and marks it, others jump between stashes, one refreshes. Each can be changed or removed.
- The list can go on loading by itself at its foot, and can open centred on HEAD.

**Out:** fetching from a remote on a timer (E06-M01 owns fetch); a key for the Find widget (E03-M02 adds its command
to S05's table, and must keep its match through a refresh); the settings window (E02-M03 takes the controls over);
naming a running git action, whose showing exists already (`running` in `src/ui/dialog.ts`) and gets its real users in
E05-M02.

One carried item lands here, though it names no milestone: *What Refresh keeps in place* (`docs/PLAN.md` §3), whether
the pixels or the commit at the top. S02 answers it.

## What exists today

**A refresh never writes the index; two reads of the uncommitted changes can.** Every command starts with
`--no-optional-locks` (`baseArgs`, `src/adapters/git-commands.ts:90`). **(probe)** With a tracked file touched,
`git --no-optional-locks status` left `.git/index` with the same hash and time, and a plain `git status` rewrote it.
Watches on the git directory and `refs/` heard **0** events from the application's status, `rev-parse`, `stash list`,
`for-each-ref` and `log`. So a refresh cannot trigger itself. `git diff` against the working tree does not obey the
option: `git --no-optional-locks diff --raw --numstat -z HEAD --` and `… diff HEAD -- <file>` rewrote the index when a
file read had been touched without changing (measured 2026-12-24, git 2.43.0). `uncommittedDiffArgs`, `fileDiffArgs`
and `fileUnstagedArgs` have that form, so opening the uncommitted changes, or a file of them, can cost one check; its
digest is equal and it sends nothing. S01 adds that case. Setting `diff.autoRefreshIndex=false` stopped the write, but
whether the list then names files that did not change is to be checked before anyone uses it. All this holds while the
application only reads: a write of E05-M02 makes events like any other git, so that milestone holds the checks while
its write runs, and rule 5 of the design makes the check after it silent.

**Other programs do make noise, and it can be told apart.** **(probe)** Ten plain `git status` runs made 20 events,
all named `index.lock`, and changed nothing. Every one of 37 actions tried (stage, commit, amend, nested branch,
checkout, detach, stash, stash drop, tag, `pack-refs`, `gc`, resets, a conflicted merge and its abort, and four in a
linked worktree) made at least one event whose name does not end in `.lock`, because git writes the lock and renames
it onto its target. So **names ending in `.lock` can be ignored**. What is left is not always a change (`pack-refs`,
`gc`).

**A refresh re-reads everything loaded.** `refresh` in `src/app/repository-host.ts` reads
`max(rows loaded, FIRST_PAGE_COMMITS)` commits into a fresh store and layout: after three Load Mores, 1200 commits, in
five git processes (`gitProcessesPerRefresh`, `perf/baselines.json`). **(probe)** On 60 000 commits, 502 references
and 20 000 tracked files, git alone, medians of nine, with approximations of the product's arguments:

| what is run | wall time |
| --- | --- |
| stash list, references and status | 106 ms, nearly all of it the status |
| a page of 300 / 10 000 / 50 000 commits, all five commands | 366 / 411 / 460 ms |

The log costs about 0.3 s even for 300 commits because `--date-order` walks the whole history; with a commit-graph
file it took 5 ms.

**The page is a function of three cheap readings.** The commits listed follow from the references, HEAD and the stash
list, which `referenceArgs`, `statusArgs` (`--porcelain=v2 --branch`) and `stashArgs` print. Exceptions, which the
Refresh button covers: with Use Mailmap on, a second edit of `.mailmap`; with the reflog option on, commits that
expire, or a detour (detach, commit, come back) that fits between two checks; `git replace`; deepening a shallow
clone.

**The order of the readings matters.** `readGitPage` (`src/adapters/git-page.ts`) reads the stashes, the log, the
references, the status. **(probe)** With a commit made between the log and the references, the page lacked the commit
while its readings already named it, so a later check found no difference. With references and status read **before**
the log, a commit made at any of the three places between readings made the next check differ.

**Two requests may overlap, with one hole.** Inferred from `src/app/repository-host.ts`: a Refresh fixes its size when
asked, so if a Load More is applied while it reads, its smaller page replaces the grown one and the rows are gone. A
person rarely does that; an automatic refresh would.

**What drawing a page does to the window** (`showPage`, `src/ui/graph-table.ts`):

- The offset is kept in **pixels**, so one new commit on top moves every row down by one under the reader.
- The context menu closes on any scroll (`src/ui/context-menu.ts`), so correcting the offset closes it. An **open**
  Branches list is rebuilt when its entries change (`src/ui/branch-control.ts`), so an entry can move under the
  pointer.
- After a manual Refresh the renderer asks again for open uncommitted changes. That reply goes through `reset` of
  `src/ui/file-pane.ts`, which scrolls the files to the top and **closes an open diff**; the case *a Refresh's re-read
  of the uncommitted changes closes the view* in `test/e2e/diff-view-closing.spec.ts` holds it.
- A failed read **replaces the graph with the failure view** (`report`, `src/ui/reporting.ts`).

**Keys.** `src/ui/keys.ts` has one `keydown` listener on the document: Escape, and arrows only while details are open.
It ignores fields, Alt and withheld events. The menu, the dialog and the opening notice take their keys in the capture
phase. `src/app/` sets no application menu, and Electron's typings say a default one is then created (File, Edit,
View, Window).

**Linked worktrees.** **(probe)** In one, `--git-dir` and `--git-common-dir` printed `…/.git/worktrees/wt`, which
holds HEAD and the index, and `…/.git`, which holds the branches. With E02-M01-S01's `--show-cdup --show-toplevel`
before them, two folders down, the four lines were `../../`, the root, the absolute git directory and `../../.git`; at
the root the last two were `.git` and `.git`. A relative line is relative to **the folder the probe was given**, not
to the root E02-M01 then opens, so the adapter resolves it against that folder. As far as the author knows,
`--path-format` is newer than the stated floor of git 2.25. Reftable repositories need a newer git than was at hand,
and `reftable/` of the common directory is from memory: S01 must make one and look.

**Node's recursive watch does not work for `refs/` on Linux.** **(probe, Node 22.24 and 24.18, the project's pin)** Of
four `git update-ref` calls on one branch about 0.2 s apart, a recursive `fs.watch` reported **one**. One plain watch
per folder reported all four. The recursive form also took one inotify watch per file: 10 201 for 200 folders of 50
files.

**Room.** Lines of code against eslint's 300: `src/ui/renderer.ts` has 300, `src/ui/graph-table.ts` 299,
`src/adapters/git-commands.ts` 296, `src/app/handlers.ts` 291 and `src/adapters/git-page.ts` 282 of them. New code
goes to new modules, and `renderer.ts` must lose lines first. The size budgets have 55 bytes left in `main.cjs`, 171
in `preload.cjs`, 39 in `repository.cjs`, 111 in `renderer.js` and 99 in `renderer.css` (sizes in the last comments of
`scripts/gates/size-budget.json`, against its budgets).

## The design in one page

1. **The utility process owns the watcher.** It owns the open repository and spawns git (ADR-0002 decision 2). In the
   main process every event would count against `idleMainWakeups`, held at 0.
2. **An event only starts a wait**, and a `.lock` name not even that. The wait ends after a short quiet, or at a
   longest wait while events keep coming.
3. **Then the watches are brought up to date, and after that the three cheap readings are taken and digested.** Same
   digest as the last page read: nothing is sent. Different: one message to the window.
4. **One check is always owed, never lost.** An event heard while a page or a check is being read, a check dropped
   because a new state was applied, a check that failed and a refresh that failed each leave one check owed.
5. **Each page carries the digest of its own readings**, taken before its log. So a refresh that a person or a git
   action (E05-M02) made leaves nothing to report, and a commit landing during a read makes the next check differ.
6. **The window decides when**, for the request and again for the reply. It is quiet when no request runs, no menu,
   list, panel, dialog, drag or opening notice is active, and nothing scrolls.
7. **Hidden means closed.** When the page stops being visible every watch is closed. On becoming visible, and on the
   window getting the focus, the watches are opened first and one check follows. That check waits for the end of the
   gap like any other. Only a focus with no loss of focus since the last page read began checks nothing, so opening a
   repository costs no extra process.
8. **No poll** (ADR-0002 decision 5). There is no interval. The only timers are one-shot: the wait of step 2, and at
   most five retries after a failure, none while hidden.

## Slices and waves

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | the repository says when it changed | 1 | While the window is visible, a change of the repository's branches, HEAD, index or stashes reaches the window, and an unchanged repository sends nothing, whatever other programs do in it. |
| S02 | the graph follows the repository | 2 | The graph refreshes by itself on that message, keeps the commit being read in place, and waits for menus, lists, dialogs, drags and scrolls. |
| S03 | edited files | 3 | A file edited, created or deleted outside updates the uncommitted row while the window is visible (Windows, macOS), at a cost held by a gate. |
| S04 | HEAD, stashes and the foot of the list | 4 | The view can centre on HEAD and mark it, go to the next or previous stash, open centred on HEAD, and load more by itself at the foot. |
| S05 | the shortcuts, each rebindable | 5 | Refresh, centre on HEAD and the stash jumps have keys that a person can change or remove, kept across restarts. |

**One lane per wave.** Every slice adds shipped code and so moves `scripts/gates/size-budget.json` and
`scripts/gates/module-manifest.json`; S01, S02, S04 and S05 also share `src/contracts/index.ts` and
`test/contract/shapes.snapshot.txt`, and S02, S04 and S05 share `src/ui/renderer.ts`. Every slice may need
`scripts/gates/mutation-survivors.json`.

### S01 · the repository says when it changed

**Files.** New: `src/ports/repository-watcher.ts`; `src/adapters/repository-watcher.ts` and its `.spec.ts`;
`src/adapters/git-digest.ts` and its `.spec.ts`; `src/core/live/change-wait.ts`, `index.ts` and `.test.ts`;
`src/app/live-watch.ts` (utility side); `src/app/live-handler.ts` (main side, as `src/app/archive-handler.ts`);
`src/contracts/repository-change.ts` and `.test.ts`; `test/e2e/live-messages.spec.ts`;
`test/e2e/budgets-live.spec.ts`; the slice document. Changed: `src/ports/index.ts`, `src/ports/repository-reader.ts`,
`src/adapters/git-commands.ts` (`--git-common-dir` becomes the fourth line of E02-M01-S01's probe, after the three
that slice reads by position), `git-page.ts` (the new order), `git-repository-reader.ts`,
`src/app/repository-host.ts`, `repository-protocol.ts`, `repository-client.ts` (a message with no request id),
`handlers.ts`, `main.ts`, `src/contracts/ipc.ts`, `bridge.ts`, `index.ts`, `src/preload/bridge.ts`, the shapes
snapshot, `perf/baselines.json` (the unit of `gitProcessesPerOpen` lists the processes **in order**),
`test/e2e/budgets-git.spec.ts`, `scripts/gates/budgets-paired-cases.js`, `.github/workflows/ci.yml` (the new case in
the matrix), the size budget and manifest.

**To check for red:** `git-process.spec.ts`, `git-colour.spec.ts` (both name the probe) and `git-page.spec.ts` in
`src/adapters/`; `perf/baselines.perf.test.ts`; `test/e2e/window.spec.ts` (*the bridge is the contract* wants one
bridge method per channel, of the same name: keep that); `vertex-tooltip.spec.ts` (renames `.git` away under the
window, which Windows may refuse while a folder in it is held); and those that count git processes, which a check on
focus would add to: `file-diff`, `file-actions`, `directory-diff`, `keyboard-cost`, `budgets-git`, and E02-M01's
`repositories-remembered` and `repository-search` (its folder dialog gives the focus back, and so owes a check).

**Design.**
- *What is watched:* this worktree's git directory, the common directory, `reftable/` when present, and `refs/`. On
  Linux every folder of `refs/` has a plain watch of its own; on Windows and macOS `refs/` has one recursive watch,
  which those systems offer natively (Node's documentation, not measured). Two forms, because Linux's recursive one
  misses updates, while on Windows a watch per folder could stop git from deleting an emptied one. The object store
  and `logs/` are not watched: **(probe)** the 37 actions were all heard without them.
- *Folders come and go.* The folders are listed and watched **before** the readings, again and again until a listing
  adds none, and a watch is dropped when its folder reports its own removal, because `pack-refs` removes a folder and
  the next branch may make it again. **(probe)** In ten tries of ten the remade folder had the same path **and the
  same inode**, the old watch heard nothing in it, and the old watch had reported the removal. A place that does not
  exist is skipped and picked up by a later listing.
- *The wait* is a pure function in `core/`, with the time passed in. Starting values for S01 to argue: quiet 300 ms,
  longest wait 2 s, and a **gap** after each check of ten times what the check and the page read after it took
  together. Simulated **(probe)** with the figures above: commits every 200 ms for a minute gave ten refreshes, 9 % of
  the wall time; without them, a single commit shows after the quiet and one check. Git's status uses several threads,
  so the gap does not bound processor time; the budgets cases do.
- *The digest* is of the raw bytes of `stash list`, `for-each-ref` and `status` under the selection in force: three
  processes, four when there is a stash (git's `stash list` then starts a `log`).
- *Failures.* A failed check **or a failed refresh** leaves a check owed, tried again with the gap doubled each time,
  at most five times; after that each event or focus tries once. Only a page read whole starts the count again, so a
  repository whose check works and whose refresh does not cannot turn the retries into a loop. The first failure is
  sent to the window with git's words, and so is the first check that works after it, even when the digest is the
  page's own. **(probe)** This matters: renaming a repository's folder away and back made no event, and git exited 128
  in between. The mark "already told the window" is cleared whenever a refresh of the open repository ends, **however
  it ends**, so a failed one does not silence the next message.
- *The state object changes* on an open, a cancelled open and a selection. An open and a cancel move the watches and
  owe a check; a selection of the same repository keeps the watches.
- *Which repository:* every message carries the number of its open, and the window drops one whose number is not that
  of the page it shows, so the repository left behind cannot refresh or mark the next one.
- *Whether it is following* is part of the message: fully; partly, past a cap of watches S01 argues, when only `refs/`
  and its first level are watched; or not, when a watch was refused or reported an error. An error event must be
  handled, or it ends the process. A network drive that simply says nothing **cannot be recognised**: there, focus is
  all there is.
- *If S01 measures on Windows* that even one watch stops a person from deleting or renaming their repository, or git
  from removing a worktree, or, once E05-M02 exists, the application's own branch deletion and rename, following is
  off by default there and only focus checks run.

**Proof.** Unit, mutated: quiet, longest wait, gap, an event during a read, a dropped check, a failed check, a failed
refresh, the retries' end, also when checks work and refreshes fail. Adapter specs: the table of git actions, in a
plain repository, a linked worktree, a subdirectory, with packed references, a remade folder, and reftable where git
has it; a commit made between two readings of a page makes the next check differ; the application's reads make no
event. End to end: one message for a commit; fewer messages than commits in a loop; none while minimised and one on
return; one after a cancelled open; a message sent for A after B was opened draws nothing; after a failed refresh,
another; focus lost and regained inside the gap, one check, after it; ten outside `git status` runs, no git process of
ours (a count, so an ordinary case and strict in every run). New budgets case, tagged `@budgets`: five idle visible
minutes with an outside `git status` every second, under ADR-0002's 0.5 % of a core for the application's processes.
The case first waits for an outside commit to be announced, so it never measures a window that follows nothing.
**(probe)** Twenty seconds of that made 88 events, 2 of them without `.lock`.

**Probes:** the `.lock` filter removed (the counting case and the budgets case); a focus inside the gap ignored; the
open's number ignored; the retry count started again by a check; the old reading order; `--no-optional-locks` removed,
with a tracked file touched first; a watch kept after its folder was removed; watches opened after the readings; the
"told" mark not cleared; an owed check dropped; `refs/` recursive on Linux. Continuous integration runs these specs on
Windows only, so the Linux form is watched red and green by the executor on Linux, and the audit says so.

**Risks.** S01's Base has no watcher, so the new budgets case ends there before its figure, and `AGENTS.md` §11 then
reads it as unmeasured: it holds nothing in S01's own run and is a carried finding, with the executor's reading
against 0.5 % recorded. The counting case guards the filter from the first day, and the pair guards the cost from S02
on. This needs no change of §11. No check refreshes the index, so after many files are touched without changing (a
fresh checkout by another tool) each check is dearer until another git rewrites it.

### S02 · the graph follows the repository

**Files.** New: `src/ui/live.ts` (the quiet rule, and the Refresh and Load More wiring, wherever E02-M01-S01 left it);
`src/contracts/kept-scroll.ts` and `.test.ts`; `src/ui/scroll-anchor.ts`; `test/e2e/live-view.spec.ts` and
`live-view-quiet.spec.ts`; the slice document. Changed: `src/app/repository-host.ts`, `src/ui/renderer.ts`,
`graph-table.ts`, `context-menu.ts`, `file-menu.ts`, `dialog.ts`, `menu-dialogs.ts`, `column-header.ts`,
`list-popup.ts` (E02-M01-S03; the Branches and the repository list alike), `repository-search.ts` (E02-M01-S04, whose
search counts as an opening notice), `graph-options.ts`, `details-controls.ts` (each of these says whether it is in
use), `details-panel.ts`, `diff-open.ts`, `shell.ts`, all in `src/ui/`; `src/contracts/index.ts`, the shapes snapshot,
the size budget and manifest, `README.md`. `graph-table.ts` has one line left, so `headerOf` and its two members first
move to `column-header.ts`, as a commit of its own.

**Tests it turns red or makes meaningless**, because they change the repository under an open window and then press
something themselves: `stale-load-more.spec.ts` (the first case), `commit-walk.spec.ts` (*starts over on a Load
More*), `details-dropped-and-listed-branches.spec.ts` (*a selected branch deleted since*), `open-repository.spec.ts`
(*refresh shows a commit made*), `archives.spec.ts` (*a failure of git is shown whole*, which deletes a tag and then
uses its label), `vertex-tooltip.spec.ts` (`.git` renamed away), all in `test/e2e/`. `refresh-control.spec.ts` counts
requests and labels. They first tell the window to stop following, through the bridge member the page uses when
hidden.

**Design.**
- *When:* a message sets one flag. The flag is looked at when it is set and when something ends: a request, a menu,
  either list, a panel, a dialog, a drag, the notice of an open, and scrolling (Chromium's `scrollend` event, so no
  timer).
- *The reply is held too.* The read takes long enough for a person to open a menu or start a scroll. When the window
  is no longer quiet, the page waits and is drawn at the next quiet moment, unless a later page was drawn or the flag
  was set again, which drops it and asks anew. Dropping it always was rejected, because the utility process has by
  then applied it and would report no difference again.
- *A Load More during a refresh:* the host, when the rows grew while it read, reads again at the grown size before it
  answers. That closes the hole for a pressed Refresh too.
- *Scroll:* the anchor is the first commit row wholly in view, by hash. In the new page the offset moves by the
  difference between that row's old and new position (`rowOffsetY` of `src/ui/geometry.ts`, so open details count).
  Gone, as after a rebase: the next visible row that survives; none: the pixels, as today. **At the very top the list
  stays at the top**, so a new commit is seen arriving. The rule is in `contracts/` because it decides (ADR-0002
  decision 1). Refresh and Load More use it as well. Keeping the commit rather than the pixels is the orchestrator's
  choice unless item 4 below shows otherwise.
- *Open uncommitted changes* are read again, except while one of their files' diff is shown: then the re-read waits
  for the diff to close. A manual Refresh keeps today's behaviour, so its case stays green. An equal reply is not
  drawn, so the files pane keeps its scroll. A message that only the files' contents moved (S03) does this and nothing
  else.
- *The button* says it is refreshing, as today, but an automatic refresh does **not disable** it: disabling a focused
  button drops the focus. A press while one runs starts nothing. Its title says when the repository is followed only
  in part, or not at all.
- *A failure of an automatic refresh never replaces the graph.* One notice in the strip under the bar (`mountShell`,
  `src/ui/shell.ts`) says what git said, whether the check or the refresh failed. S01's message that the repository
  can be read again sets the flag, and the page then drawn removes the notice.

**Proof.** Unit, mutated: the anchor with rows added, removed, reordered, all gone, uncommitted row appearing, top of
list. End to end: commit outside, drawn with no press; at a 40-row offset the same subject stays at the same pixel;
for each of context menu, Branches list, panel, dialog, column and details drag: open when the commit arrives, **and
opened while the refresh is being read**, still there after it, the row arriving once it closes; a scroll begun during
the read keeps one redraw a frame (`redrawsPerScrolledFrame`); Load More before and after an automatic refresh, no
loaded row lost in either order; repository folder renamed away and the window focused (the renaming makes no event),
the graph still there with the notice, then renamed back and recovered with no press; a refused watch shows in the
title. **Probes:** each clause of the quiet rule removed; the reply not held; the host's second read removed; the
anchor replaced by pixels; the "top stays top" clause removed; `report` used for the automatic failure.

**Risks.** An event that never comes (a missing `scrollend`) would hold the flag: S02 measures it for wheel, keys,
scrollbar drag and `scrollTop` writes in the project's Electron. Whether a covered window reports itself hidden on
Windows was not measured; if not, it only refreshes when nobody sees it. Renaming the folder may be refused on Windows
while it is watched; the case then uses a `.git` made unreadable another way.

### S03 · edited files

**Files.** New: `src/core/live/status-paths.ts` and `.test.ts`; `test/e2e/live-edits.spec.ts`; the slice document.
Changed: `src/ports/repository-reader.ts`, `src/adapters/git-page.ts` and `git-repository-reader.ts` (a page carries
the second digest too, or an edit before the first check has nothing to be compared with), `repository-watcher.ts` and
`git-digest.ts`, with their specs, `src/core/live/change-wait.ts`, `index.ts` and `change-wait.test.ts`,
`src/app/live-watch.ts`, `test/e2e/budgets-live.spec.ts`, `scripts/gates/budgets-paired-cases.js`,
`perf/baselines.json`, the size budget and manifest. No window file: S01's message type and S02's handling already
cover it. **To check for red:** `details-panel.spec.ts` (*a Refresh asks again*), `file-actions.spec.ts` (*follows a
rename*, and the case that counts processes), `file-actions-guards.spec.ts`.

**Design.** The git directory hears nothing of an edit **(probe)**, so the working tree needs a watch of its own. On
Windows and macOS: one recursive watch of the top level, events under `.git` ignored. **On Linux: none**; edits are
seen on focus and on becoming visible, because the recursive form costs a watch per file there and missed updates.
Following edits on two systems and not the third is the orchestrator's choice: without S03, Windows would lose it and
Linux gain nothing.

*Ignored folders* are not filtered by name, because a list of them goes stale silently. Instead, checks started by the
working tree that find nothing double their gap each time, up to 30 s, until one finds something; events of the git
directory keep the normal gap. Without that, a write a second into an ignored folder would keep checks at 9 % of the
wall time (simulated, **(probe)**). The price: during a long build an edit can take that long to show.

*A second edit of a file already modified* changes no byte of the status **(probe)**. So a second digest is made of
the size and time of the files the status lists, up to 1 000 of them; **(probe)** it changed on the second edit, and
reading 1 000 took 1.5 ms. Only that digest different: the message says the files' contents moved, and the window
reads open uncommitted details again and nothing else. A build in an ignored folder changes neither digest.

**Proof.** Unit, mutated: the paths of every kind of status record, the doubling and its reset. Adapter spec on
Windows: edit, create, delete, rename, nested, ignored. End to end: the uncommitted row appears and goes; open details
show a second edit. Budgets: 60 s of writes into an ignored folder, and a loop of outside commits with 5 000 rows
loaded, processor time of all processes, held to baselines S03 measures; the first waits for an edit to show, so its
Base reads as unmeasured, as in S01. **Probes:** the doubling removed; `.git` events not ignored; the second digest
left out; the watch left open when hidden.

**Risks.** This is the slice most likely to need cutting. The Windows watch may hold the folder (S01's fallback
applies), and its buffer can overflow in a flood; an overflow counts as an event.

### S04 · HEAD, stashes and the foot of the list

**Files.** New: `src/contracts/row-jumps.ts` and `.test.ts` (the next and previous stash row, HEAD's row);
`src/ui/jumps.ts`; `src/ui/loading-controls.ts` (two checkboxes); `src/app/menu.ts`; `test/e2e/row-jumps.spec.ts`,
`load-at-foot.spec.ts`; the slice document. Changed: `src/contracts/graph-options.ts` and its test (two fields, as its
header describes), `src/contracts/index.ts`, the shapes snapshot, `src/ui/graph-options.ts`, `src/ui/graph-table.ts`,
`src/ui/pool-rows.ts` (a set of marks per row, not per recycled element, HEAD's the first), `src/ui/renderer.ts` or
`src/ui/live.ts`, `src/ui/renderer.css`, `src/app/main.ts`, the size budget and manifest. **To check for red:**
`keyboard-moves.spec.ts` (*asks for no more commits*, which goes to the last row), `graph-options.spec.ts`,
`uncommitted-and-muted.spec.ts` and `commit-walk.spec.ts` (*at the window minimum*), `graph-table.spec.ts`,
`open-scroll.spec.ts`, `budgets-frames.spec.ts` and `open-repository.spec.ts` where a page with more to load is
scrolled to its foot.

**Design.** Both choices are the person's, not the repository's, beside the other graph options, until E02-M03.
Loading at the foot presses the existing control: a scroll event that brings the foot into view while more exist and
no request runs. Nothing is loaded on opening because the list is short; that needs a scroll or a press. It is on
until the reference is seen to have it off: the orchestrator's choice. Not loaded ahead of the foot, because every
load re-reads all rows (`loadMoreReadGrowth`).

**Only a scroll a person makes loads.** A scroll the application writes (a jump, S02's anchor, a Find move of E03-M02)
records the offset it left, and a scroll event at that offset loads nothing. An offset, not a flag: a write that moves
nothing makes no event, and a flag left set would swallow the person's next scroll (inferred; to be tested).

`jumps.ts` brings **any** row into view, centred or by the smallest scroll, counting the gap of open details; E03-M02
uses it and the marks for its matches. Centring moves the list and opens nothing; the mark is one CSS animation that
ends by itself, and a still mark where the system asks for less motion. HEAD not on the loaded page: nothing moves.
On-load centring happens on an open only, never on a refresh. S05 gives the commands keys. Until S05 merges they are
reached by the on-load option and by tests.

*The application menu* is replaced in this slice, whether or not S05 stays, if the owner agrees (question 2):
E05-M02's forms and E03-M02's field need its copy and paste, and E05-M02 needs it to hold no reload during a write.
The new one keeps cut, copy, paste, select all, closing and quitting, and no key of S05's table.

**Proof.** Unit, mutated: no stash, one, before the first, after the last, HEAD unknown, uncommitted row present. End
to end: one load per arrival at the foot, none when idle at the foot for five seconds, none on open; HEAD centred to a
pixel; the mark gone from a row recycled by a scroll; a jump that ends at the foot loads nothing; copy and paste by
key in a field, and no key that reloads the page. **Probes:** the one-at-a-time guard removed; the mark set on the
element; the written offset not compared; the default menu put back. **Risks:** scrolling to the end of 50 000 commits
is 166 loads of growing size, and from then on every outside commit re-reads them all. S04 prints both times there.

### S05 · the shortcuts, each rebindable

**Files.** New: `src/contracts/key-bindings.ts` and `.test.ts`; `src/app/key-bindings-store.ts` (the pattern of
`src/app/graph-options-store.ts`); `src/app/key-bindings-handler.ts`; `src/ui/shortcuts.ts`; `src/ui/key-controls.ts`;
`test/e2e/shortcuts.spec.ts`, `shortcuts-kept.spec.ts`; the slice document. Changed: `src/ui/keys.ts` (order only),
`src/ui/graph-options.ts`, `src/ui/shell.ts`, `src/ui/renderer.ts`, `src/ui/renderer.css`, `src/app/handlers.ts`,
`src/app/main.ts`, `src/contracts/ipc.ts`, `bridge.ts`, `index.ts`, `src/preload/bridge.ts`, the shapes snapshot, the
size budget and manifest, `README.md`. **To check for red:** `keyboard-escape-menu.spec.ts` (*no key is taken*) and
`keyboard-cost.spec.ts` (*unhandled keys schedule nothing*), if a default is one of the keys they press;
`window.spec.ts` (one bridge method per channel); and the panel's cases in `graph-options.spec.ts` (*the panel lists
both options*), `commit-walk.spec.ts` and `uncommitted-and-muted.spec.ts` (*at the window minimum*).

**Design.**
- *One table in `contracts/`*: command, default binding, binding in force. A binding is a set of modifiers and one
  key, written `Mod+…`, where `Mod` is Ctrl or Cmd as `keys.ts` already treats them, or `null` for unassigned. **The
  defaults are left open here** and are to be read before the milestone starts (item 11 below).
- *Later commands.* The table has a row for Find from the start, default `Mod+F` (E04-M01-S11's slice document leaves
  Ctrl+F to E03-M02), with no command behind it until that milestone, so nobody gives its key away meanwhile. For any
  other later command a kept binding wins: the new command starts unassigned and says so.
- *Kept* in one file `key-bindings` in the user-data folder, written by the main process like the other options. A
  record holds only what was changed, so a later default reaches people who never touched it. An invalid record is
  nothing kept.
- *Rebinding before E02-M03:* a Keyboard Shortcuts group in the Graph Options panel, one button per command showing
  its key. Pressed, it takes the next key press; Escape leaves it, Backspace unassigns. Rejected: a file to edit by
  hand, which nobody finds. Question 1 asks for it; the same ruling should serve E05-M02's dialog defaults.
- *Conflicts:* giving a command a key another has **moves** the key: the other becomes unassigned and says so at once
  (the orchestrator's choice, to be overruled). Escape, Enter, Tab, Space, plain arrows and a plain letter are refused
  with a sentence; so is any combination the arrows of open details use.
- *With `keys.ts`:* the new listener is on the document in the bubble phase, after the menu's, dialog's and notice's
  capture listeners, and ignores what they withheld, fields, and everything S02's quiet rule waits for except
  scrolling: an open menu, either list, panel, dialog, drag or opening notice. The arrows and Escape stay there and
  are not rebindable here unless the observation shows the reference lets them be. Up and Down with nothing open
  already scroll the list by 40 px, by the browser (measured by E04-M01-S11, its slice document); this milestone
  leaves that alone and closes the inventory's "Up and Down scroll the view" with it.

**Proof.** Unit, mutated: parsing, matching with extra modifiers, conflict, refused keys, a partial record, a wrong
record. End to end: each command by its key; none with the menu or dialog open or in the filter box; rebound, kept
after a restart, unassigned. **Probes:** the field check removed; the conflict left as two commands on one key.
**Risks:** keyboard layouts where a key needs AltGr, which arrives as Ctrl+Alt on Windows; bindings match the typed
character and never Ctrl+Alt together.

## Contract changes

- `CHANNELS` in `src/contracts/ipc.ts`: `followRepository` (request) and `repositoryChanged` (push) in S01;
  `keyBindings` and `chooseKeyBindings` in S05. Three comments that call `unkeptChoice` the only push become false and
  change in S01: two in `ipc.ts`, one in `bridge.ts`.
- `GitGraphicalBridge`: `followRepository({ following })`, `repositoryChanged(listener)`; `keyBindings()`,
  `chooseKeyBindings(bindings)`.
- New types: `RepositoryChange` (the page is out of date, or only files' contents moved; the repository could not be
  read, with git's message, or can be read again; whether it is followed fully, in part or not; and the number of the
  open it is about, `OpenedPage`'s of E02-M01-S01), `KeyBinding`, `KeyBindings`, `CommandName`. New functions: the
  scroll anchor, the row jumps, the binding table.
- `GraphOptions` gains two booleans, load at the foot and centre on HEAD when opening.
- `src/ports/`: a new `RepositoryWatcher`; `RepositoryReader.readDigest`; `RepositoryPage` gains its digest. The
  watched places are part of the answer of E02-M01's `locate`, kept with the open's state; a Refresh, which still runs
  the probe, brings them up to date. `GraphPage` and `RefreshRequest` do not change.
- ADR-0002 decision 2's table gains "watching the repository" (utility process), approved with this milestone.

## Budgets

| ADR-0002 row | effect |
| --- | --- |
| CPU while idle, no timer wakeups | The `memory` case idles five minutes on a watched repository, so it covers the quiet case unchanged; `idleMainWakeups` stays 0. Another program asking for the status is idle too, by the ADR's words (visible, no input): S01's new case holds it under the same 0.5 %. Callbacks in the utility process are not counted by either; the processor time includes them. |
| CPU while the repository or its files change | Not in ADR-0002. The gap spaces it; S03's two cases hold it. |
| Main-thread work per frame | No refresh is drawn during a scroll (S02). `frames-scroll` must not move. S04 adds one comparison per scroll event, to be measured by that case. |
| Memory at 50 000 commits | One watch per folder and a digest per page: small, inferred. Read by the `memory` case. During an automatic refresh the old and the new page exist together, as in a manual one; S02 prints the peak after ten in a row. |
| Cold start, load | The probe asks one more question in the same process. Digesting three outputs: to be measured by S01 with `start-open` and `start-load`. |
| Git processes | Open 6, Refresh 5, Load More 5: unchanged in number, in a new order. New figure: 3 for a check, 4 with a stash. E02-M01-S04 adds one after the page where `.gitmodules` exists. |

**Size.** Every slice passes a budget and moves it once, to the measured size plus Base's margin, with the reason. One
that grows `renderer.js` or `renderer.css` grows the browser build too and moves the budget E08-M01 gives it in the
same commit.

## To be observed in the reference extension

Set-up for all: version 1.30.0 (`docs/PLAN.md` §7) with no setting changed; a clone with about 1 000 commits, two
local branches, one remote, two stashes; a terminal beside the window. Write what is seen, not why. Nothing is
recorded in this repository about these yet, except that Up and Down scroll with nothing open and that keys with F, H,
R, S and Shift+S exist (E04-M01-S11's slice document, *Not in this slice*), with no record there of what each does.

**S01 to S03** 1. With the view visible, in the terminal: commit, make a branch, tag, stash, drop the older stash,
check out. For each: does the view change by itself, and after about how many seconds? 2. Edit and save a tracked
file; create an untracked one. Does the uncommitted row change by itself? How soon? 3. Hide the view behind another
tab, commit twice, come back. Is it already up to date, or does it change after? 4. Scroll about 200 rows down, note
the top row, commit from the terminal. Which row is at the top after? Repeat at the very top. 5. Commit from the
terminal with each of these open: a commit's details, the uncommitted changes' details, a right-click menu, a dialog.
What happens to each? 6. What shows while a refresh runs, where, and does it differ between a pressed refresh and an
automatic one?

**S04** 7. Scroll to the foot of the loaded commits. Do more load without a press? What shows meanwhile? What is the
default of `loadMoreAutomatically`, and what does the page say of it? 8. Turn `onLoad.scrollToHead` on with HEAD on an
old commit, then on one not loaded. Where does the view land? What is its default? Does a refresh do it again? 9. Use
the key that goes to HEAD: how does the row look, for about how long, and do details open? 10. Use both stash keys at
the top, between the stashes, past the last. Does it wrap, stop or do nothing? Do details open?

**S05** 11. From the settings list, for every `keyboardShortcut.*`: its name, its default, and which values it
accepts. 12. Give two of them the same key. What happens? 13. Press each key with the details open, a menu open, a
dialog open, and the cursor in the filter box. 14. With nothing open, press Up and Down: how far does the view move,
and does holding them repeat?

**Item 11 is due before the milestone starts.** The names, defaults and values should be in the settings list, which
`AGENTS.md` §1 allows to be read as the Marketplace page publishes it, so it needs no machine. If they are still
unknown, S01 to S04 go ahead and S05 leaves the milestone, as question 3 asks.

**If the rest is never observed:** items 1 to 6, the design above. 7 and 8: load at the foot on, centre on HEAD off. 9
and 10: no details open; stop at the ends. 12 to 14: the design of S05.

## Questions for the owner

1. May the shortcuts be changed from a group in the Graph Options panel until the settings window of E02-M03 exists?
   Recommended: yes, otherwise the shortcuts ship fixed.
2. May Electron's ready-made menu bar (File, Edit, View, Window), which nobody chose, be replaced by one without
   entries whose keys collide with ours? Recommended: yes, keeping what copy, paste and closing need.
3. If the shortcuts' defaults are still unknown when the rest is ready, may S05 leave this milestone so that it can be
   released? Recommended: yes, dropped here and taken by E02-M03 by name.

## Risks and what would change this plan

- **Everything measured here ran on Linux; the product is verified on Windows.** S01's first act is to repeat the git
  actions, the `.lock` rule and the held-folder tries on the Windows runner.
- **E08-M01** adds a second implementation of `GitGraphicalBridge`. It must answer `followRepository` by following
  nothing and never report a change; Refresh, its key and the key group's Refresh line are absent there. Centring on
  HEAD and loading at the foot work on a snapshot; there are no stashes in one, so those keys do nothing. It is
  planned first, so S01 and S05 change its bridge file too, and their boundaries must name it.
- **E02-M01** (before this) changes what "the open repository" is: switching must close the old watches and open the
  new. S01 ties them to the state object of an open. Both milestones change `src/app/repository-host.ts`,
  `src/app/handlers.ts`, `src/ui/shell.ts`, `src/ui/renderer.ts`, and the three it adds, `src/app/open-handlers.ts`,
  `src/ui/session.ts` and `src/ui/list-popup.ts`. Only the folder shown is watched.
