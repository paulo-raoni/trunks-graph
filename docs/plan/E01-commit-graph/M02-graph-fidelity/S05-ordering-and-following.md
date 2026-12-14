# E01-M02-S05 · Ordering and following

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s05-ordering-and-following`

Every page was read in git's commit-date order, every parent of every commit was walked and drawn, no reflog was read
and `.mailmap` was never applied. This slice gives each of those a choice, kept for the repository it was made in: a
list *Commit Order* (*Commit Date*, *Author Date*, *Topological*) and three checkboxes, *Only Follow First Parent*,
*Include Commits Mentioned by Reflogs* and *Use Mailmap*, all after *Show Remote HEADs* in the Graph Options panel. Each
changes the page at once. **Under the defaults every argument list, every page and every drawing is what it was at Base.**

The column header's menu is not here: slice S09 builds it and adds the order to it.

## Reference behaviour, and what is this project's own

Observed by an observer context in Git Graph 1.30.0 under VS Code 1.104.1 on 2026-12-06, on three prepared repositories
(the task file's *Reference behaviour*, in this project's own words).

**Observed:**

- The default order is newest first with children before their parents. With the author-date order one pair of rows was
  swapped against it; with the topological order a merged branch's commits were kept together under the merge.
- `onlyFollowFirstParent` had **no visible effect** in the fixture: the merged branch still had a ref, so its commits
  were still shown and **the merge still drew its line to the branch's commit**. Its effect on a merged branch with no
  ref was not observable.
- A commit reachable only from a reflog was not shown in any of the three repositories; none turned the option on, so
  **its effect was not observed**.
- A commit by an alias was shown under the raw name by default and under the mapped name with `useMailmap`. So `.mailmap`
  is off by default.
- The reference keeps these as `repository.commits.order`, `repository.onlyFollowFirstParent` and
  `repository.useMailmap`, applied from a repository's own workspace settings.

**The owner's ruling, 2026-12-08** (recorded in `MILESTONE.md`, commit `1b99b3d`): the first-parent view draws as the
reference's does. A merge still draws its line to a later parent **when that parent is listed in the view**, and the
commits the view will list are read in full before the first page when the option is on, a cost to opening the owner
accepted.

**The orchestrator's choices, for the owner to overrule** (labelled so in the task, not observed):

- All four are kept **per repository**, as fields of the repository's kept selection beside S04's: each changes what git
  reads, and the selection is the one record that reaches every read, is checked by the main process and is kept per
  repository. The reference also has a global default for each; there is no settings window until E02-M03, so **global
  defaults are not built**.
- **Reflog commits are read on every branch only** (`docs/PLAN.md`, E01). Under a selection naming branches the option
  reads nothing more; its checkbox stays usable and has no effect there.
- **`--reflog` is git's whole meaning of it**, nothing filters it: it reads **HEAD's reflog too**, so the commits of a
  branch once checked out and since deleted come back with the box checked; it reads the commits of `refs/stash`'s
  reflog, so with Show Stashes unchecked a stash's own commit and its index commit appear as ordinary rows (measured by
  the task's author, git 2.56.0, one scratch repository); and remote-tracking branches have reflogs, so their commits come
  in while Show Remote Branches is unchecked (**an inference from git's documentation of `core.logAllRefUpdates`, not
  measured**). Nothing is built to filter them.
- **`.mailmap` applies to the page's rows, the stash rows and a commit's details**: a row and its details naming two
  different people would be a defect a person meets. The reference's details were not observed with it on.
- **Stash rows follow the order**, on the one shape measured (below).
- **The controls, their words and their place** (after Show Remote HEADs, so every control S01 and S04 placed keeps its
  place and its Tab order).

## What was built, with the exact signatures

### The selection (`src/contracts/`)

- `ipc.ts`: `type CommitOrder = 'date' | 'author-date' | 'topo'`, and four optional fields of `BranchSelection`:
  `commitOrder?: CommitOrder`, `onlyFollowFirstParent?: boolean`, `includeCommitsMentionedByReflogs?: boolean`,
  `useMailmap?: boolean`. **An absent field reads as its default** (`'date'`, `false`, `false`, `false`), so every record
  kept before this slice and every literal in the suites keeps its meaning.
- `commit-walk.ts`: `interface CommitWalk { commitOrder; onlyFollowFirstParent; includeCommitsMentionedByReflogs;
  useMailmap }`, `DEFAULT_COMMIT_WALK: CommitWalk`, `COMMIT_ORDERS: readonly CommitOrder[]` (`date`, `author-date`,
  `topo`, the order the list shows them), `commitWalk(selection: BranchSelection | undefined): CommitWalk`,
  `walkFields(walk: CommitWalk): Partial<BranchSelection>` (only the fields that differ from their default, so the record
  kept for a default selection is Base's) and `orderOption(order: CommitOrder): string` (`--date-order`,
  `--author-date-order`, `--topo-order`).
- `branch-menu.ts`: `selectionOf(menu: BranchMenu, shown: ShownReferences, walk: CommitWalk = DEFAULT_COMMIT_WALK):
  BranchSelection`; `sameSelection` also compares `commitWalk(a)` with `commitWalk(b)`, so changing any of the four asks
  for a page.
- `kept-selection.ts`: `keptSelection` keeps each of the three booleans that is a boolean, **refuses the record** when
  one is present and not a boolean, keeps a `commitOrder` that is one of `COMMIT_ORDERS` and refuses any other present
  value. An absent field stays absent.
- `people.ts`: the `PersonTable` invariant now says identity is what git reported, with `.mailmap` applied when the
  repository's selection says so (a comment; no shape moves).

### The read (`src/adapters/`, `src/ports/`, `src/app/`)

- `commitLogArgs` passes `orderOption(commitWalk(selection).commitOrder)` where `--date-order` was, then `--first-parent`
  when `onlyFollowFirstParent`, and the format `mailmapped(COMMIT_LOG_FORMAT)` when `useMailmap`. `revisionArgs` adds
  `--reflog` after `--remotes`'s place on every branch when `includeCommitsMentionedByReflogs`.
- `listedArgs(repositoryPath, selection, stashBases, viaStdin)` answers `rev-list --first-parent` with exactly
  `revisionArgs`' revisions, `--` and the same standard input. `readCommits` runs it only under the option and before the
  log (`readParentMarks`), so a page has six git invocations under the option and five otherwise.
- `stashArgs(repositoryPath, useMailmap = false)` and `commitDetailsArgs(repositoryPath, hash, useMailmap = false)`;
  `DetailsQuery.useMailmap?: boolean`, handed down by `readGitDetails` through `readCommit` and `readOneCommit` (the stash's
  untracked-files commit too), and set by `repository-host.ts`'s `details` from the selection in force.
- `RepositoryPage.listedParents?: Uint8Array`: one byte per parent entry of `commits` (1 drawn, 0 not), **absent under the
  defaults**.
- `OpenRepository.laidOutListed: Uint8Array | undefined`, set by the host's `assemble` beside `laidOutFrom` and passed by
  `loadMore`; `startOver` and `laidOutNothing` are unchanged in what they do.

### The parse ring (`src/core/parse/`)

- `commit-log.ts`: `mailmapped(format: string): string` replaces `%an`, `%ae`, `%cn` and `%ce` by `%aN`, `%aE`, `%cN`
  and `%cE`.
- `stash-list.ts`: `type StashPlacement = 'commit-time' | 'author-time' | 'parent'`,
  `stashPlacement(everyBranch: boolean, order: CommitOrder): StashPlacement` and
  `interleaveStashes(list: StashList, placement: StashPlacement, onRow: CommitSink): CommitSink`. `'commit-time'` is
  Base's `true`, `'parent'` Base's `false`, and `'author-time'` compares and sorts by `authorTime`.
- `listed-parents.ts`: `createListedParser(): ListedParser`, `pushListed(parser, chunk)`,
  `finishListed(parser): ReadonlySet<string>`, `createParentMarks(listed): ParentMarks`, `markParents(marks, commit)` and
  `listedBytes(marks): Uint8Array`. **The set is held as strings**, one forty-digit lower-case name per commit: a parent
  entry is looked up once per merge and the set is built once per reading, and the store's hash index belongs to the page
  being built. Its memory is below.

### The layout and the page (`src/core/layout/`, `src/core/page/`)

- `layoutPage(state: LayoutState, columns: CommitColumns, rowsAlreadyLaidOut: number, listed?: Uint8Array): LayoutRows`.
  `openDepartures` skips a parent entry whose byte in `listed` is 0, as it skips one at or above its row. Absent
  `listed`, the layout is Base's. `LayoutState` and `createLayoutState` do not change: the bits ride with each reading.
  **`counters.parentEdges` counts every parent entry, the skipped ones too**, as it always counted the entries above the
  row. The merge flag still reads the parent count, so a merge whose later parent is not drawn keeps `RowFlag.Merge`, and
  the details, the keyboard's moves and S06's muting are unchanged.
- `continuesReading(block, laidOutFrom, read, laidOutListed?: Uint8Array): boolean` also answers false when the bytes for
  the entries already laid out differ, or are present on one side only. **A Load More whose bytes disagree with the rows
  laid out starts over**: a merged branch whose tip lay below the loaded rows and was deleted before the Load More would
  otherwise leave a lane open to the end of the history.
- `layoutReading` passes `read.listedParents` to `layoutPage`.

## How first parent only is drawn, and what it cannot do

`git log --first-parent` prints **both** parents of a merge while it never lists the second parent's history (measured by
the task's author, git 2.56.0, `--format=%P` with and without `--parents`). So the page is read in two steps under the
option: `git rev-list --first-parent` with the log's revisions gives the set of commits the log will list (the task's
author measured that sorted lists compared by digest were identical on `chaos`, `large` and `remotes`: 2159, 10000 and 5008
commits), and each parent entry the log's commits carry is marked 1 (a first parent always; a later parent when it is in
the set) or 0. The layout starts a line for a later parent only when its byte is 1. A listed later parent not yet loaded
keeps its lane open until a later page brings it, as every parent does; an unlisted one is never given a lane. **Nothing
is drawn and clipped afterwards**, since rows are never rewritten (`docs/ADR-0002-architecture-and-performance.md`
decision 4), and since the set is known before the first row is laid out **the drawing does not depend on where a page
ends**.

**What it cannot do.** The set and the log are two git processes. A reference moved between them can still make them
disagree (**an inference, not measured**); the interval is narrow and the next Refresh repairs it.

## Stash rows under each order

Measured by the task's author (git 2.56.0, one scratch repository: a stash made on a commit of a side branch, dated between
that branch's commits), giving the stash's own commit to `git log` as a tip: git placed it by commit time under
`--date-order`, by author time under `--author-date-order`, and directly above its first parent under `--topo-order`.
`stashPlacement` encodes that. **Under the topological order this is not git's whole list**: measured by the task's
critic (git 2.56.0), giving the stash's own commit as a tip reorders the other commits (merge feature, feature two,
main four, the stash, feature one) while the application gives only the stash's base as a tip and so lists merge feature,
feature two, the stash, feature one, main four. What agrees in all three orders is the commit directly below the stash,
and that is what `src/adapters/git-commit-walk.spec.ts` compares.

## Measurements

All by this lane's executor on 2026-12-08, on a shared machine, git 2.56.0, Windows.

- **The cost of the set's read** (`rev-list --first-parent` with the revisions `revisionArgs` gives on `chaos`, ten runs
  one after the other in a Node script): 2159 lines, minimum 97 ms, median 102 ms, maximum 107 ms. The first page's own
  log (`--max-count=501` and the page's format) measured the same way: 99, 103 and 113 ms. The machine's load was
  sampled over only two one-second samples (all processors, whole machine, this process's own tree included): mean 36.4 %,
  maximum 37.7 %, **not `AGENTS.md` §11's method, so a measurement of order of magnitude, not a budget reading**. Most of
  each figure is starting a process.
- **The set's memory** (the same names parsed into a `Set` of strings in Node 24.18.0 after a garbage collection, heap
  delta; not measured in Electron's utility process): `large` 10000 names 477 848 bytes (48 per name), `chaos` 2159 names
  114 496 bytes (53 per name). It is garbage once `readCommits` returns.
- **Complexity at the head** (`eslint --rule complexity`): `commitWalk` 7, `walkFields` 5, `keptFlags` 4, `keptOrder` 3,
  `keptSelection` 9 (8 at Base), `openDepartures` 7 (5), `layoutPage` 3 (3), `continuesReading` 3 (2), `sameListedPrefix`
  3, `interleaveStashes` 2 (2) and its inner arrow function 9 (10), `stashPlacement` 4, `revisionArgs` 8 (7),
  `commitLogArgs` 5 (4), `readCommits` 8 (7), `readParentMarks` 4, `readCommit` 7 (7), `loadMore` 5 (5).
- **The panel at the window's minimum, 720 by 420** (a repository open, content 704 by 355, the open panel's box measured
  in the page with `getBoundingClientRect`): top 39, bottom 338, left 234.2, right 564.0; `scrollHeight` 358 against a
  `clientHeight` of 297, so it scrolls its own content; the document does not scroll sideways. Both colour schemes were
  looked at in screenshots: the twelve controls are legible and *Use Mailmap* is reached by Tab and fully inside the
  panel. The panel's rule is `max-height: calc(100vh - 56px)`, `overflow-y: auto` and `scrollbar-gutter: stable`; without
  the gutter a horizontal scrollbar covered the last control in the dark scheme at this size.
- **What was looked at.** `chaos` under each order and under first parent, in both colour schemes: the first two screens
  show no line running off into nothing; the first-parent screens look as the default's do, because every branch of that
  fixture still has a ref (the case this slice's tests build themselves has the merged branch deleted).
- **The budget cases.** None of the five `test/e2e/budgets-*.spec.ts` names `commitOrder`, `onlyFollowFirstParent`,
  `useMailmap` or a reflog field (a `grep -l` over them printed nothing), so every budget case runs the defaults, where no
  `rev-list` runs, `listedParents` is absent and the layout's only added work is one comparison per parent entry.

## What moved out of `renderer.ts`, and why

`src/ui/renderer.ts` was at 293 counted lines and may not end above 300. `chooseTheme` and `showStoredTheme` moved,
unchanged in behaviour, into `src/ui/theme-choice.ts` (the one further module of this lane under `src/ui/`); it ends at
289. They were chosen because they use only the shell and the reporting module, not the session.

## git 2.25

Every option this slice adds is documented at git's tag `v2.25.0`, read on 2026-12-08 with `gh api` from
`repos/git/git/contents/Documentation/...?ref=v2.25.0`: in `rev-list-options.txt`, `--first-parent` (line 124), `--reflog`
(line 181), `--date-order` (648), `--author-date-order` (652) and `--topo-order` (656); in `pretty-formats.txt`, `%aN`
(172), `%aE` (175), `%cN` (188) and `%cE` (191), each described as the name or email respecting `.mailmap`. Nothing was run
against a git 2.25 here.

## Evidence this lane has, and what it does not

The tests on real repositories (`src/adapters/git-commit-walk.spec.ts`, `test/e2e/commit-walk.spec.ts`) build the shape
they assert on and check the order with git itself first. The gates watched failing and the continuous-integration run are
in the audit.
