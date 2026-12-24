# E02-M01 · Repository management — proposal

**Status:** a proposal, not approved, written against `ed7e4de`. No task may be written from it before the owner
approves the milestone (`AGENTS.md` §2).

"Measured" with no other source means measured for this proposal on 2026-12-24 (Linux, git 2.43.0, Node 22, throwaway
repositories). None of those times is a Windows time.

## Goal

A person who works in several repositories can:

- start the application with no folder and find the repository they looked at last already open;
- see every repository they have opened in a list on the bar, filter it, and switch with one press or with the keyboard;
- tell two repositories of the same name apart, and read the whole path of each;
- choose a folder and have the repositories inside it added, to a depth they choose;
- find a repository's submodules in the list after opening it, and open one from the changed files;
- remove a repository from the list. Its folder is never touched.

**Three things change in the window used today.** Opening a folder inside a repository, from Explorer too, shows the
repository by its root's name. A second start with no folder opens the same repository as the first. In a window under
860 pixels wide, the words *Branches:* and *Theme* beside their controls are hidden, to make room for the repository.

**Out, on purpose:** resolving symbolic links and mapped network drives, the two error pages and a configured git
(E02-M02); a settings window (E02-M03); per-repository settings (E06-M01); any watching of folders; bare repositories,
which the application cannot open today (below). The custom name is proposed for E06-M01 (question 1). The inventory is
`docs/PLAN.md` lines 136 to 143.

## What exists today

**Opening**
- A folder arrives by the command line (`startupRepositoryPath`, `src/app/startup.ts`) or by the folder dialog
  (`chooseFolder`, `src/app/handlers.ts`). The Explorer verb uses the command line (`resources/installer.nsh`).
