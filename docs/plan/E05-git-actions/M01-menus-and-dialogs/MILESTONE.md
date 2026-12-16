# E05-M01 · Menus, dialogs and read-only actions

**Epic:** E05 · Git actions from the graph
**Base tag:** v0.6.0
**State:** approved, planned

## Goal

A right-click on a commit, a branch, a remote branch, a tag or a stash opens that thing's menu, as in the reference
extension (the uncommitted changes row gets its menu in E05-M03, since every action on it writes), and the actions in it that change nothing in the repository work:
copying a commit's hash and subject, a branch's, tag's or stash's name and a stash's hash; reading an annotated
tag's details in a dialog; and saving a tar or zip archive of a branch or a tag. The menus and dialogs are the frame
every later action of E05 is added to. The milestone is promoted as **v0.7.0**.

Approved by the owner on 2026-12-14: "sim, aprovo o épico e o milestone". Its scope is `docs/PLAN.md` §2, E05, the
**Framework** block.

**No action of this milestone writes to a repository.** The only file it writes is the archive, at a place the person
chose.

## Before the first task

The menus of every target, their entries, order, dividers and ellipses, how a menu closes, the dialogs' controls and
keys, what each copy action puts on the clipboard, the annotated tag details dialog and the archive's flow are
**observed in the running reference extension first** (`AGENTS.md` §1, §7 *Open the actual thing*), by an observer
context following `.omc/observations/BRIEF-menus-and-dialogs.md`, as E01-M02 did. The questions the brief marks as
answered by the Marketplace page are read there by the orchestrator first, so the observer runs only what the page
does not say. Each slice's task is written from those observations, in this project's own words.

**Where the work lands, read from the code at `9b39d64` by the planner on 2026-12-14** (the task author confirms each
boundary):

- The renderer's events are in `src/ui/`: the graph's rows in `graph-table.ts` and `row-element.ts`, the labels in
  `aligned-labels.ts` and `ref-icons.ts`, and the two menus that exist, the file menu of the Commit Details View
  (`file-menu.ts`, `file-context.ts`) and the column header's (`column-header.ts`).
- The decisions the renderer shows live in `src/contracts/` (the mutation gate's ring), as `branch-menu.ts` does for
  the Branches dropdown.
- Every channel is named in `src/contracts/ipc.ts`, typed in `src/contracts/bridge.ts`, exposed by
  `src/preload/bridge.ts` and answered in `src/app/handlers.ts`. The clipboard is written by the main process
  (`src/app/file-action-handler.ts`); native dialogs are opened there too (`handlers.ts`).
- Git runs only in the utility process (`src/app/repository-host.ts`, behind `src/app/repository-protocol.ts`),
  through the port `src/ports/repository-reader.ts`, whose adapter builds every invocation in
  `src/adapters/git-commands.ts` and runs it with `src/adapters/git-process.ts`.
- Options are kept by the main process, one JSON file each under the user-data folder: the graph's in
  `src/app/graph-options-store.ts`, checked by `src/contracts/graph-options.ts`, chosen from the panel of
  `src/ui/graph-options.ts` (E01-M02-S01).

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | the context menus and copy actions | 1 | A right-click on each of the five targets opens its menu as the reference shows it, closed by the next interaction, with dividers and ellipses; its copy entries put the hash, subject or name on the clipboard, and a branch's menu can select it in the Branches dropdown. |
| S02 | reading a tag and writing an archive | 1 | The git adapter reads an annotated tag's name, tagger, email, date, message and object and commit hashes, and writes a tar or zip archive of a reference to a chosen file, with git's error when it fails. |
| S03 | dialogs and the annotated tag's details | 2 | Dialogs in the application's theme, closed by Escape, show git's errors and an annotated tag's details, opened from the tag's menu. |
| S04 | archives | 3 | A branch's or tag's menu saves a tar or zip archive where the person chooses; the running action is named while it runs, and a failure shows git's error. |
| S05 | which actions the menus show | 4 | Each menu action can be hidden, as the reference's `contextMenuActionsVisibility` allows, from a control in the window, and the choice is kept. |

S01 and S02 share no file: S01 is the renderer, the contracts and the copy channel; S02 is the port, the adapter and
the parsing ring, with no channel. S03 and S04 both add a question to the utility process and a channel, so they run
one after the other. S05 filters the menus S01 builds and adds to the options S01 of E01-M02 built, so it runs last.

Scope and boundary of each slice live **only** in its task file (`AGENTS.md` §3).

**Decided by the orchestrator on 2026-12-14, for the owner to overrule** (the planner's two questions; the owner
approved E05 whole that day, and the order of work inside it is the orchestrator's):

- The dialogs' form controls (reference inputs with space substitution, dropdowns that scroll, Enter through input
  methods for Chinese, Japanese and Korean), each dialog's defaults as settings (`dialog.*`) and dialogs that name the
  current branch **move to E05-M02**, the first milestone with a dialog that has a form or acts on a branch. Built here,
  they would have no user for a whole milestone. `docs/PLAN.md` §2 is amended to match.
- The branch menu's entry that selects the branch in the Branches dropdown, which E03's epic left for this milestone and
  no milestone held, **is S01's**: one entry of the branch menu, using the selection E03-M01 built.

**The orchestrator's choices, for the owner to overrule:**

- The file menu of the Commit Details View and the column header's menu keep their own code; S01 does not move them
  onto the new menus. Doing so is a refactor no user would see, and it would put files of E04 and E01 in S01's boundary.
- Each option gets a control in the window, as for E04-M01 and E01-M02; E02-M03's settings window takes them over.
- "The scroll position is kept" after an action matters once an action changes the graph; no action of this milestone
  does, so it is checked in E05-M02.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11; continuous
integration runs every gate on every lane and on the reviewed commit. The milestone is reviewed once, at its end
(`AGENTS.md` §7).

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.6.0 |
| reviewed commit | `2d58c8810444a6421400eaff90ddfac4c3d1fa95` (review round 01, `FAIL` on one blocking finding) |
| review rounds | 1 |
| tasks | S01–S05 merged; FIX-01 merged on a green run at its head (`AGENTS.md` §7) |
| tag created | v0.7.0 |
