# E01-M02-S10 · The chaos repository

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `test/e01-m02-s10-chaos-repository`

Every fixture repository the suites read before this slice had a tame history: a line, one merge, two roots, a long
trunk with three short branches. The graph had never been read on the history real projects grow. This slice builds a
repository named for that chaos, holds the lane layout to the rules a drawing must never break over it and over many
seeded variations of it, and lets a person open it in the application and in the reference extension.

Nothing that ships changed: every file of this slice is a fixture, a test or this document. No reference behaviour
was needed, so nothing was observed in the reference extension and `AGENTS.md` §1 has nothing to record.

## What `chaos` is, and how to open it

`chaos` is the shape `chaos` of `test/fixtures/generate.ts`, built by `test/fixtures/chaos.ts` from the seed
`seeds.chaos` of `test/fixtures/specification.json` and its `commits`, 3 000. It is written with one
`git fast-import` stream (the way `large` is, so its object names are the same on every machine), then a few plain git
steps for what a stream cannot do. `expected-object-names.json` records it.

**To open it yourself:** `npm run fixtures` builds every repository of the specification, `chaos` among them, under
`test/fixtures/repositories/chaos` (git ignores that folder). Build one copy by `node test/fixtures/generate.ts
<folder>` and look in `<folder>/chaos`. Open that folder in the application with *Open Repository*, or by naming it on
the command line, and in the reference extension as any folder. Building took 2.6 to 5.5 seconds, five builds on the
development machine, shared and its load not sampled, on 2026-12-06.

### What it holds, and how to find each case

Counted by the lane's author on one build, 2026-12-06, with `git for-each-ref`, `git log` and `git rev-list` over its
branches, tags and remotes:

| case | how to find it |
| --- | --- |
| 3 000 rows | 2 998 commits and 2 stash commits; `commits` of the specification is this number |
| 64 local branches; of the 62 that forked from `main`, 34 end 300 or more minutes of commit time (one commit a minute, so about as many commits) after the commit they forked at, the median 336 | `git branch`; names are `<kind>/<word>-<n>`, `rebase/<n>`, `main`, `wip/current`, `history-3` |
| crossing lines, 15 or more across one row | the busiest row of the layout holds at least 15 segments, asserted by the adapter case |
| merges in both directions | subjects `Merge <branch> into <base>` (the base takes the branch) and the same with the two names the other way (the branch takes its base): 479 commits have two or more parents |
| criss-cross merges | two commits with the same two parents in opposite order, subjects `Merge A into B` and `Merge B into A`, made together: 32 pairs of two-parent commits share their parent set |
| octopus merges | subjects `Merge 3` (39 of them), `Merge 4`, `Merge 5` and `Merge 8`: 42 commits have three or more parents, the largest has 9 (`Merge 8`) |
| squash merges | subjects `Squash <branch>`: three; one branch is deleted afterwards and its own commits are not kept, the others stay |
| rebased work | branches `rebase/<n>`: the last (up to five) commits of another branch copied onto the trunk's tip with the same subjects and author dates; the originals stay on their branch |
| cherry-picked commits | a commit with the same subject and author date on two branches |
| branches merged and deleted | the commits of a branch with no label: the trunk's merges, and `Join the history of history-1` and `history-2`, whose branches are deleted |
| roots | four: `main`'s, `history-1` and `history-2` (both joined to `main` later) and `history-3` (never joined) |
| dates out of order | 249 of the 2 998 commits are older than their first parent; author dates run up to four weeks before the committer's |
| tags | `v0.1` to `v0.12` lightweight, `release-1` to `release-6` annotated, on `main~10` to `main~60` |
| remote-tracking branches | `origin/main`, three first-parent steps behind `main` (39 commits fewer); some twenty others, level with their local branch or up to two first-parent steps behind it; `origin/remote-only`, whose branch has no local one; `origin/HEAD` naming `origin/main` |
| stashes | two: `stash@{0}` on `wip/current` and `stash@{1}` on `main` |
| HEAD, in the first page | `wip/current`, checked out, its tip the 113th commit of `git log --date-order` over the branches, tags, remotes and HEAD: not the newest commit, and inside the first 300 |
| a modified file and an untracked one | `b0.txt` modified, `b103.txt` (a file of `history-3`) untracked |

The adapter case `src/adapters/git-chaos.spec.ts` reads each of these from git, not from the generator, so a repository
that quietly lost one fails there.

