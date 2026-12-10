# E01-M02-S06 · The uncommitted row and muted rows

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s06-uncommitted-and-muted`

The Graph Options panel now ends with a list *Uncommitted Changes*, which offers the reference's two drawings of the
uncommitted row, and two checkboxes, *Mute Merge Commits* (checked by default) and *Mute Non-Ancestors of HEAD*
(unchecked by default). Under the second drawing the uncommitted row is a small filled grey dot with a dotted line, and
HEAD's vertex is a ring. A muted row's subject, date, author and hash are one dimmed grey; its labels and its graph are
not touched. With the defaults nothing is drawn differently from Base: the canvas read back under the default options
has the same SHA-256 at Base and at the lane head in ten places (*What was measured*, below).

## Reference behaviour, and what is this project's own

Observed in Git Graph 1.30.0 under VS Code 1.104.1 by an observer context on 2026-12-06 and by the orchestrator on
2026-12-09, recorded in this project's own words (the task file's *Reference behaviour*). Not repeated here beyond what the
decisions below rest on: the default drawing is a hollow grey circle on the top row joined to HEAD's filled dot by a solid
grey line; *Open Circle at the Checked Out Commit* makes the top row a small filled grey dot, the line dotted grey, and
HEAD a hollow ring in its lane's colour a little larger than a dot; a muted row has its four text cells in one dimmed grey
while its labels, vertex and lines keep their colours; merges are muted by default, commits HEAD does not reach are not,
and a stash row is never muted.

**The task author's decisions, for the orchestrator and the owner to overrule, or not observed:**

- All three options are kept per person in S01's store, not per repository: none of them changes what git reads.
- The words *Open Circle on the Uncommitted Row* (this project's, for the reference's default, whose words were not
  observed from a source `AGENTS.md` §1 allows), *Open Circle at the Checked Out Commit* (the reference's, observed),
  *Mute Merge Commits* and *Mute Non-Ancestors of HEAD* (this project's).
- HEAD's ring under the second drawing is drawn only while the uncommitted row is shown. Not observed: the reference was
  seen in that drawing with uncommitted changes only.
- Sizes: the filled uncommitted dot at 3.5, HEAD's ring at 4.5 (`CHECKED_OUT_RING_RADIUS`), hovered 5. "Small" and "a
  little larger" were not measured in the reference. **This ring is not the one the owner removed** (`MILESTONE.md`, *S02's
  outcome was changed on 2026-12-07*): that one was drawn around HEAD's filled dot under every drawing and is gone; this
  one replaces HEAD's dot under the second drawing alone. The name `HEAD_RING_RADIUS` is not reused.
- Under *Only Follow First Parent* a merge keeps `RowFlag.Merge` and stays muted. Not observed.
- The muted grey, `--text-muted: light-dark(#a0a0a0, #6b6b6b)`, applies to the four cells and to nothing else. The
  reference's grey was not measured.
- *Mute Non-Ancestors of HEAD* mutes a row only where the page can prove HEAD does not reach it: never when HEAD's commit
  is not on the page, and never under first parent. This is S08's rule that the page says nothing it cannot prove.
- Options apply at once, not on reopening as the reference does, as every option of S01 to S07 does.

## What was built

### The options (`src/contracts/graph-options.ts`)

`type UncommittedDrawing = 'uncommitted-row' | 'checked-out-commit'`, `UNCOMMITTED_DRAWINGS: readonly
UncommittedDrawing[]` (the default first), and three fields of `GraphOptions`: `uncommittedChanges: UncommittedDrawing`
(default `'uncommitted-row'`), `muteMergeCommits: boolean` (default `true`) and `muteNotAncestorsOfHead: boolean` (default
`false`). A record kept before them reads them as their defaults; a field present and of the wrong kind refuses the whole
record. `checkedMuting` checks the three, `checkedDrawing` joins them to `checkedLook`'s three, and `checkedOptions` calls
`checkedDrawing`; complexities, measured with `npx eslint --rule '{"complexity":["error",1]}'`: `checkedOptions` 10 (as at
Base), `checkedLook` 7, `checkedMuting` 7, `checkedDrawing` 3. The module's header names the new functions and no longer
says a list or a checkbox always lives in `src/ui/graph-options.ts`.

### The rule (`src/contracts/muted-rows.ts`, exported through `src/contracts/index.ts`)

- `headAncestorMarks(commits: CommitColumns, head: number): Uint8Array` has `commits.count` entries; entry `i` is 1 exactly
  when loaded commit `i` is `head` or is reached from it through parent entries of loaded commits. One pass over the
  indices from `head` to `count - 1`, increasing, which marks each parent entry of a marked commit by writing
  `marks[Math.max(parent, child)]`. **It has no comparison of indices and none with `UNKNOWN_INDEX`**: a parent at or above
  its child rewrites the child's own mark, already 1, and `0xffffffff` writes past the end of a `Uint8Array`, which is
  ignored. `entryAt(parentOffsets, child + 1)` is read before `marks[child]`, so a loop bound mutated from `<` to `<=`
  throws instead of surviving. It throws `RangeError` when `head` is not a commit of the page, as `reachingMarks` does. It
  is not `reachingMarks` (`src/contracts/vertex-tooltip.ts`), which marks the commits that reach one commit with one pass
  from it down to row 0: muting needs the commits HEAD reaches for every row at once, and one pass per row would cost
  one pass per row. The ordering both rest on is argued in `reachingMarks`'s comment and cited, not repeated. The claim
  that git lists HEAD's commit with its ancestors is an inference from the documented meaning of `git log`, **not
  measured in general**; the *chaos* case below measured it on one history (and see *What the chaos case did not
  exercise*).
- `ancestorsOfHead(page: GraphPage, muteNotAncestorsOfHead: boolean, onlyFollowFirstParent: boolean): Uint8Array | null`:
  `null` when the option is off, when `headCommitIndex` is `UNKNOWN_INDEX` or under first parent; otherwise
  `headAncestorMarks(page.commits, headCommitIndex)`.
- `isMutedRow(page: GraphPage, row: number, muteMergeCommits: boolean, ancestors: Uint8Array | null): boolean`, for a layout
  row, the commit being the row less one when `workingTree.hasChanges`: never the uncommitted row, never a stash
  (`RowFlag.Stash`), a `RowFlag.Merge` commit while `muteMergeCommits`, and a commit `ancestors` marks 0.
- The module reads `RowFlag` only inside its functions. The module manifest names it in `renderer.js` alone, and
  `npm run gates:size` at the lane head found it in no other bundle.
- `src/contracts/muted-rows.test.ts`, 20 cases on pages built by hand; `src/contracts/graph-options.test.ts` gained the
  keeping and refusal of each field (the `LOOK` record there now holds the three defaults).

### The rows (`src/ui/pool-rows.ts`, `src/ui/graph-table.ts`, `src/ui/row-element.ts`, `src/ui/renderer.css`)

`PoolState.ancestors: Uint8Array | null`. `writeRows` passes `isMutedRow(page, row, state.options.muteMergeCommits,
state.ancestors)` to `writeRow(element, view, top, look, graphLeft, muted = false)`, which toggles the class `row--muted`.
`markAncestors(state, page)` of `graph-table.ts` sets `state.ancestors` from `ancestorsOfHead` in `setOptions` and in
`showPage`, **before** `placeArea`, whose unconditional `state.forget()` rewrites every row, so no forget was added.
`rowViewAt` and `RowView` did not change. The author cell now has the class `row__author`. In `renderer.css`: the token
`--text-muted` and one rule, `.row--muted .row__subject, .row--muted .row__date, .row--muted .row__author, .row--muted
.row__hash { color: var(--text-muted); }` (specificity 0,2,0, which beats `.row__hash`).

**The cost.** The walk runs when a page is shown or the options change, and only while *Mute Non-Ancestors of HEAD* is on
and the page can prove the answer; otherwise `ancestors` is `null` and a row written reads one flag. Nothing is added per
frame. Stated from the code, **not timed**: no wall-clock claim is made here.

### The drawing (`src/ui/geometry.ts`, `src/ui/palette.ts`, `src/ui/graph-canvas.ts`)

`GraphLook.uncommittedAtHead: boolean`, set by `lookOf` from `uncommittedChanges === 'checked-out-commit'`
(`DEFAULT_LOOK` false). `CHECKED_OUT_RING_RADIUS = VERTEX_RADIUS + 1`. `paintVertex(context, rows, row, top, shown, look,
hovered = false)` asks `isRing` (a stash always; under the default drawing the uncommitted row; under the second HEAD's
row while the uncommitted row is `shown`) and `radiusOf` (hovered 5, HEAD's ring 4.5, otherwise 3.5). Complexities:
`paintVertex` 5, `isRing` 5, `radiusOf` 5, `paintGraph` 8 (9 at Base, by the task's reading). `paintHoveredVertex` passes the same, so a hovered
HEAD under the second drawing is a ring at the hovered radius. The four sentences of `graph-canvas.ts` that the change
made false were corrected in the same commit.

**The dots.** Every grey piece of the uncommitted row's line (its own segment, the lane's segments on the rows it crosses,
the same across an open area, and HEAD's arrival half) is stroked by `strokePath(context, dotted)` with
`setLineDash(UNCOMMITTED_DOTS)`, `lineDashOffset = UNCOMMITTED_DOTS_PHASE`, and **`setLineDash([])` straight after**, because
the context keeps a dash once set and the rings, the other lanes' lines and the hovered vertex are stroked after.
`UNCOMMITTED_DOTS = [0, 4]` is a zero-length dash every 4 pixels, which the round line cap makes a dot of the line's
width (1.6): *dots, not dashes*. 4 divides the row's height, 24, and half of it, 12, so a row's piece continues the
row above's. `UNCOMMITTED_DOTS_PHASE = 3.5` is a constant, so each stroke's dots are fixed to the stroke's start, which is
a point fixed to its row (a through line at the row's top, the uncommitted row's own piece at its centre, the arrival half
at HEAD's row top) and moves with the scroll exactly as the row does. **This differs from the task's example of an offset
of 0, for a measured reason**: at phase 0 each dot's centre lies on the line between two pixel rows, and the lane's
centre is on the line between two pixel columns, so a dot is spread over four pixels; read back on `stashes`, lane 0's
pixels either side of the lane read at an alpha of **109 or 110** in the pixel rows a dot fell in, which the case's
threshold of 128 does not call inked. With phase 3.5 the same dots read at **181** (and 178 in the other column) in one pixel row,
with **19** in the rows beside. The screenshots below show them as dots, evenly spaced. The gap across an open details
area is not a multiple of 4, so past an open area the phase differs; the pattern is still fixed to the content.

### The controls (`src/ui/muting-controls.ts`)

`mountMutingControls(state: MutingState): MutingControls`, with `MutingState { options: GraphOptions; readonly listener:
(options: GraphOptions) => void }` and `MutingControls { elements: readonly HTMLElement[]; show: (options: GraphOptions)
=> void }`. The list and the two checkboxes are disabled until `show`, report the whole options record, and are appended
after `look.elements`, so every control placed before keeps its place in the Tab order and the new ones are three Tab
stops after *Reset Colours*. The builders are written in the module (not shared with `look-controls.ts` and
`graph-options.ts`, which are outside the lane): the list carries S07's wide classes, and each checkbox is a direct child
of the panel so that `.graph-options__panel > .bar__label` keeps its label on one line. The longest new label,
*Mute Non-Ancestors of HEAD*, is 26 characters; the longest before, *Include Commits Mentioned by Reflogs*, is 36 (the task's count).

**A deviation from the task's shape, and why:** the task asks for `mount…(get, set)`, as `look-controls.ts` is. The
panel's `mountGraphOptions` was at 45 lines at Base (measured with `max-lines-per-function` at 1 over Base's file) and the lint rule `max-lines-per-function` allows 50; the call with two
closures over the panel's state made it 53, and a one-line closure `(options) => state.listener((state.options =
options))` is refused by `no-confusing-void-expression`. So the module takes the panel's state, which `mountGraphOptions`
already holds, and builds the two closures itself: the call there is one line.

## What was measured, and how

All on the development machine, shared with other projects' agents, on 2026-12-10; none of it is a wall-clock reading.

- **Nothing differs under the defaults.** `out/equal.mjs` (scratch, not committed) launched the built application
  with `--disable-gpu` under default options on the shared `stashes` and `chaos` fixtures, and read the graph canvas back
  at the top, at 1000 and 4800 pixels of scroll, hovering the vertex of row 1 (a stash) and the point of row 3; **ten
  readings per tree, each SHA-256 of the whole canvas taken when four readings in a row agreed, identical at Base
  (`a138a3d`, a `git archive` in a scratch copy with this worktree's `node_modules` linked, removed afterwards) and at
  the head.** The golden images (`test/e2e/golden/`) are untouched (`git diff --stat a138a3d..HEAD -- test/e2e/golden`
  prints nothing); the audit names the continuous-integration run that held them.
- **The panel at the window minimum.** At 720 by 420 (an inner size of 704 by 355), the panel's box, `scrollWidth` and
  `clientWidth`, read by one script (`out/panel.mjs`) at Base and at the head: **x 234.22, y 39, width 329.81, height 299,
  scrollWidth 313, clientWidth 313 at both**; the panel's `scrollHeight` goes from 560 to 672, which is what the three
  new controls add, and it scrolls as it did. No sideways scroll of the document at either. The case *at the window
  minimum the three new controls lie inside the panel and the window* reads the same box and asserts, with Tab from
  *Reset Colours* through the three new controls, that the panel lies inside the window, that nothing scrolls sideways,
  that `scrollWidth <= clientWidth`, and that the focused control lies inside the panel's client area.
- **The sizes** of the production build, in bytes (`npm run gates:size`, the byte length of each file under
  `reports/size/production/`, read the same way at both): `main.cjs` 17160 to 17623, `renderer.js` 73662 to 76539,
  `renderer.css` 22526 to 22705; `repository.cjs` (55699), `preload.cjs` (1750), `index.html` and `icon.png` did not move.
  The budgets moved once, in one commit, as `comment-e01-m02-s06` of `size-budget.json` says.
- **`chaos`, over its first 300 commits,** against git (`git rev-list HEAD`, `git rev-list --parents -n 1 <hash>`,
  `git stash list`): the merge rule alone, 300 rows compared (the uncommitted row apart), **40 muted, 40 of them merges,
  2 stashes, none muted**; the non-ancestor rule alone, 300 rows compared, **297 muted, which is every commit that is
  neither HEAD nor a stash (300 less 1 less 2)**. Every muted row matched git and every unmuted row matched git.
- **The dots are fixed to the content.** On `chaos`, at a device pixel ratio of 1 (read from the page), lane 0's column was
  read at scroll 0 and at **scroll 10 pixels, which is not a multiple of the dash period 4** and is a whole number of
  device pixels at ratio 1; 641 device pixels over rows 1 to 27 were compared as inked or clear (alpha above 128), shifted
  by the scroll, **all agreed, 160 of them inked**.
- **The solid line under the default** was read at 35 pixel rows between the uncommitted ring and HEAD's dot on `stashes`,
  every one inked and within 2 of `#808080`.

### What the chaos case did not exercise

HEAD on `chaos` is at commit index 114 of the first page's 300, and **it reaches only itself within that page**: its
ancestors lie deeper (`git rev-list HEAD` is 1331 commits; `--first-parent` 147; read by `out/dump.mjs` and `git`, 2026-12-10).
So a mutant of `headAncestorMarks` that follows only first parents leaves the *chaos* comparison green: the planted probe
of the task stayed green, and the reason is this. The guarantee that every parent is followed is held instead by two
cases: the unit case *follows a merge's second parent*, and the end-to-end case *a commit HEAD reaches only through the
later parent of a merge is not muted* on S08's `mergeCopy()` (`x` and `y` are reached through the merge's second parent
alone; the probe goes red there, with `Expected - 1, Received + 4`).

## What was looked at

Each screenshot was taken from the built application under `out/shots/` (not committed) and looked at one by one; this is
what was seen, and what was not.

- Seen: `stashes`, default drawing, light and dark, enlarged: a hollow grey ring on the top row, a solid grey line, HEAD
  a filled blue dot, the stash rings unchanged.
- Seen: `stashes`, second drawing, light and dark: the top row a small filled grey dot, the line below it **dots, evenly
  spaced, not dashes**, HEAD a larger hollow ring in its lane's colour with nothing inside it, the stash ring beside it as
  before.
- Seen: `stashes`, second drawing, HEAD hovered, dark: the ring at the hovered size, clear inside, with the box beside it.
- Seen: `stashes` with *Mute Non-Ancestors of HEAD*, light and dark: the row *on gone* has its description, date, author and
  hash in one grey, the graph and the other rows untouched; the two stash rows are in normal text.
- Seen: the same, with the pointer on the muted row (light) and with its details open (dark): legible, and **dim on the
  open row in the dark scheme** (`#6b6b6b` on the open row's `#2d3340`); that is the grey chosen by the task, whose
  contrast was not measured.
- Seen: `chaos`, second drawing with both muting rules on, dark, full window: muted rows' four cells grey while their labels
  keep their colours, the stash row `On main: work on the trunk` in normal text.
- Seen: `chaos`, second drawing, light, at scroll 0 and at scroll 10: the dotted grey line looks the same, dots in the
  same places relative to the rows.
- **Not seen** (taken, not looked at): the second drawing hovered in the light scheme, the muted row open in the light
  scheme, the muted row hovered in the dark scheme, the full-window shots of both drawings, and the `chaos` zooms in the dark
  scheme.
- **Not observed in the reference, and so not compared:** the dot spacing, the ring's exact size, the muted grey, the
  look under an open area.