- The command-line folder reaches the page in its own address (`STARTUP_PATH_PARAMETER`, `src/contracts/ipc.ts`;
  `createMainWindow`, `src/app/window.ts`). The channel `repository:startup` is asked by nothing in the application
  (issue #63).
- There is no single-instance lock: a search of `src/` for `requestSingleInstance` finds nothing. So each start is
  another instance on the same user-data folder.

- An open costs six git processes, seven with a stash, held by `gitProcessesPerOpen` in `perf/baselines.json` and by
  `test/e2e/budgets-git.spec.ts`. That count includes `git --version`.

**What is remembered**
- Five stores in the main process: `theme`, `details-options` and `graph-options`, one file each, and
  `branch-selections/` and `details-layouts/`, one file per repository. **No list of repositories and no last one is
  kept**: per-repository files are named by a SHA-256 of the path, and the path itself is not in them
  (`src/app/selections.ts`, `src/app/details-store.ts`).
- The key is **the path the repository was opened by, as spelled**. `repo` and `repo/src` are two keys for one
  repository, and so are two letter cases of one path on Windows (read from `fileOf` in both stores).
- `writeRecord` (`src/app/selections.ts`) writes a file beside the record and renames it over, retries a refused rename,
  never rejects, and says a failure once in a notice. Calls are synchronous because the first asynchronous file call
  cost the main process about 32 MiB (E03-M01-S12's measurement).

**Switching**
- One utility process serves every open. The state an open replaced is **kept, one deep, until the next open**, so that
  a cancel can put it back (`OpenRepository.replaced`, `src/app/repository-host.ts`). After a switch, the previous
  repository's rows therefore stay in memory although nothing can show them.
- With 50 000 commits the utility process held 39.3 to 43.0 MiB private, against 23.4 to 24.6 on an empty repository
  (E01-M01-S10's slice document).

**The renderer**
- The bar shows the path as plain text in `.bar__path` (`src/ui/shell.ts`). Fourteen files under `test/e2e/` name it,
  most of them to wait for its exact text, among them `support/budgets-page.ts`.
- Measured with the production build in Chromium over a bridge that never answers: `.bar__path` is **40 pixels wide in a
  720-pixel window**, 324 at 1024 and 580 at 1280. The Branches box is then at its 80-pixel floor (compare issue #61),
  so a dropdown there needs room made for it.
- The Branches control (`src/ui/branch-control.ts`) is a button with `aria-haspopup="listbox"`, a filter field, rows
  with the `option` role, arrows, Enter, Space, Escape and Tab. Its list exists only while it is open.
- Lint allows 300 lines a module without blanks and comments (`eslint.config.js`). Counted so, `src/ui/renderer.ts` has
  300, `src/ui/graph-table.ts` 299, `src/adapters/git-commands.ts` 296 and `src/app/handlers.ts` 291.

**What git and the reader answer** (measured)

| case | answer |
| --- | --- |
| the root of a working tree | `rev-parse --show-cdup --show-toplevel` answers an empty line, then the root |
| a folder inside it | `../` for each level, then the root; the reader opens the folder as a page |
| a repository whose `core.worktree` is another folder | that folder on both lines, or `../` and that folder when it is the parent; opened from there, git finds no repository |
| a submodule or a linked worktree | its own root; its `.git` is a file beginning `gitdir:` |
| a `.git` folder with nothing in it, or only `HEAD` | git skips it and answers the enclosing repository |
| a link inside one repository to a folder inside another | the other repository's root, with the link resolved |
| a bare repository, also inside a working tree | `rev-parse --show-toplevel` fails, *this operation must be run in a work tree*; the reader answers `git-failed` with it |
| a folder that is gone | `not-a-repository`, *cannot change to '…'*, under the headline "That folder is not a git repository." |
| `git config -f .gitmodules -z --get-regexp` for the `path` keys | the paths, NUL-ended; `../../evil` and `..\..\evil` come back as written; an `[include]` in the file is not followed; status 1 when there are none |

**Submodules in the changed files.** The raw diff entry says that it is one (mode `160000`), and `startRaw` in
`src/core/parse/changed-files.ts` drops the mode, so its row looks like a file's.

**A defect of today's product, which can be filed as an issue of its own.** git lists an untracked nested repository as
`nested/`, even one with no commit. Run on what the reader gives for it, `fileRowsOf` (`src/contracts/file-tree.ts`)
makes, in the tree view, a folder row *nested* holding a file row **with an empty name**; the list view shows `nested/`.
By reading, that row offers Open File, and its diff answers that `nested/` is not a file of the working tree
(`src/adapters/untracked-file.ts`). If nothing repairs it sooner, S05 does.

## Slices and waves

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | repositories remembered | 1 | The application opens on the repository viewed last; every repository opened is kept in a list that several instances share; opening a subfolder opens its repository; the repository left behind is released. |
| S02 | finding repositories | 2 | The readers that find the repositories under a folder and the submodules of a repository, bounded and tested, not yet reached by any control. |
| S03 | the repository dropdown | 2 | The list on the bar: switch, filter, path hints, order, remove. |
| S04 | adding from a folder and submodules | 3 | A person adds every repository under a folder they choose; an opened repository's submodules join the list. |
| S05 | a sub-repository in the changed files | 4 | A known submodule or nested repository in the changed files is shown as one and opens when clicked. |

S01 is alone in its wave because it changes `src/adapters/git-commands.ts` and the index of `src/core/parse/`, as S02
does, and the contract and the renderer, as S03 does. **S02 and S03 share no file:** S02 stays in `src/ports/`,
`src/adapters/` and `src/core/parse/`, where S03 has nothing. S04 joins them. S05 changes the renderer and the contract
as S04 does, so it follows; it needs S03's list and not S04, and the two may be exchanged.

### S01 · Repositories remembered

**Which repository a path means: git answers, with the process an open already runs.** An open's first command on a
repository is `rev-parse --git-dir`, asked only whether it succeeds. It becomes `rev-parse --show-cdup --show-toplevel
--git-dir`, and is run by a new question to the utility process, `locate`, before the kept selection is read; the page
read that follows is told not to ask again. The open keeps its six processes. E01-M03 adds a fourth line to this command
(`--git-common-dir`), so the parser takes the first three and accepts more.
- **The first line is empty: the folder given is the root, and the path stays exactly as it was given.** This is every
  open of a root, by any spelling or link, so today's kept state is found and nothing on screen changes.
- **It is only `../`, once or more, and the root on the second line has as its `.git` either a file or the git directory
  of the third line: that root is opened**, with links resolved and, on Windows, its slashes turned. Kept state is read
  under the root, and when there is none, once under the path given.
- **It is anything else: the path stays exactly as it was given.** A repository whose `core.worktree` names another
  folder can answer that folder's absolute path, or `../` when the folder is its parent, and git finds no repository
  from there. Such a repository opens today, and goes on opening.
- **git refuses: the open fails with git's words.** That now covers a bare repository too, which today passes this
  command and fails a later one; its headline becomes "That folder is not a git repository."
- **The utility process numbers the open when `locate` arrives, and `locate` answers the number.** The page read that
  follows carries it and takes no new one, so two opens keep the order they were asked in. The main process marks the
  open as posted before it asks `locate`, so a cancel is passed on from then, and asks for no page once the open was
  cancelled. `locate` runs inside `endable` (`src/app/repository-host.ts`), so the cancel ends its git, and a folder
  that never answers holds one git process and not the utility process.

*Rejected:* walking up the folders for a `.git` in our own code, which finds the wrong repository through a link and for
a bare one, and saves no process, because the probe runs anyway.

**What is kept, and how instances share it.** Three things under the user-data folder, all through `writeRecord`:
`known-repositories/<hash>`, one file per repository with its path and whether it was removed;
`repository-views/<hash>`, one file per repository with when it was last shown; and `last-repository`, one file with the
path shown last.
- One file per repository is what loses no write: two instances adding two repositories write two files, where in one
  shared list the slower would erase the other's. Views are apart so that showing a repository does not rewrite a record
  another instance has just marked removed: a view writes that record only when there is none or it says removed.
- For one repository, and for `last-repository`, the last write wins.
- An instance goes on showing a repository that another one removed. If that is the last one viewed, the next start
  finds the mark and opens the empty window with the list.
- A reader ignores names that are not 64 hexadecimal digits, because an interrupted `writeRecord` can leave its
  temporary file. The folders are read when the list is needed, never on a timer or a watch.

**Letter case and links.** On Windows the hash is of the path in one letter case, so two spellings are one entry. The
folder opened is always the one asked for, and the entry's own spelling is used only to find its kept state. Links and
mapped drives are not resolved: a repository reached by two such paths is two entries until E02-M02.

**When it counts as viewed.** The open's reply carries its number, and the renderer returns it with a new bridge method,
`repositoryShown`, once the page is drawn. The main process records the view under the path it holds itself, never one
the page sends. The utility process drops the state the open replaced **only if the number is still that of the open
repository**, and from then on a cancel leaves it in place; a late message about A cannot drop what a cancel of B needs.
A cancelled or failed open is never recorded. These rules move to a small module of `src/core/`, under unit tests and
the mutation gate. *Rejected:* recording at the open's reply, which a cancel may still drop; and a new utility process
for each switch, which gives up what a cancel puts back and finds git again (before git started, E07-M01-S06's first
open took 1 193 ms and five later ones 236 to 618).

**On start.** A folder on the command line wins. With none, the main process reads `last-repository` and the record it
names, two small synchronous reads, and puts the path in the page's address as it does a command-line folder's, so the
open has the same notice, Cancel and failure page. It does not look whether the folder exists: git says so. **A
repository that is gone** shows git's message on that page; the list and Open Repository stay usable, and the entry
stays, because the folder may be on a drive that is not plugged in. **A start whose open was cancelled** clears
`last-repository`, if it still names that folder, so one that hangs is not tried at every start (question 5). On macOS,
`activate` reads the last viewed again instead of reopening the folder of the start.

**Files.**
- New: `src/contracts/known-repositories.ts` and test (the record's check, the folded key, what a start opens),
  `src/core/page/open-state.ts` and test, `src/core/parse/repository-place.ts` and test,
  `src/app/known-repositories.ts`, `src/app/open-handlers.ts`, `src/ui/session.ts`,
  `test/e2e/repositories-remembered.spec.ts`. The last two under `src/` take the opens out of `handlers.ts` and the
  session, `receive` and `open` out of `renderer.ts`, which have no room.
- Changed: `src/contracts/index.ts`, `ipc.ts`, `bridge.ts`; `src/preload/bridge.ts`; the browser build's bridge file,
  which E08-M01 adds (in `web/`, by ADR-0002 at `60af76a`), because every member added to `GitGraphicalBridge` needs its answer
  there, and `startupRepository` leaves it too; `src/ports/repository-reader.ts`; `src/adapters/git-commands.ts`,
  `git-page.ts`, `git-repository-reader.ts`, `git-floor.spec.ts` (its table has no `--show-cdup`) and
  `git-colour.spec.ts` if its list of commands moves; `src/core/page/index.ts`, `src/core/parse/index.ts`;
  `src/app/handlers.ts`, `main.ts`, `startup.ts` (its comment names the contract removed), `repository-host.ts`,
  `repository-protocol.ts`, `listed-page.ts`; `src/ui/renderer.ts`; `test/contract/shapes.snapshot.txt`;
  `size-budget.json`, `module-manifest.json` and, if a listed line moves, `mutation-survivors.json` under
  `scripts/gates/`; `README.md` (line 123, on starting without a path).

**Specs it turns red.**
- `test/e2e/branches-dropdown.spec.ts:378` starts with no folder on a profile that has opened a repository, and requires
  the control disabled. That start moves to a fresh profile.
- `test/e2e/open-repository.spec.ts` asks `repository:startup` because it needs no utility process. S01 removes that
  channel (issue #63), and `themeChoice` takes its place.
- By reading, no other spec starts with no folder on a profile that has opened one.

**Proof, each with the probe that must turn it red:**
- A restart with no folder opens the last repository on its kept branches. *Probe:* do not write `last-repository`.
- A folder on the command line wins over it. *Probe:* swap the two.
- Two instances on one profile open two repositories at once, and both are kept. *Probe:* one shared file.
- A failed open, and one cancelled after the start, change neither the list nor what was viewed last; a start that was
  cancelled is not repeated. *Probes:* record at the reply; do not clear.
- Every row of the table of git's answers opens the repository the path belongs to, or fails with git's words. *Probes:*
  answer the parent of the path given; take any second line as the root; drop the check of the root's `.git`. The parser
  has a case with a fourth line. *Probe:* require exactly three.
- A root given by another spelling or through a link keeps its path. *Probe:* always take the second line.
- A `git` on the path that never answers `rev-parse` for one folder: Cancel, then another repository opens, and the
  first git process is gone. *Probes:* run `locate` outside `endable`; mark the open as posted only when its page is
  asked for. Each leaves that process running.
- An open still starts six git processes (`budgets-git.spec.ts`, unchanged). *Probe:* let the page read ask again.
- In the unit tests, nothing replaced is held after *shown*, a late *shown* drops nothing, and a cancel after it changes
  nothing. *Probes:* keep it; ignore the number; put back `null`.

If E01-M03 is delivered first, a case that changes the repository from outside and then presses something itself first
stops the following through the bridge member the page uses when hidden, as E01-M03-S02 does for the older specs; a case
that wants the automatic refresh says so.

**Risks.** It moves code out of two full modules while changing what it does; the move is a commit of its own. What git
answers for a folder inside a repository on a mapped drive is not known here; S01 looks at it on Windows and records it.

### S02 · Finding repositories

**Outcome.** Two reads behind a new port, unreached until S04. Measured with a stand-in for its parser and argument
list: code nothing calls adds no byte to `repository.cjs`, so S02 needs neither size list. It may leave no surviving
mutant, because the list of those may be changed by S03 in the same wave.

**Under a folder.** A walk of folders, breadth first, from the folder chosen (depth 0) to the depth asked. A folder
whose `.git` is a file beginning `gitdir:`, or a folder holding `HEAD`, `objects` and `refs`, is found, and the walk
goes on below it, so that nested repositories and submodules are found within the depth. Three things are not entered:
`.git`, symbolic links and junctions (they can loop), and folders that cannot be read, which are counted. git still
decides when the repository is opened. The walk **starts no git process**: a found repository's own configuration cannot
run anything, and the cost is folder listings alone.

**Bounds.** The depth; at most 20 000 folders listed; at most 200 repositories found. A walk that stops at a bound says
so. The work is done with asynchronous file calls, so the utility process goes on answering and a cancel is seen. S02
re-argues both numbers from a measurement on the Windows runner. Measured with synchronous calls on a checkout of this
project with its dependencies installed: 507 folders at depth 2 in 6 to 24 ms, 2 347 at depth 5 in 24 to 45 ms, 2 763 at
depth 9 in 28 to 50 ms. *Rejected:* scanning at every start or watching folders, against ADR-0002's idle rule; and
asking git about each candidate, one process each.

**Submodules.** `git config -f <root>/.gitmodules -z --get-regexp '^submodule\..*\.path$'`, only when the file exists.
The file belongs to the repository and is not trusted: a path is taken only when it is relative, has no `..` between
separators of either kind, its folder has a `.git`, and that folder, **with links resolved, lies below the root with
links resolved**, as `liesBelow` in `src/adapters/untracked-file.ts` requires of a file. Without the last rule,
`x/other` with `x` a link out of the repository passes the others (measured). A submodule never initialised is skipped.
`git-floor.spec.ts` must hold its options to git 2.25; they were not checked here. One level is read: a submodule's own
submodules are found when it is opened.

**Files.** New: `src/ports/repository-finder.ts`, `src/adapters/repository-scan.ts` and spec,
`src/adapters/git-submodules.ts` and spec, `src/core/parse/submodule-paths.ts` and test. Changed: `src/ports/index.ts`,
`src/core/parse/index.ts`, `src/adapters/git-commands.ts`, `src/adapters/git-colour.spec.ts` (its closed list goes red
until the new one is in it), `src/adapters/git-floor.spec.ts` and `src/adapters/untracked-file.ts` (`liesBelow`
exported).

**Proof.** Over a built tree: a nested repository, an initialised and an uninitialised submodule, a linked worktree, an
empty `.git` and one holding only `HEAD`, a link back to its own parent, a submodule path through a link out of the root
and one written `..\..\evil`, and depths at, under and over the target. *Probes:* follow links (the walk hits its
bound); count depth from 1; split on `/` alone; drop the resolved check; stop below a found repository.
`submodule-paths.ts` is under the mutation gate.

**Risks.** `git-commands.ts` has four lines left under the lint limit. The slice may have to split it first, keeping the
colour suite's closed list whole.

### S03 · The repository dropdown

**What a person sees.** Where the bar shows the path today there is a box with the repository's name, then its path in
the grey it has now. Pressed, it opens a list like the Branches list: a filter field, then one row per repository, the
open one marked. A row shows the name, and when two names collide the shortest part of the path that tells them apart;
its tooltip is the whole path. A press switches, through the same open, notice and Cancel as Open Repository. At the
foot is the order. Right-click on a row, the Menu key, or Delete while a row has the focus, removes it from the list,
with no confirmation, because nothing on the disk changes and opening the folder adds it back. The repository that is
open cannot be removed.

**Rules in `src/contracts/repository-menu.ts`**, run in the window as the muted rows, the row moves, the graph tooltip
and the branch filter already are (question 6)**:** the name (today `folderName` in `src/ui/opening.ts`, which moves
there), the hint for colliding names, the order, the filter (over name and path) and which rows may be removed. Orders
proposed until the reference's are observed: by name (the default), by path, and viewed last first, which is also the
"list of recent repositories" of the inventory. The order is kept in one application-wide file, as the graph options
are, and its control is in the list, following the owner's ruling of 2026-11-02 that a setting is built with a control
in the view until E02-M03.

**The popup is shared, not copied.** What `branch-control.ts` does as a widget (open, close, filter, arrows, Escape,
Tab, press outside) moves to `src/ui/list-popup.ts`, used by both. *Reason:* the renderer has 111 bytes of budget left.
*Rejected:* a native `select`, which has no filter.

**Accessibility.** The box is a button named "Repository" and its content; the list is a single-select `listbox`; each
row's name for a screen reader includes the hint; the focus returns to the box on Escape, and to the next row after a
removal. `keepsEscape` in `src/ui/shell.ts` takes the new control too.

**Room on the bar.** Under about 860 pixels the words *Branches:* and *Theme* are hidden from view and kept for screen
readers. Measured so, the path gets 149 pixels at 720 instead of 40, and the Branches box its full 100. `.bar__path`
stays as the element holding the exact path, now inside the box, so the specs and the budgets that read it keep working.
*Rejected:* a wider minimum window.

**Files.** New: `src/contracts/repository-menu.ts` and test, `src/ui/list-popup.ts`, `src/ui/repository-control.ts`,
`src/app/repository-list-handler.ts`, `test/e2e/repository-dropdown.spec.ts`. Changed: `src/ui/branch-control.ts`,
`shell.ts`, `renderer.ts`, `session.ts`, `opening.ts`, `status-text.ts` and its test, `renderer.css`,
`src/app/known-repositories.ts`, `handlers.ts`, `main.ts`, the five bridge files (`index.ts`, `ipc.ts` and `bridge.ts`
of `src/contracts/`, `src/preload/bridge.ts` and the browser build's, where every new member needs its answer), the
snapshot, `size-budget.json`, `module-manifest.json`, `mutation-survivors.json` if a line moves, `README.md` (a card
under *Features*), and `test/e2e/window.spec.ts`, whose case of the minimum width requires `.bar__theme-label` to be
reachable and must name the new box instead. Two more are in the boundary in case they go red:
`graph-options.spec.ts:314` presses `.bar__path` to close a panel, which now opens the list too, and
`branches-dropdown.spec.ts:126` hides it to measure the room left, while the box around it stays.

**Proof.** Switching with the pointer and with keys alone; the switch cancelled; two repositories named alike; the
filter; the order kept over a restart; a repository added by a second instance appears when the list is next opened; a
removal in one instance holds in the other; Delete in the filter field removes nothing; the cases of
`branches-dropdown.spec.ts` green with no change to what they require, which proves the extraction; no element of the
list in the document while it is closed; the bar whole at the minimum width. *Probes:* drop the hint; drop Delete's
check of the focus; read the list once at start; leave rows in place on close; remove the media rule. It is looked at in
both themes at 720, 1024 and 1280 pixels.

**Risks.** The extraction is a commit of its own. The list is read synchronously in the main process each time it opens,
two files a repository. E03-M01-S12 read a median of 0.07 to 0.10 ms a file on Windows and at most 0.77, so 200
repositories would take 28 to 40 ms, and 308 at worst. S03 measures it on the runner, and if 200 take over 50 ms the
utility process reads them.

### S04 · Adding from a folder, and submodules

**What a person sees.** At the foot of the list, *Add Repositories in a Folder…*, with the depth beside it. The folder
dialog opens, the notice of an open says that the folder is being searched and offers Cancel, and then a line says how
many were found, how many were new, and whether a bound stopped the search. The graph stays as it was. Opening a
repository adds its submodules to the list by itself, once its page is drawn.

**Choices.** The search runs only when asked (question 2), and the main process writes what it found through S01's
store. *Automatic* additions, the submodules, never bring back an entry marked removed; a search or an open asked for by
a person does. That is why a removal leaves a mark rather than deleting the file. Submodules are read after
`repositoryShown`, and only when `.gitmodules` exists, so an open costs no more before its page, and one git process
more after it in a repository that has them. The depth is kept with the order. Its default follows the observation;
without one, 3 is proposed.

**Files.** New: `src/app/repository-search-handler.ts`, `src/ui/repository-search.ts`,
`test/e2e/repository-search.spec.ts`. Changed: `src/app/repository-host.ts`, `repository-protocol.ts`,
`open-handlers.ts`, `handlers.ts`, `known-repositories.ts`, `src/contracts/known-repositories.ts` and test,
`src/ui/repository-control.ts`, `opening.ts` (its label is the constant *Opening repository*), `shell.ts`,
`renderer.ts`, `renderer.css`, the five bridge files of S03, the snapshot, `size-budget.json`, `module-manifest.json`,
`README.md` (S03's card).

**Proof.** A tree searched at two depths; a cancelled search adds nothing; a repository removed and then found again by
a search returns, and a removed submodule does not return by itself; the git processes of an open are still six for a
repository without `.gitmodules`; a hostile `.gitmodules` adds nothing outside the root, by `..` or through a link.
*Probes:* ignore the mark; read submodules before the page; write before the search ends.

**Risks.** A search of a whole drive meets its bound and says so. How a slow network folder behaves is not measured.

### S05 · A sub-repository in the changed files

**What a person sees.** A submodule in the changed files, or an untracked nested repository, has a repository icon
instead of a file's. When the application knows it, a click opens it, as a switch. Its menu keeps *View Diff* for a
submodule, which shows the two commit names as today, and gains *Open Repository*. One it does not know keeps today's
click.

**Choices.** `ChangedFile` gains an optional mark that the entry is a repository, set from the `160000` mode the parser
drops today, or from the trailing `/` of an untracked one, which the parser then takes off; that also repairs the row
with no name. *Rejected:* comparing paths with the list alone. A commit older than the submodule can hold a plain file
at that path, and its click would open a repository instead of its diff. A deleted submodule keeps today's behaviour.
**Whether it is known is asked at the click**, by a new channel, `subRepository`: the page sends the row's path, and the
main process joins it to the open repository's root, reads the list and answers the path to open, or that it is not
known, and then the diff opens as today. The renderer keeps no list, so it cannot hold a stale one. *Open Repository* in
the menu is offered for any of them, and adds it.

**Files.** New: `test/e2e/sub-repository.spec.ts`. Changed: `src/contracts/commit-details.ts`, `file-tree.ts` and test,
the five bridge files of S03, the snapshot, `src/app/repository-list-handler.ts`, `known-repositories.ts`,
`src/core/parse/changed-files.ts` and test, `src/core/parse/uncommitted-files.ts` and test,
`src/adapters/git-details.spec.ts`, `src/ui/file-pane.ts`, `file-row.ts`, `file-menu.ts`, `file-context.ts`,
`diff-open.ts`, `session.ts`, `renderer.ts`, `renderer.css`, `size-budget.json`, `README.md` (S03's card), and
`mutation-survivors.json` if a line moves. A stash's untracked files go through other readers
(`src/core/parse/stash-list.ts` and the details read); the task's author must trace whether a stash can hold such an
entry before the boundary is closed.

**Proof.** The four cases (known, unknown, deleted, nested untracked) with a click and with the menu; a file at a path
that later became a submodule still opens its diff; a submodule known only since the page was drawn opens although the
dropdown was never opened. *Probes:* drop the mode; compare by path alone; keep the `/`; read the list when the page
opens.

## Contract changes

| where | change | slice |
| --- | --- | --- |
| `CHANNELS`, `GitGraphicalBridge` | `repositoryShown` added; `startupRepository` removed with `StartupRepository` and its response | S01 |
| `OpenedPage` | `path`, what the repository was opened at, and the open's number | S01 |
| port `RepositoryReader` | `locate`, and a page request that says it was located | S01 |
| new `known-repositories.ts` | the record, its check and the folded key | S01 |
| new port `RepositoryFinder` | the search and the submodules (`src/ports/`) | S02 |
| `CHANNELS`, bridge | `knownRepositories`, `removeRepository`, `chooseRepositoryOptions` (the order) | S03 |
| `CHANNELS`, bridge | `addRepositoriesIn`, `cancelAddRepositories`; the options gain the depth | S04 |
| `ChangedFile` | an optional mark that the entry is a repository | S05 |
| `CHANNELS`, bridge | `subRepository` | S05 |

`RepositoryQuestion` in `src/app/repository-protocol.ts`, which is not part of the contract, gains `locate` and `shown`
(S01), and the search, its cancel and the submodules (S04). `OpenRepositoryRequest` does not change.

## Budgets

| ADR-0002 decision 6 | effect |
| --- | --- |
| Cold start, empty repository, ≤ 1500 ms | One message to the utility process and back before the page read, and no more git. `budgets-start.spec.ts` covers it, paired with Base, because it names a folder. A start on the last repository adds two small synchronous reads (at most 0.77 ms each by E03-M01-S12's readings) and is otherwise the same open, so no new budget case is proposed. A start with no folder now costs an open, which is the outcome asked for. |
| Load 10 000 commits, parse, layout, bytes per commit, frames, row elements | No change expected: none of that code is touched. The gates hold it. |
| Memory, 50 000 commits, ≤ 400 MB private | A few hundred short paths. The state left behind goes at each switch instead of at the next one, about 15 to 19 MiB for 50 000 commits by E01-M01-S10's readings if the collector returns it. The unit tests hold that it is let go; S01 reads the process before and after one switch, for its slice document and not as a gate. |
| Idle growth and idle CPU, no timer wakeups | No watcher, timer or polling. The list is read when it is opened. |

**git processes:** an open stays at 6; one more after the page, only with a `.gitmodules` file.

**Size.** Measured with the production build at `ed7e4de` against `scripts/gates/size-budget.json`: `renderer.js` 91 317
of 91 428, `renderer.css` 27 812 of 27 911, `main.cjs` 21 728 of 21 783, `repository.cjs` 59 705 of 59 744,
`preload.cjs` 2 050 of 2 221, and the total 222 560 of 223 336, so the first slice that ships passes the total too.
Every slice but S02 raises file budgets and the total, each with its reason and measurement. A slice that grows
`renderer.js` or `renderer.css` grows the browser build too, and moves that build's own budget (E08-M01) in the same
commit, with the same reason. An estimate, from the context menus (+5 027 bytes of `renderer.js` in that file) and the
columns (+3 634): 6 to 9 KB of `renderer.js` over the milestone, 2 to 3 KB of `main.cjs`, 2 to 3 KB of `repository.cjs`.

## To be observed in the reference extension

Set-up: a folder *many* holding `one/app` and `two/app` (two repositories with the same folder name),
`deep/a/b/c/d/repo` (a repository five folders down), and `parent` (a repository with one initialised submodule, one
submodule never initialised, and an untracked nested repository). Open *many* as the editor's folder. Write in your own
words; commit no screenshots.

First, from the Marketplace page alone (its settings list, which §1 allows): the values and defaults it gives for
`repositoryDropdownOrder` and `maxDepthOfRepoSearch`.

**For S01**
1. Look at `two/app`, close the view, open it again. Then restart the editor. Which repository is shown each time?
2. Rename the folder of the repository shown last and reopen the view. What is shown, and is it still in the list?

**For S03**
3. With one repository known, and then with several, is the dropdown there, and where on the bar?
4. Open it. What does a row show for the two `app` repositories, and what for a name that is unique? What does the
   closed box show?
5. Does a row have a tooltip, a mark when it is the open one, or controls of its own?
6. Type in the filter. Does it match the name only, or the path too? What is shown when nothing matches?
7. Try each value of the order setting. What is the order, and does it change after you switch repository?
8. Switch to another repository and back. Are the branch selection, scroll position and open commit kept?

**For S04**
9. With the depth at its default, which of the repositories in *many* are listed? From which folder is depth counted?
10. Set the depth higher. Does the list change at once, or only after something else? Is there a sign it is searching?
11. Create a new repository inside *many* while the editor runs. Does it appear by itself?
12. Which submodules of `parent` are listed, and when: at once, or after `parent` is shown? Is the nested one listed?
13. Run the add and the remove command. What does each ask? After a removal, restart: does the repository return? Does a
    removed submodule return?

**For S05**
14. Change the submodule's commit and the nested repository, and open the uncommitted changes. How is each drawn in the
    tree and in the list? Hover it, click it, and open its menu. What happens at each?
15. Do the same for a commit that changed the submodule, and for a submodule that is not in the dropdown.

**If never observed:** the application behaves as the slices above say, and the slice documents say that each point is
this project's decision. Items 9, 13 and 14 change the most; none holds back S01 or S02.

## Questions for the owner

1. Should giving a repository a custom name wait for the repository settings of E06-M01, which lists the same thing?
   Recommended: yes, so that it is built once, beside the other per-repository settings; built here instead, it adds a
   text field to S03 before E05-M02 brings the first dialog with a form.
2. Should the application look for repositories inside a folder only when you ask it to, never by itself? Recommended:
   yes, because a standalone application has no open project folder to search, and searching by itself costs processor
   time and disk at moments you did not choose.
3. Should clicking a known submodule in the changed files open that repository, when today the click shows which commit
   it moved from and to? Recommended: yes, as the plan says, keeping today's view in the right-click menu.
4. When you remove a submodule from the list, should it stay out even after you open its parent again? Recommended: yes,
   until you open it yourself or search its folder, whatever the reference extension is seen to do.
5. When you cancel the opening of the last repository at a start, should the next start show the empty window with the
   list instead of trying it again? Recommended: yes, so that a folder that hangs cannot spoil every start.
6. May `ADR-0002` say that a pure rule over what the window already holds lives in `contracts/` and runs in the window,
   as four such rules already do? Recommended: yes, once, for all four milestones, so that each need not ask again.

## Risks and what would change this plan

- **E08-M01 runs next and gives the renderer a second bridge.** A visitor chooses between snapshots there, which is a
  repository dropdown under another name. If it builds a chooser of its own, S03 should replace it or be fed by it; the
  two should be decided together before S03's task is written. In the browser build removing, the order, adding and
  sub-repositories must be absent. This plan must be re-read on the `dev` tip that follows it, because `renderer.ts` and
  `shell.ts` may have moved.
- **Splitting `renderer.ts` and `handlers.ts`** (S01) collides with any milestone planned against them, a reason to run
  this one first.
- **E01-M03 (live view)** ties its watches to the state object of the open repository, so they move when an open is
  applied and move back when it is cancelled. `repositoryShown` only releases the state left behind and must not be what
  moves them; S01's open number is what E01-M03's message to the window carries.
- **E05-M02** shows a modal running dialog for the length of every write, so the list cannot be reached then; S01's
  `activate` path must wait for a running write once that milestone exists.
- **E02-M02 may change path identity.** Resolving links and mapped drives would merge entries this milestone keeps
  apart, and has to carry their kept state over.
- **The list stores paths in plain text** in the user-data folder, where today there are only hashes.
- **No time was measured on Windows.** If the walk is slow there, the bounds of S02 fall.
- **In a folder Windows marks case-sensitive**, two paths that differ only in letter case share one entry and kept
  state.
