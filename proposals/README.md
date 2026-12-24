# Milestone proposals: four drafts read together

**Status:** proposals, not approved, written against `dev` at `ed7e4de`. They are not task files, `MILESTONE.md` or
`EPIC.md`, and none may be written from them before the owner approves each milestone (`AGENTS.md` §2). Nothing here
was run on Windows, where the application is verified, and nothing was observed in the reference extension: each
draft says what it measured, on Linux, and what it left to be observed. E08-M01 is planned first and is not part of
this folder.

`dev` moved to `60af76a` while these were written, by documents only (E08-M01 started, and ADR-0002 gained its two new
folders), so what is said about code holds there. What it adds for these drafts: the browser build's side of the bridge
lives in `web/` and may import `contracts/` only, which is one more reason for the answer E02-M01's question 6 asks.

| draft | milestone |
| --- | --- |
| [E02-M01-repository-management.md](E02-M01-repository-management.md) | Repository management |
| [E01-M03-live-view.md](E01-M03-live-view.md) | Live view |
| [E05-M02-branch-actions.md](E05-M02-branch-actions.md) | Branch actions, drafted as three milestones |
| [E03-M02-find-widget.md](E03-M02-find-widget.md) | Find widget |

## Comparison

| | E02-M01 | E01-M03 | E05-M02 | E03-M02 |
| --- | --- | --- | --- | --- |
| a person gains | the last repository on start, a list to switch, folders searched, submodules | a graph that follows the repository by itself, keeps the row being read, jump keys, loading at the foot | create, check out, rename, delete a branch; later merge, rebase, reset; later push, pull, fetch | a phrase searched over the loaded commits, with marks, Enter to move, details on each match |
| slices, waves | 5 in 4 | 5 in 5 | 5 in 5, then 3 in 3 (a new E05-M04), then 3 in 3 (a new E05-M05) | 3 in 3 |
| contract | 7 channels added, 1 removed; `OpenedPage` gains path and number; 2 ports changed or new | 4 channels, the second push to the window; `GraphOptions` +2; 1 new port, 1 changed | 2 channels, then 2, then 1; `MenuTarget` changes; a second port for writes | one new module in `src/contracts/`; no channel, port or bridge change |
| size and performance | 6 to 9 KB of `renderer.js` estimated; an open stays at 6 git processes | the only one that can move idle CPU; a new budgets case; 3 or 4 git processes a check | every window slice moves a budget; no estimate before its S02 measures the form | a new benchmark; about 5 KB a slice by the nearest slices; 4 ms steps while typing |
| main risk | moves code out of two full modules while changing it | watches on Windows are unmeasured and may hold folders | the first writes: a regression loses a person's work | the bar has no room at the minimum window |
| observe first? | the Marketplace settings list; the rest has defaults | item 11 (the keys' defaults), from the Marketplace page, before it starts | item 1 from the Marketplace page; the rest has defaults | items 1 to 9 before S01; 1, 4, 6, 10 and 17 can change the design |
| blocked by | E08-M01 (its snapshot chooser), the ADR amendment below | Windows readings in S01, an ADR-0002 decision 2 amendment | its questions 1 to 5, Windows readings in S01 | the ADR amendment below |

All four are single-lane almost everywhere: only E02-M01 has a wave of two. The registers they share (the contract
index, the shapes snapshot, the size budget, the module manifest, `renderer.ts`) are why.

## Recommended order

E08-M01 (planned) → **E02-M01 → E01-M03 → E05-M02** (create, check out, rename, delete) **→ E03-M02** → E06-M01 →
E05-M04 (merge, rebase, reset) → E05-M05 (push, pull, deletion on remotes) → E02-M02.

`docs/PLAN.md` §5 has E02-M01, E01-M03, E05-M02, E06-M01, E03-M02. The first three stay. The differences: E05-M02 is
split in three, E03-M02 moves one place earlier, and the two later parts of E05 are placed around E06-M01.

- **E02-M01 first.** It settles what "the open repository" is (a path and a number on every opened page, and a
  message when it is shown), which E01-M03's watcher and E05-M02's writes both lean on, and it takes the opens out of
  `renderer.ts` and `handlers.ts`, the two modules every later milestone needs room in. It rebuilds the bar before
  E03-M02 adds a button to it. It cannot harm a repository.
- **E01-M03 second.** It changes the order of a page's readings and adds the watcher to the process that E05-M02
  then adds its write queue to. It also delivers three pieces others use: the scroll kept by commit (every refresh
  after a write), bringing a row into view, and the table of keys (both for Find).
- **E05-M02 third, its first part only.** The code whose regression costs a person's work is then written on a
  utility process the two milestones before it have finished reshaping, not under them. Checkout is what the owner
  asked for on 2026-11-17 (`docs/PLAN.md` §5).
- **E03-M02 fourth.** Three slices, no channel, ready as drafted, and it uses E01-M03's pieces. It also puts a release
  between the first writes and the dangerous ones, so that checkout and deletion are used on real repositories
  before a hard reset ships.
- **E06-M01 before E05-M05.** Fetch is the network action that loses no local work and answers the owner's other
  note of that day (remote changes cannot be seen). It should build the network runner and *Stop* that the E05 draft
  puts in its S09; E05-M05 then adds push to a runner already in use. Pull needs E05-M04's merge, so E05-M05 is
  last of the three. E06-M01 has no draft yet and needs E05-M02's dialog form.
- **E02-M02 after them**, as in the plan: its terminal is what interactive rebase waits for, its credential prompt
  what push lacks (E05 question 7), and its command log has two runners to cover by then.

**The strongest argument against it.** Nothing in E02-M01 or E01-M03 was asked for by the owner, and checkout was.
Each is five single-lane slices, so checkout arrives three milestones from now. The E05 draft says its first part
needs nothing earlier. Run straight after E08-M01 it would make its own room in `renderer.ts`, and the two milestones
after it would each reshape the process that holds its write queue; that risk, and one release that writes sooner,
is the trade. Find could equally go first as the quickest gain, at the cost of building the row reveal and the key
handling that E01-M03 then replaces.

## Files that more than one changes

Counts are lines by lint's rule at `ed7e4de`, limit 300, as the drafts measured them.

| file | E02-M01 | E01-M03 | E05-M02 | E03-M02 | what the order buys |
| --- | --- | --- | --- | --- | --- |
| `src/ui/renderer.ts` (300) | S01, S03 to S05 | S02, S04, S05 | S02, S05 | S02 | each draft plans its own first move out of it; only the first mover's holds, the others recount |
| `src/ui/graph-table.ts` (299) | | S02, S04 | S02, S03 | S02, S03 | only E03 names a move (`headerOf`); the first to touch it must make it |
| `src/ui/shell.ts`, `renderer.css` | S03, S04 | S02, S05 | S04, all | S02, S03 | E02-M01's bar is what the Find button is measured on |
| `src/ui/branch-control.ts` | S03 (to `list-popup.ts`) | S02 | | | after the extraction, "a list is open" is said once for both lists |
| `src/ui/dialog.ts`, `menu-dialogs.ts` | | S02 | S02 on | | E05's form keeps E01's "in use" signal |
| `src/ui/graph-options.ts` and its spec's counts | | S04, S05 | every slice | S02 | the counts (36 presses, 35 controls, 13 boxes) are restated by each |
| `src/ui/pool-rows.ts`, `details-panel.ts` | | S02, S04 | | S02 | a mark per row and a row brought into view: build once, in E01-M03-S04 |
| `src/app/handlers.ts` (291) | S01, S03, S04 | S01, S05 | S02, S05, S10 | | E02-M01-S01 moves the opens out |
| `src/app/repository-host.ts`, `repository-protocol.ts` | S01, S04 | S01, S02 | S02, S07, S10 | | the reason writes come third |
| `src/app/main.ts`, `repository-client.ts` | S01, S03 | S01, S05 | S02, S10 | | |
| `src/adapters/git-commands.ts` (296), `git-page.ts` | S01, S02 | S01, S03 | S01 (comment) | | one probe command, changed twice |
| `src/contracts/index.ts` (241), `ipc.ts`, `bridge.ts`, `src/preload/bridge.ts`, the shapes snapshot | S01, S03 to S05 | S01, S02, S04, S05 | S01, S02, S05, S10 | S01 (index, snapshot) | the index may need splitting by E05-M02 |
| `size-budget.json`, `module-manifest.json`, `mutation-survivors.json` | all but S02 | all | all | all | every shipping slice moves a budget |
| `perf/baselines.json`, `budgets-paired-cases.js` | | S01, S03 | | S01 | |
| the browser build's bridge and size budget (E08-M01) | every new member | S01, S05 | S02, S05, S10 | budget only | each draft names that budget |
| `docs/ADR-0002` | | decision 2 | | decision 1 | E08-M01 amends decision 1 too |

## Contract, and who should own each shared piece

| piece | wanted by | owner under this order |
| --- | --- | --- |
| which repository is open: `OpenedPage` path and number, `repositoryShown` | E02, E01 (which change a message is about), E05 (which repository a write ran in) | E02-M01-S01; E01-M03's message and E05-M02's result carry the number or path |
| the probe, one `rev-parse` | E02 (`--show-cdup --show-toplevel --git-dir`, in a new `locate`), E01 (`--git-common-dir`) | E02-M01-S01; E01-M03-S01 adds a fourth line and takes the watched places from `locate` |
| a push to the window | E01 (`repositoryChanged`, the second after `unkeptChoice`) | E01-M03-S01 |
| "the window is in use" | E01 (automatic refresh), its keys, E03 (Ctrl+F), E05 (the running dialog) | E01-M03-S02; keys and Find follow the same rule |
| a refresh after a write | E05 (asks for Refresh), E01 (a check after any change) | E05-M02-S02 holds checks while a write runs, so a write draws once |
| bring a row into view; a mark on a recycled row | E01-S04 (HEAD, stashes), E03-S02 (matches) | E01-M03-S04, in the general form E03-M02 needs |
| the table of keys: `keyBindings`, `chooseKeyBindings` | E01-S05, E03 (Ctrl+F) | E01-M03-S05, with a row kept for Find; E02-M03 if S05 leaves |
| a list that opens, filters and closes | E02-S03 (`list-popup.ts`) | E02-M01-S03; E05's dialogs use the platform's `select` instead |
| a dialog with a form: `dialog-form.ts`, `reference-input.ts` | E05-S02, later E06-M01 and the custom name | E05-M02-S02 |
| choices kept on disk | E02 (order, depth), E01 (keys, two graph options), E05 (dialog defaults) | each its own record, as `graph-options-store.ts`; E02-M03 takes all three over |
| notices under the bar | E01-S02 (a failed check), E05-S04 (a deleted branch's hash), E02-S04 (a search's result) | the first to add a second kind: E01-M03-S02, or E02-M01-S04 if its result line goes there |
| git runners | reads (`runGit`), E05-S01 (writes), E05-S09 (network, *Stop*), E02-M02 (log, credentials) | E05-M02-S01 for writes; E06-M01 for the network part |
| ports | `locate` and `RepositoryFinder` (E02), `readDigest` and `RepositoryWatcher` (E01), `RepositoryWriter` (E05) | as drafted; no two change the same member |
| channels | E02: `repositoryShown`, `knownRepositories`, `removeRepository`, `chooseRepositoryOptions`, `addRepositoriesIn`, `cancelAddRepositories`, `subRepository`, minus `startupRepository`. E01: `followRepository`, `repositoryChanged`, `keyBindings`, `chooseKeyBindings`. E05: `actionFacts`, `runAction`, `dialogDefaults`, `keepDialogDefaults`, and `stopAction` unless E06-M01 brings it | no name is claimed twice |

The drafts were written apart and then made to agree in this order: the probe carries both milestones' lines; E05-M02
reads its facts without touching the index, waits out a lock another program holds for an instant, shows its running
dialog for every write and covers a page reload; a scroll the application writes itself never loads at the foot. If the
order changes, those points are read again.

## What each must know about E08-M01

E08-M01 builds the renderer a second time, over a bridge that answers from a snapshot, with a size budget of its own.
It decides how a control the snapshot cannot answer is absent; the four add to that, they do not invent another way.

- **E02-M01:** the demo's choice between snapshots is a repository list under another name; decide before S03 is
  written whether S03 replaces it. Removing, ordering, searching folders and sub-repositories are absent there.
- **E01-M03:** the browser bridge follows nothing and never reports a change; Refresh and its key are absent;
  centring on HEAD and loading at the foot work; a snapshot has no stash.
- **E05-M02:** no write exists there; the menus are told so, and a double-click does nothing. The page types and
  the snapshot schema do not change.
- **E03-M02:** works over a snapshot with no change to the bridge. On that page it takes Ctrl+F from the browser,
  if the owner agrees (its question 2).

Each re-reads its plan on the `dev` tip E08-M01 leaves, and each slice that grows the renderer moves both budgets.

## Observing the reference extension: one reading and three sittings

Item numbers are those of each draft's *To be observed* section. Behaviour is written in words; nothing is captured.

1. **From the Marketplace page, no machine, before E02-M01 starts:** E02's opening item (the two settings), E01 item
   11 and the defaults asked in its items 7 and 8, E05 item 1.
2. **One repository, nothing changed in it** (over a thousand commits, two stashes, two tags, a remote, a merged
   branch, a commit whose body holds a word its subject lacks, uncommitted changes, a terminal beside it): E01 items
   1 to 10 and 12 to 14, E03 items 1 to 19 except the last step of 15. Before E01-M03; E03's items 1 to 9 before its
   S01.
3. **Several repositories** (E02's folder *many*): E02 items 1 to 15, and the last step of E03's item 15. Before
   E02-M01's second wave; items 9, 13 and 14 change the most.
4. **A throwaway clone with two bare remotes, written to:** E05 items 2 to 17. Items 2 to 9 before E05-M02, 10 to 13
   before E05-M04, 14 to 17 before E05-M05; one sitting serves all three.

Sittings 2 and 3 can be one. Where nothing is observed, every draft states the choice that then stands.

## Questions for the owner

Nineteen, copied from the drafts, and one that follows from reading them together: **is the order above approved?**
Recommended: yes, E02-M01 first.

Approving E01-M03 also approves an amendment of `ADR-0002` decision 2, for the watcher in the utility process.

### Before E02-M01 starts (7)

- **E02-M01 1.** Should giving a repository a custom name wait for the repository settings of E06-M01, which lists the
  same thing? Recommended: yes, so that it is built once, beside the other per-repository settings; built here
  instead, it adds a text field to S03 before E05-M02 brings the first dialog with a form.
- **E02-M01 2.** Should the application look for repositories inside a folder only when you ask it to, never by
  itself? Recommended: yes, because a standalone application has no open project folder to search, and searching by
  itself costs processor time and disk at moments you did not choose.
- **E02-M01 3.** Should clicking a known submodule in the changed files open that repository, when today the click
  shows which commit it moved from and to? Recommended: yes, as the plan says, keeping today's view in the right-click
  menu.
- **E02-M01 4.** When you remove a submodule from the list, should it stay out even after you open its parent again?
  Recommended: yes, until you open it yourself or search its folder, whatever the reference extension is seen to do.
- **E02-M01 5.** When you cancel the opening of the last repository at a start, should the next start show the empty
  window with the list instead of trying it again? Recommended: yes, so that a folder that hangs cannot spoil every
  start.
- **E02-M01 6.** May `ADR-0002` say that a pure rule over what the window already holds lives in `contracts/` and runs
  in the window, as four such rules already do? Recommended: yes, once, for all four milestones, so that each need not
  ask again.
- **E05-M02 1.** Should branch actions ship as three milestones (create, checkout, rename and delete; then merge,
  rebase and reset; then everything on remotes), rather than as two (all local actions, then remotes) or as one?
  Recommended: three, because the first is useful alone and can never touch an uncommitted change, while the second
  holds the hard reset, the rebase and *Abort*. *Needed now because the order above rests on it.*

### Before E01-M03 starts (3)

- **E01-M03 1.** May the shortcuts be changed from a group in the Graph Options panel until the settings window of
  E02-M03 exists? Recommended: yes, otherwise the shortcuts ship fixed.
- **E01-M03 2.** May Electron's ready-made menu bar (File, Edit, View, Window), which nobody chose, be replaced by one
  without entries whose keys collide with ours? Recommended: yes, keeping what copy, paste and closing need.
- **E01-M03 3.** If the shortcuts' defaults are still unknown when the rest is ready, may S05 leave this milestone so
  that it can be released? Recommended: yes, dropped here and taken by E02-M03 by name.

### Before E05-M02 starts (4)

- **E05-M02 2.** May four entries be built with the milestone that has what they need: a branch from a stash in
  E05-M03, a commit's merge and reset here, interactive rebase in E02-M02, and Create Pull Request in E06-M02?
  Recommended: yes, each absent from the menus until then.
- **E05-M02 3.** Should a checkout, merge or rebase be refused when it would replace a file git ignores, although git
  often replaces it silently? Recommended: yes, because such files are often local configuration with no other copy.
- **E05-M02 4.** Until the settings window exists, may each dialog have a box that keeps its choices for next time,
  never for the ones that can lose work? Recommended: yes. *The same kind of decision as E01-M03 1.*
- **E05-M02 5.** May the README's promise "writes to your repo: never" become "changes your repository only when you
  choose an action" with the first release that writes? Recommended: yes, because the present sentence would be false.

### Before E03-M02 starts (3)

- **E03-M02 1.** Is it acceptable that Find searches the first line of each commit message and not the rest?
  Recommended: yes, because the rest is not loaded (in this repository the bodies weigh 3.8 times the subjects, 184
  120 against 49 077 bytes), and if item 1 shows the reference searching it, that comes back as a slice of its own.
- **E03-M02 2.** May Find take Ctrl+F from the browser on the public demo page? Recommended: yes, because the
  browser's own find sees only the forty or so rows drawn and would say that a loaded commit is not there, and a
  visitor can still open it from the browser's menu.
- **E03-M02 3.** May the Branches dropdown's entries for the predefined branch patterns be built in E02-M03, together
  with the setting that holds them? Recommended: yes, because E05-M01, which they waited for, was delivered without
  them, and a pattern cannot be offered before a person can write one.

### Before the later parts of E05 (2)

- **E05-M02 6.** When a merge or rebase this application began stops on conflicts, is it enough to list the files and
  offer Abort, leaving the fixing, and anything begun elsewhere, to your editor or terminal? Recommended: yes, because
  the application cannot yet mark a file as resolved, nor know what an operation begun elsewhere holds.
- **E05-M02 7.** May pushing ship before the credential prompt of E02-M02, working only when git can sign in without
  asking? Recommended: yes, with a sentence saying what to do when it cannot.

No two answers contradict each other. Four questions move work to a later milestone (E02-M01 1, E01-M03 3, E05-M02 2,
E03-M02 3); together they load E02-M03, E06-M01, E06-M02, E02-M02 and E05-M03, which have no draft.
