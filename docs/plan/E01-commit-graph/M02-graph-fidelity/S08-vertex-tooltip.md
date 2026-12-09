# E01-M02-S08 · The vertex tooltip

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s08-vertex-tooltip`

Resting the pointer on a commit's dot now shows a box beside it, bordered in the dot's lane colour, that says whether
HEAD contains the commit and lists every branch, tag and stash that does. While the dot is hovered it is drawn larger,
its row is highlighted and the pointer over it is the plain arrow. With nothing hovered no pixel and no row differs from
Base: the two golden images were not re-recorded (`git diff --stat b2ee8b1..HEAD -- test/e2e/golden` prints nothing), and the
audit names the continuous-integration run that held them green.

## Reference behaviour, and what is this project's own

Observed in Git Graph 1.30.0 under VS Code 1.104.1 on 2026-12-06 by an observer context, and by the owner for the pointer
on 2026-12-07, recorded in this project's own words (the task file's *Reference behaviour*): the box has a border in the
colour of the commit's lane; its title is "Commit " and the first eight characters of the hash; then a line saying
whether HEAD contains the commit, with a chip `HEAD` (the word *not* in bold italic when it does not); then only the
sections that apply, **Branches**, **Tags**, **Stashes**, each a row of chips; thin rules between sections. A reference
contains a commit when the commit can be reached from it through parents, its own commit included; a local branch and its
remote copy that both contain the commit are one chip with the remote's part in italic, **by name and not by commit**
(`main | origin` was seen where `main` and `origin/main` were on different commits); `origin/HEAD` is a chip of its own.
While hovered the vertex is larger, a short horizontal line joins it to the box and the row is highlighted. The pointer
over a commit's row is a hand everywhere except over a label and over a vertex.

**The orchestrator's decisions, for the owner to overrule, or not observed** (the task file's *The decisions this task
takes*; none of them was measured against the reference):

- **Computed in the window, from the page already held, with no git call and no new channel.** The orchestrator's.
- **The box never says anything false and may say less.** The HEAD line is three-way: *included*, *not included* where the
  page proves it, and no line where it does not (HEAD's commit not on the page; or *Only Follow First Parent* and the walk
  did not reach HEAD). The cost is that, on every branch, a true *not included* is left out until *Load More Commits*
  reaches HEAD's commit. The orchestrator's decision of 2026-12-09. Not observed: the answer under a branch selection,
  under only first parents, and for references the view hides.
- **The table is told the walk the page was drawn under, not the walk asked for** (*The walk drawn*, below). The
  orchestrator's decision of 2026-12-09. **Accepted cost, the orchestrator's:** a Refresh or Load More whose reply reaches
  the window before the reply of the selection just applied draws a page flagged with the walk before that selection until
  the selection's own page replaces it.
- **A hover redraws the canvas**, one frame per change of hovered vertex. `docs/ADR-0002-architecture-and-performance.md`
  decision 5 (lines 133 to 135) lists the redraws as "on scroll, resize, theme change or new data"; a hover is a new cause,
  as an option change already was for earlier owner-approved slices. The orchestrator's decision of 2026-12-09. Nothing
  animates by timer: the box shows at once and goes at once.
- **The box shows at once** (no delay) when the pointer enters a vertex's hit circle (`VERTEX_HIT_RADIUS`) and goes when it
  leaves; a click, a key press, a scroll, a wheel, the pointer leaving the table, a page arriving, a change of options and a
  resize each hide it, and the next movement shows it again if the pointer is on a vertex. Not observed: how long the
  pointer must rest in the reference.
- **No box and no change of pointer on the uncommitted row's vertex**; a click on a vertex does what a click on its row
  does and hides the box. Not observed.
- **Placement:** the box's left edge is the vertex's centre plus the enlarged radius plus an 8-pixel line; centred on the
  vertex's height and moved only as far as needed to stay 8 pixels inside the view; at most 400 pixels wide and no wider
  than the room to the view's right edge less 8; at most the view's height less 16 tall, cut at its bottom beyond that.
  Not observed beyond "joined by a short line".
- **The look:** the title in bold; chips as small rounded outlines holding text only; the remote of a combined chip in
  italic after ` | `; chips not bold for the checked-out branch; colours from `--raised`, `--text-primary` and `--line`; the
  border and the joining line in the lane colour in force (`laneColour(colourIndex, look.colours)`). The chips' look was not
  recorded. Branches are the local branches, then the remote HEADs when shown, then the remote branches, each in the order
  of the reference block; the reference's order inside a section was not established.
- **The enlarged vertex** is radius 5 (`HOVERED_VERTEX_RADIUS`) against 3.5, the stash's centre dot scaled by the same
  factor, a hovered stash's ring cleared inside at the larger radius first; the row highlight is `--hover-row`, and the
  pointer over a hovered row is `default`. The size of the enlarged vertex in the reference was not observed.

## What was built

### The rule, in the contracts ring (`src/contracts/vertex-tooltip.ts`, exported through `src/contracts/index.ts`)

- `reachingMarks(commits: CommitColumns, commit: number): Uint8Array` has `commit + 1` entries; entry `i` is 1 exactly when
  loaded commit `i` reaches `commit` through the parent entries of loaded commits, `commit` itself included. One pass from
  `commit - 1` down to 0 reading `parentOffsets` and `parentIndices` directly; it throws a `RangeError` for a `commit` that
  is not an integer in `0 … count - 1`. **It rests on the ordering the log is read in**: every order lists no commit before
  any of its children (`commitLogArgs`, `src/adapters/git-commands.ts`), a stash row has its first parent as its only
  parent and goes in before the commit it was made on (`src/core/parse/stash-list.ts`), and a page is the commits loaded
  so far from the top. The ordering under `--first-parent` (a listed later parent may sit above its merge) is **an
  inference from git's documented meaning of the option, not a measurement**; it is why the HEAD line says nothing there.
  **Deviation from the task's wording, behaviour unchanged:** the task asks that a parent entry that is `UNKNOWN_INDEX` or
  greater than `commit`, and one whose index is below its child's, be skipped by explicit tests. The pass reads `marks[parent]`
  instead and each of the three is a read outside the answer, or of a commit not yet computed, which reads 0 (a `Uint8Array`
  answers `undefined` outside its length). An explicit `parent > child` or `parent <= commit` is behaviourally redundant, so
  its mutants would be equivalent ones, which the task does not let survive (`mutation-survivors.json` is not touched); the
  rule is stated in the function's comment, and each case has a unit test (below).
- `VertexTooltip` is `{ abbreviatedHash: string; inHead: boolean | null; branches: readonly CombinedLabel[]; tags:
  readonly string[]; stashes: readonly string[] }` and `vertexTooltipOf(page: GraphPage, commit: number, options:
  Pick<GraphOptions, 'branchLabels' | 'showRemoteHeads'> & Pick<CommitWalk, 'onlyFollowFirstParent'>): VertexTooltip`.
  One call of `reachingMarks`, one walk of the reference block, no cache. `inHead` is `null` when `headCommitIndex` is
  `UNKNOWN_INDEX`; `true` when HEAD's commit is marked; otherwise `null` under `onlyFollowFirstParent` and `false` when not.
  The known remotes are collected from every remote HEAD of the block, shown or not, as `labelsOn` of `src/ui/row-model.ts`
  does, and `combineLabels` runs over the labels found.
- The placement: `TOOLTIP_LINE` (8), `TOOLTIP_MARGIN` (8), `TOOLTIP_MAX_WIDTH` (400), `TooltipSize { width; height }`,
  `TooltipPlace { left; top; lineTop; maxHeight }`, `tooltipMaxWidth(x: number, radius: number, viewWidth: number): number`
  and `tooltipPlace(x: number, y: number, radius: number, box: TooltipSize, view: TooltipSize): TooltipPlace`. `lineTop` is
  the vertex's height from the box's top edge. The ring imports nothing from `src/ui/`, so the window passes the hovered
  radius in.
- `src/contracts/vertex-tooltip.test.ts`, 28 cases on pages built by hand, every expected value written out. Measured by
  `npx vitest run src/contracts/vertex-tooltip.test.ts --coverage --coverage.include=src/contracts/vertex-tooltip.ts`:
  statements 51 of 51, branches 17 of 17, functions and lines 100 %. Complexity measured with `npx eslint --rule
  '{"complexity":["error",{"max":1}]}'`: `reachingMarks` 7, `inHeadOf` 4, `branchesOf` 2, `branchKinds` 2, every other function, `referencesReaching`
  included, 1 (lint passes at the limits of 10 and 50 lines). **A narrowed local run of Stryker over this file** (a copy of `stryker.config.json` under `out/` whose
  `mutate` is this file and whose command runs this file's test alone; the gate itself, unnarrowed, runs in continuous
  integration) read 114 mutants, 114 killed, 0 timed out, 0 survived. Its first run read 3 survivors, two of them
  equivalent mutants of the two arrays that `referencesReaching` started with (a stray string in either is invisible to
  every filter after it), and one that the case *knows a remote from its symbolic HEAD alone* now kills (a condition made
  `true` collected every reference's name less five characters as a remote). The two equivalent mutants were removed by
  rewriting the function as two `filter`/`map` passes over the block, which is two walks of the block and not the one the
  task describes, and linear all the same; nothing is added to `mutation-survivors.json`.
  The constants of the module are built per call (`branchKinds`): a first version held them at the top of the module and
  read `RefKind` there, which kept this module and `src/contracts/refs.ts` in `main.cjs`, `repository.cjs` and `preload.cjs`
  (`npm run gates:size` named them: 99, 99 and 97 bytes, and 85 bytes of `refs.ts` in two of them).
  The rewrite of `referencesReaching` below changed `renderer.js` from 73636 to 73662 bytes after the budget was set; the
  budget stays where it was set (see `comment-e01-m02-s08` of `size-budget.json`).

**Which case kills each loop bound and comparison.** Stryker's command runner does not say which test killed a mutant, so
this is what each case was written to tell apart and what was run by hand, not a record of the kills: the pass's lower bound
`child >= 0` against `> 0` by *marks every commit of a straight line* (commit 0) and by the second-parent case, which I ran
(the probe of *The walk's lower end*: nine cases red); the inner bound `at < end` against `<=` by *does not take the first
parent entry of the next commit for its own*; the loop's start `commit - 1` against `commit + 1` by the last-commit case
(`marksOf(line, 3)`); the range check `commit < 0` / `commit >= count` by the cases at `-1` and `2` of a page of 2 and by commit 0
and the last commit; `Number.isInteger` by the `0.5` case; `tooltipPlace`'s clamps by the cases at `y` 58 and 59 (top) and 441
and 442 (bottom), which tell `<` from `<=` by one pixel. The narrowed run above read no survivor of any of them.

### The hovered vertex on the canvas (`src/ui/geometry.ts`, `src/ui/graph-canvas.ts`)

`HOVERED_VERTEX_RADIUS = 5`. `paintVertex` and `clearInside` take the radius they draw and clear at, defaulting to
`VERTEX_RADIUS` (the stash's centre disc is `STASH_CENTRE_RADIUS * (radius / VERTEX_RADIUS)`, which is exactly the constant
at the default), so their existing calls draw what Base draws: `golden-graph.spec.ts` and the golden case of `theme.spec.ts`
compare the canvas with the images under `test/e2e/golden/`, which no commit of this lane touches; the audit names the run
that held them green. `paintHoveredVertex(context: CanvasRenderingContext2D, page: GraphPage, row: number, scrollTop: number, ratio:
number, open: number, gap: number, look: GraphLook): void` paints one row's vertex at the larger radius over what
`paintGraph` drew, at the row's top in force, setting the transform itself. `paintGraph`'s signature did not change: it is
complexity 9 and has nine parameters. `vertexRowAt`'s answers did not change; its comment ("Nothing calls it yet") was
rewritten, because the tooltip calls it.

### The box, the hit and the pointer (`src/ui/vertex-tooltip.ts`, `src/ui/graph-table.ts`, `src/ui/renderer.ts`)

- The box is one element `graph__tooltip` (`role="tooltip"`, `hidden` when not shown) built once when the view is mounted
  (`createTooltip`) and appended to `.graph`; its lines are rebuilt from elements and `textContent` per hover, never from a
  markup string. It takes no pointer events and no focus. Its parts are `tooltip__body`, `tooltip__title`, `tooltip__line`
  (the HEAD line), `tooltip__not`, `tooltip__section`, `tooltip__heading`, `tooltip__chips`, `tooltip__chip`,
  `tooltip__name`, `tooltip__divider` and `tooltip__remote`.
- `hoveredRowAt(parts, state, event): number` answers the hovered layout row of a `mousemove`, or `-1`, by four tests, all
  required: **(a)** the target lies inside a `.row` of the pool and not inside a `.ref` or `.details`; **(b)** the point,
  in the canvas's frame, lies inside the canvas's box; **(c)** `vertexRowAt` with `gapRow(state)` answers a row and it is
  the target row's; **(d)** it is not the uncommitted row.
  **Which test holds which guarantee, measured by removing each and running the case named:** a vertex the canvas clips
  past the Graph column's right edge, over a row's Description cell: held by (b) alone, since (a) accepts that point (a
  `.row` with no `.ref` there; the case asserts it first), and removing (b) turned *a vertex past the column's edge* red
  (the pointer there was `default` and a box showed). The sticky head: three tests refuse it, (a) (the head is no `.row`),
  (b) (the point is above the canvas) and (c)'s comparison with the target row (the head is no row of the pool); removing
  (a), (b) and the comparison together turned the head assertion of *the box hides on a scroll* red, and leaving any one of
  the three in left it green (three further runs). The open area: `gapRow(state)` in (c); passing `NO_ROW` instead turned
  *under an open area* red. The uncommitted row: (d), asserted by the *pointer* case.
- `setHovered(parts, state, row)` makes a layout row the hovered one, or none with `-1`, and **only a change does anything**:
  it writes the box (calling `vertexTooltipOf` once, with the commit index from the layout row), toggles `row--hovered` on
  the pool's slots and asks for one frame. `listenHover` registers the `mousemove`, `mouseleave`, `wheel`, `scroll` and
  `click` listeners on the scroll element, a `keydown` listener on the document and a `ResizeObserver` on the view, each of
  which but the first hides the box. `showPage` and `setOptions` of the table hide it too. `paint` calls
  `paintHoveredVertex` after `paintGraph` when the hovered row is in the drawn window.
- `GraphTableView` gained one member, `setFirstParentOnly: (only: boolean) => void`, kept in the state (starting `false`) and
  passed to `vertexTooltipOf`; it is built by `tooltipControlsOf` of `src/ui/vertex-tooltip.ts`, so that `viewOf` stays under
  the 50 lines (it was 51 with the member written inline).
- **The walk drawn, and not the walk asked for.** `Session` gained `drawnWalk: CommitWalk`, `start` sets it beside `walk` to
  `DEFAULT_COMMIT_WALK`, `open` sets `session.drawnWalk = session.walk` after `session.walk = commitWalk(shown)`, and
  `receive(shell, view, session, reply, walk, opened = false)` takes the `CommitWalk` of the reply it draws, as one more
  parameter without a default placed before `opened`; on an ok reply it sets `session.drawnWalk = walk` and calls
  `view.setFirstParentOnly(walk.onlyFollowFirstParent)` immediately before it hands the page on. Its four callers pass
  `session.walk` (the Open), `walk` (`choose`: the walk its request was read under), and `session.drawnWalk` read inline after
  the `await` at Refresh and at Load More. Why: `choose` sets `session.walk` before its request and nothing puts it back when
  the reply fails, while the main process keeps the state it holds (`src/app/repository-host.ts`) and replaces it only once a
  read has succeeded, so a Refresh after a failed change of walk reads, and draws, the walk before it. A table handed the
  asked-for walk would say *not included* on a first-parent page. The case *the box follows the walk drawn* breaks the
  repository so one read fails, switches the option off, and shows the failure; after the repository is restored a bridge
  `refresh({})` without a selection still reads a page without `y`, and a Refresh then draws a page whose `x` has no HEAD
  line. Making Refresh pass `session.walk` turned that last assertion red; the three assertions of its first part, where both
  walks are equal, stayed green. **Load More's argument is guarded by no end-to-end case** (the case's copy is far below a
  first page, so Load More is never offered): it is checked by reading only.
- **What moved out of `graph-table.ts`** (which was 282 counted lines and would have passed 300): `resizePool`, `forgetRows` and
  `writeRows`, unchanged in behaviour, to `src/ui/pool-rows.ts`, with the state they read as an interface `PoolState` that
  `TableState` extends; `resizePool` takes `{ spacer }` instead of the table's parts, and `writeRows` toggles `row--hovered` as
  it toggles `row--open`, so the class follows the row and never a slot.
- Counted lines at head (the task's command): `renderer.ts` 295 (289 at Base), `graph-table.ts` 249 (282), `geometry.ts` 251
  (250), `graph-canvas.ts` 232 (204), `contracts/index.ts` 184 (174), `ui/vertex-tooltip.ts` 198, `ui/pool-rows.ts` 57. Complexity
  of the functions this lane touched: `paintGraph` 9 (unchanged), `paintVertex` 7 (6), `paint` 5 (3), `writeRows` 4,
  `setOptions` 2, `receive` 4, `choose` 4, `hoveredRowAt` 6, `setHovered` 6, `targetRow` 4, `linesOf` 5.

### The stylesheet (`src/ui/renderer.css`)

The token `--hover-row` (one line in `:root`: `light-dark(#ebebeb, #2c2c2c)`), `.row--hovered` (`background: var(--hover-row);
cursor: default`, after `.row--open` so a hovered open row shows the hover), and the rules of `.graph__tooltip` and its parts.
The joining line is the box's `::before`, 8 pixels wide at the height `--tooltip-line`, in `--tooltip-colour`, which is also
the border's colour. **The `--hover-row` values, argued with what they were measured against** (WCAG relative-luminance
contrast, computed by a script over the token values of `:root`): light `#ebebeb` against the surface `#ffffff` 1.19,
against `--raised` 1.07 and against `--open-row` 1.02; dark `#2c2c2c` against the surface `#1f1f1f` 1.18, against `--raised`
1.08 and against `--open-row` 1.10; the primary text on the hover is 13.8 (light) and 11.4 (dark). The two values are the
ones I looked at in the screenshots below and are distinct from `--open-row` by hue (neutral grey against the open row's blue
tint) and not by luminance in light, where they differ by 1.02; the *look* case asserts the hovered row's computed
background differs from an unhovered row's, not from the open row's. They are a choice, not a measurement of the
reference.

## Tests

`test/e2e/vertex-tooltip.spec.ts` (ten cases), `test/e2e/vertex-tooltip-chaos.spec.ts` (one) and the helper module they share,
`test/e2e/vertex-tooltip-support.ts`. Every case runs through `withOwnProfile` and takes its expected answer from git:
`git merge-base --is-ancestor <hash> HEAD` for the HEAD line, `git for-each-ref --contains <hash> --format=%(refname)` for
branches and tags, and `git merge-base --is-ancestor <hash> stash@{n}` for each stash; a combined chip `a | r` counts as `a`
and `r/a`. Each file is under 300 counted lines.

- *Every vertex* runs on a copy of `stashes` given a remote (`origin/main` on `commit 1`, `origin/feature` on `on gone`,
  `origin/HEAD` symbolic to `origin/main`) and a tag `v1` on `on gone`, by `update-ref`, `symbolic-ref` and `tag`, none of
  which commits. Its page (read from the bridge) has commit 0 the stash on `main`, 1 `move main on` (`main`), 2 the stash on
  `on gone`, 3 `on gone`, 4 `commit 1`, and one uncommitted row above them (offset 1). The rows the case names: a commit HEAD
  contains with Branches, Tags and Stashes: commit 4; one HEAD does not contain: commit 3 (Branches `origin/feature`, Tags
  `v1`, Stashes `stash@{1}`); a stash's own vertex: commits 0 and 2; a local branch and its remote on different commits that
  both contain the commit: commit 4 (`main | origin`, `main` on commit 1 and `origin/main` on commit 4); a remote HEAD chip:
  commit 4. Every case converts a commit to a layout row with the page's own offset.
- *The chaos case*: over the first 300 rows of `fixture('chaos', 'chaos', 3000)`, one screen at a time (the table's
  `scrollTop` is set to the canvas's height less two rows per step, and each vertex is hovered on the first screen that holds
  its row whole), the vertex of every tenth commit is hovered and its box compared with git's answer. **A vertex the canvas
  clips past the Graph column's right edge cannot be hovered** (by design: test (b)); in the first reading 10 of the 30 tenth
  commits were such (lane 47, for one), so the next commit whose vertex is drawn stands in for each. Result of the run read
  from the case's annotation: 30 vertices compared, **14 with a merge among the commits that reach them** (`git rev-list
  --count --merges --ancestry-path --all ^<hash>` not 0), and of the 30, **29 with a Branches section, 6 with a Tags section
  and 10 with a Stashes section**; every one equalled git's answer.
- The probes of *Gates* below were run against these cases.

## Measurements

**The cost of a hover** (scope item 6), measured by a scratch case not committed: it opens the repository, presses *Load More
Commits* until the control is gone, scrolls to the end, takes the last commit whose vertex is drawn (commit 2999 of 3000 on
`chaos`, 9999 of 10 000 on `large`), then ten times moves the pointer off the vertex, waits 400 ms, and moves it onto the
vertex. `t0` is the `timeStamp` of the capturing `mousemove` listener's event; `t1` is read in a `MutationObserver` callback
on the box's `hidden` attribute (the handler's work done: the walk, the box built, measured and placed, with the layout read
that forces); `t2` is read in a `requestAnimationFrame` callback requested there (before that frame is painted). **Not
measured: the paint of that frame and the operating system's input latency.** Three series were taken on 2026-12-09; the
processor load was sampled in the third only (`Win32_PerfFormattedData_PerfOS_Processor`, `_Total`, every second: the first
two series ran with a sampler that returned nothing, because the counter name is localised on this machine). In the third,
over the `chaos` run 17 samples had a mean of 18.5 % and a maximum of 68 %, and over the `large` run 52 samples a mean of
16.4 % and a maximum of 52 %, **with this run's own processes counted in** (they were not subtracted, so the load of
everything else was lower); both means are under the 40 % and the maximum under the 75 % that `AGENTS.md` §11 asks of a free
machine. Other things running on the machine: Windows Defender (`MsMpEng` first by processor time), `svchost`, the desktop
window manager, a game launcher client, the search indexer and two Claude processes.

| third series, in milliseconds | `chaos`, 3000 commits, 86 chips in the box | `large`, 10 000 commits |
| --- | --- | --- |
| `t1 - t0` minimum, median, maximum | 3.0, 7.7, 30.0 | 1.8, 3.0, 6.7 |
| `t2 - t0` minimum, median, maximum | 5.6, 11.3, 33.6 | 2.5, 3.8, 8.3 |

The first two series (no usable load record) read `t1 - t0` medians of 8.2 and 9.4 ms on `chaos` and 6.4 and 4.3 ms on `large`, and
maxima of 30.0 and 15.6 ms on `chaos` and 17.1 and 17.3 ms on `large`; the first reading of a series is its maximum in five of
the six series and its second-largest in the sixth (the third series on `large`, 6.4 against 6.7). The median on `large` is far under the 50 ms the task names, so there is no finding, and no cache or index was
added. The commit walk reads every parent entry of every row above the hovered one, once per change of hovered vertex; on
`chaos` the box is the larger cost: the vertex of commit 2999 has 86 chips, so its DOM is what a hover there pays for, which I
infer from `large` (a box of a few chips) being faster on three times the commits and not from a profile.

## What a green build would not catch (looked at)

Screenshots taken by a scratch case of the built application, under `out/` and not committed, and looked at one by one:

- `chaos`, light, 1280 by 800 window, the root commit of the fully loaded page (86 chips, three sections): the box lies inside
  the view, 8 pixels from its top and over the head, and is not cut (its body is 674 pixels of 674); the root's row is
  highlighted in grey, the enlarged dot is at the bottom of the graph column, and the box's border is blue, the lane's
  colour. The joining line was measured on the prepared copy's commit 4 (`getComputedStyle(box, '::before')`: `top` 106
  pixels from the padding box, `width` 8, `border-top-width` 1, in the border's colour, and the box's `top` was 49 pixels
  with the vertex 198 pixels down the page and the box 91 pixels down: 198 - 91 - 1 = 106), and seen as a short blue stroke
  between the dot and the box's edge in a 48 by 24 pixel crop that is too small to say more.
- The same at 720 by 420 (the view 313 pixels tall): the box is 297 pixels tall and **cut**: its body is 295 pixels of 674, so
  the Tags and Stashes sections are not visible and the Branches section ends in the middle of a row of chips.
- `chaos`, dark, a commit near the bottom of the first page: the box is pushed up to stay 8 pixels inside the view's bottom
  edge and covers the *Load More Commits* control; *not* is in bold italic; the chip `feature/graph-90 | origin` has its
  remote in italic.
- `chaos`, light, a commit in the middle: the box is bordered in green, the lane's colour, with the larger green dot beside it.
- The prepared copy, light and dark: the combined chip `main | origin` (remote in italic), `origin/HEAD` and `origin/feature`
  chips, the Tags and Stashes sections; a **hovered stash**, light: one larger ring in the stash's red with its centre dot,
  and nothing of the normal ring or a line's end inside it, which I checked at that size by eye and which the *larger* case
  asserts by pixel; the highlighted row, light (`#ebebeb`) and dark (`#2c2c2c`), which in dark is subtle but visible.
- **The pointer**: screenshots do not show it. The computed `cursor` the *pointer* case reads after moving there is the
  evidence: `default` on a commit's vertex, `pointer` at the same row's Description cell, at a point of the Graph column 20
  pixels from the vertex, and on the uncommitted row's vertex (where no box shows).
- **Hiding on a scroll**: the case adds a capturing `mousemove` listener that stops every `mousemove` and counts them
  before it scrolls by one row (`page.mouse.wheel`, and separately by `scrollTop += 24`); the box is hidden and stays hidden
  for one second. The count of `mousemove` events that reached the listener after the scroll is the case's annotation
  (`mousemoves after a scroll`), read from a run of it.

## Gates

The probes, the mutation score and the continuous-integration run are in the audit.