### How it is made, and why these numbers

`chaos.ts` is a pure function of its parameters (`chaosHistory`: the seed, the commit count, the identity, the first
second, the step and the zone). It reads no clock and no machine, and draws from a `Math.imul` generator written in the
file (Mulberry32), so it uses integers only. It simulates the history first, in memory, as events on a set of
branches; every commit's time follows its index on the workspace's clock and now and then runs back before its first
parent's (a draw of one in twelve), and every author date is scattered up to four weeks before it. Events fire at fixed
thousandths of the history (octopus, criss-cross, squash, rebase, cherry-pick, the orphan histories, HEAD's branch) so a
seed cannot lose one, and between them events are drawn by weight.

Every commit it makes is reachable from a branch, a remote-tracking branch or a stash, so a page of the repository has
exactly `commits` rows: a squashed and deleted branch's commits are not written at all, and the generator counts what
it keeps. 3 000 is the size at which the first page (300) is a tenth of the history, so ten readings are made when
the application loads it all; the 40 branches the task asks for are kept alive by a cap of 62 and by deleting a
branch in only 15 of 100 merges of it.

`generate.ts` gets the import of `chaosShape` and one entry of `SHAPES`. **Two things differ from the task's wording**:
the thin function that runs `chaos.ts`'s steps lives in `chaos.ts` and is handed `scripted` and `readSpecification` by
the entry (`generate.ts` has 299 code lines against the limit of 300, so there was room for one line), and the import
is written `./chaos.ts`, with a `@ts-expect-error` line above it, because `npm run fixtures` runs `generate.ts` straight
under Node, which does not resolve an import without its extension, and TypeScript refuses one with it while
`allowImportingTsExtensions` is off (measured: Node 24.18.0 failed `import { a } from './a'` with `ERR_MODULE_NOT_FOUND`,
and `tsc` accepts the line only with the comment). `chaos.ts` has 295 code lines against 300.

## The checker

`src/core/layout/layout-invariants.test.ts` is a `*.test.ts` file because that is the only place the configuration
lets it live outside the mutation run and coverage; the boundaries rule `core-tests-only-inward-and-the-runner` lets a
core test import it, as `adapters-no-outer-rings` lets an adapter spec. Because vitest collects it, it holds its own
tests, and importing it runs them in the importer too (eight small tests, 28 milliseconds in one verbose run).

Its exports:

- `layoutChecker(head = NO_HEAD): (columns: CommitColumns, rows: LayoutRows) => string[]`, for one view: called with
  each page as `layoutPage` made it and the commits loaded then, it follows the new rows from where the last page ended
  and answers every finding so far, one line each, beginning with the rule's name and the row. `head` is HEAD's row when
  `openUncommittedLine` was called with it;
- `layoutViolations(columns, pages, head = NO_HEAD): string[]`, the same over pages already laid out;
- `pagingViolations(whole: LayoutRows, pages: readonly LayoutRows[]): string[]`, which compares what the pages
  make with one page, array by array, `maxLane` as the largest of the pages' (ADR-0002 decision 4);
- `joinRows(pages)`, `columnsOf(parents, count)` (the columns of a history; a parent at or past `count` is not loaded)
  and `NO_HEAD`.

It does not read `GraphPage.layout`, which has the uncommitted row prepended: its input is `layoutPage`'s own rows.

The rules, each named in its findings:

- `vertex`: a row's lane is within the page's `maxLane`; each page's `maxLane` is the largest lane in its `laneIndex`
  and segment arrays; a segment that changes lane has the vertex at one end (the vertex end of every arrival and
  departure);
- `lines`: the segments are followed row by row (a line is open in a lane from the row it starts at to the row it
  ends at), and what is drawn is exactly the parent links of the loaded commits, each a continuous line through every row
  between its two; every segment is coloured `colourOfLane` of the lane its line runs in (`UNCOMMITTED_COLOUR` for the
  uncommitted line), the vertex by its own lane; no segment is drawn that belongs to no line; the straight segment of
  the vertex's lane exists exactly when a line arrives or a first parent departs, and a commit has one departure for
  each drawable parent but the first;
- `collision`: in a row, every lane but the vertex's is touched by at most one segment, as its top or its bottom lane;
- `edges`: the lines left open after the last row are exactly the links to parents not loaded, so each runs to the last
  loaded row; the flags are exactly `Merge` (more than one parent entry), `ClipBelowVertex` (no parent entry),
  `ClipAboveVertex` (no line from a loaded commit above arrives in the vertex's own lane) and `UncommittedAbove` (on
  HEAD's row, and no other), HEAD's row under the uncommitted line included; the vertex never sits on the uncommitted
  line but on HEAD's row;
- `paging`: `pagingViolations`.

**Where the code's own documented rule differs from the task's wording, the code wins.** Two readings, both of
`lane-layout.ts`'s header and `RowFlag`: the straight segment of the vertex's lane is at once an arrival's end and the
first parent's start, so the checker counts it as both and not as one of them; and `ClipAboveVertex` is "no line from a
loaded commit above arrives in the vertex's own lane", which on HEAD's row, whose lane holds the uncommitted line, is
set although a commit above may arrive in another lane. The layout was not changed.

## The seeded variations

`src/core/layout/layout-chaos.test.ts` builds histories in memory from an integer-only generator (no git), with every
parent strictly below its child, lays each out in one page and in pages of random sizes (10 to 59 rows), with the
uncommitted line open to a random row of the first page in half of them, runs the checker after every page and
compares the pages with one page. A failure names its seed and its size; `violationsOf(seed, size)` runs one history
again.

**Measured, 2026-12-06, on the development machine, shared and its load not sampled:** the file's own case, 60
histories of 60 to 120 rows, took 191, 237 and 300 milliseconds in three runs of `vitest run --reporter=verbose` on
that file alone. The size is the result of a first measurement: 500 histories of 100 to 200 rows, the critic's
estimate, did not finish inside the suite's 15-second test limit (24.8 seconds). Two things made it slow. Parents
chosen from anywhere below a row made histories 58 lanes wide, where a layout of 150 rows took 2.1 milliseconds and
the paging comparison 10; cutting the long jumps to one in eight made them 16 wide. And the checker re-read the whole
prefix after every page. After both, 100 histories of 150 rows took 5.2 milliseconds each on average. The mutation run
runs this suite about 3 200 times, which is the reason for holding the file to a fraction of a second.

## The real repository

`src/adapters/git-chaos.spec.ts` reads `chaos` through the real reader as the application reads it: a first reading of
`FIRST_PAGE_COMMITS`, then readings growing by `FURTHER_PAGE_COMMITS`, to the last (ten readings). Before laying a
reading out it requires that its hashes and parent counts begin with the previous reading's and that a parent entry
changed at most from not loaded to a row. The uncommitted line is opened to HEAD's row on the first, as `layoutReading`
does, and the checker runs after every page. The paging rule is then checked against one page of the last reading, the
busiest row is required to hold at least 15 segments, and the row count to be the specification's. A second pair of cases
reads the shapes and the references it holds from git.

## The application opens it

`test/e2e/chaos.spec.ts` opens `chaos` in the built application, presses Load More until it is gone, requires each press
to add rows, scrolls to the end and back, and requires that no failure, opening notice or message box was shown and
that the table ends with a row for every commit and the uncommitted row.

## What it costs

Measured on the development machine, shared and its load not sampled, 2026-12-06. A total for `npm run
gates:unit:fixtures` at Base was **not** measured (no Base tree was available to run it in), so what follows is what
`chaos` is made of, not a difference of two totals:

- one run of the whole `gates:unit:fixtures` at this slice's head took 981.4 seconds, 565 tests;
- building `chaos` took 2.6 to 5.5 seconds (five builds), in `generate.test.ts`'s comparison with the recorded object
  names, and once per machine in the adapter suite's store and in the end-to-end store, each named by a digest of
  `specification.json`;
- each of the two adapter specs that call `ensureFixtures()` checks `chaos` against its record before it returns,
  0.5 to 1.0 second (three calls on a published copy), as `shared-store.test.ts` does once more;
- `git-chaos.spec.ts` took 33.3 seconds for its first case (ten readings of up to 3 000 commits, each laid out and
  checked), 0.9 and 2.4 seconds for the other two, in one verbose run;
- `test/e2e/chaos.spec.ts` took 39.9 seconds the run that built `chaos`, and 28.1 seconds the run after it (ten
  presses of Load More; each press reads the whole page again, so it grows with the rows loaded).

The mutation job's duration against Base's 4 969.9 s (run 47608001327) is in the lane's audit, read from the run on
the pushed head.
