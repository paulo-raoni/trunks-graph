# E04-M02-S05 · The diff view

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S05 the diff view

A click on a changed file in the Commit Details View shows that file's diff over the commit list: added and removed
lines coloured, the line numbers of both sides, one file at a time, closed with Escape. The view is this application's
own; Git Graph 1.30.0 shows a diff in the editor that hosts it, so there was nothing of it to observe.

Every measurement below was taken by this slice on 2026-12-02 in the project's Electron, on the development machine, on
the `details` fixture and on replies the cases hand to a second mounted view, unless it names another author.

## What is observed and what is a choice

- **Observed** (the orchestrator's observation pass of 2026-10-25, Git Graph 1.30.0, through clicks alone; recorded in the
  task, not run again here): one click on a file opened its diff, for a modified, an added, a deleted, a renamed, an
  uncommitted and a stash's untracked file; each next click replaced the diff shown, and the details stayed open on the
  same commit. **One click on another file replacing the diff, with the details still open, matches the observed
  reference.**
- **Choices of this project, not observed:** the whole row takes the click but for its action buttons; a binary file, a
  file whose type changed and a submodule open the view too; every wording, the view's look, where it sits, the keys.
- **Not built:** the eye mark on the file viewed last (Code Review, E04-M04), and the words "Click to View Diff" in a
  file's hover text (`fileRowsOf` is outside this boundary and `changed-files.spec.ts` holds the tooltip letter for
  letter).

## The rules

`src/contracts/diff-rows.ts`, exported from `src/contracts/index.ts`, under unit tests and the mutation gate:
`fileDiffRequestFor`, `diffRowsOf` (a hunk row spelt `@@ -a,b +c,d @@`, numbers counted from each hunk's own starts),
`diffNotesOf` (binary alone; no line changed; each missing final line feed; truncation naming
`FILE_DIFF_LINE_LIMIT` and `FILE_DIFF_BYTE_LIMIT`), `diffTitleOf` (the path, or `<oldPath> → <path>`) and
`placeInForce`. The last two are pure decisions the task allowed; they are here, not in `src/ui/`, so that the mutation
gate reads them. Stryker over `diff-rows.ts` alone: 60 mutants, all killed, none survived, none timed out.

## Where the view sits

One element for each mounted view, built with the graph view, after `.graph__scroll` inside `.graph` with `z-index: 1`.
While it is shown the details area is **drawn docked**, whatever place was chosen; `placeInForce(chosen, diffShown)` is the
one function that says the place in force, and `placeArea`, `gapRow`, `keepInView`, `setPlace` and the height drag read it.
`state.place`, the menu's selected entry, `optionsOf` and the bridge's options keep the chosen place. A place chosen from
the menu while a diff is shown changes nothing on screen until the view closes.

- **The area is moved with `moveBefore`, not `append`.** Measured in the built application: the files pane's
  scroll (300) and the info pane's (200) read 300 and 200 after the area changed home at the opening, after a click on
  another file, at the close and at a change of place from the menu. (The task's second critic measured `append` to reset
  a moved scroller to 0.) A view mounted into a root outside the document has a disconnected node, where `moveBefore`
  throws, so `moveArea` appends there and keeps nothing.
- **The pane's rows after a move** are drawn for the offset the pane has: the offset is kept, and a size change reaches
  the pane's own `ResizeObserver`.
- **The clicked row after the click:** the pane keeps its `scrollTop`, and the clicked row stays in the pane. The area
  moves from under its row to the foot of the view, so the row is not at the same screen point when the place chosen was
  inline; that point cannot be kept, and no case holds it.
- **Stacking.** The list head (1) is under the view (`elementFromPoint` at the head's centre is inside `.diff`); the
  Branches list's options (2) are over it (`elementFromPoint` at each option's centre is that option). With no `z-index`
  the head shows through, and with the view's value raised to 2 it ties with the Branches list: both probes are in the
  audit. The opening notice (3) and the files menu (10) were not run against the view.
- **The least room.** A panel dragged to its room leaves 96 px above it (4 list rows of 24). The head is one list row
  (24 px), the body has `min-height` of three diff rows (54 px), and the notes take what is left and scroll. Measured with
  three notes: view 96 px, head 24, body at least 53 px client height, notes scrolling. The diff can be given more room by
  dragging the panel's top edge, which sizes it as a docked panel's is.

## What the view draws

Head (the path or the pair, and a `Close` button), the notes (hidden when none), and a body that scrolls. Built from
elements and `textContent`; a path and a line holding `<img src=x onerror=…>` and `&amp;` are drawn as written and add no
element.

- **Rows.** One line, fixed height 18 px, four cells: old number, new number, sign, text; `white-space: pre`, monospace
  of the system, `tab-size: 4`, selectable. A fixed pool of `ceil(height / 18) + 12` elements, moved and rewritten in
  place on the body's own scroll; one frame for a burst; reads before writes; no timer.
- **Width without an element per line.** The spacer holds one zero-height element, the sizer, carrying the text of the
  line an estimate finds widest (a tab to the next stop of four, East Asian and emoji characters two columns); the
  spacer is as wide as it and every row as wide as the spacer. Measured: a 3 000-character line gives a spacer of 19 892 px
  and its text ends exactly at the spacer's edge; scrolled fully right, its end is at 1 249 px against the body's 1 264
  (the vertical scrollbar's 15 px). A 360-character CJK line is 4 298 px wide, under its estimate; tabs are four columns.
- **A trailing carriage return and control characters.** Measured on one reply holding a line ending in `\r`, one with
  U+0001, U+0008, U+007F, U+200B, U+0085 and U+2028, one with U+0000, and emoji: every visible row was 18 px high, the
  carriage return added no width (`ends with cr\r` is 86 px, as its 12 visible characters), and no row broke or grew.
  The row also clips (`overflow: hidden`), so a character this run did not meet cannot make a taller row.
- **Colours.** Added and removed rows are `color-mix` of `--added` and `--deleted` at 16 % over `--surface`; a hunk row
  is `--raised` with secondary text; the sign column says it too. Contrast of a row's text over its composited background,
  from `getComputedStyle` on 2026-12-02 (`color(srgb …)` backgrounds are opaque; the context row's background is
  transparent and composited over the view's `--surface`), by the WCAG relative-luminance formula
  `(L1 + 0.05) / (L2 + 0.05)`, with `L = 0.2126 R + 0.7152 G + 0.0722 B` over linearised channels: light, context 16.48,
  added 13.25, removed 12.73 (hunk 6.03); dark, context 13.45, added 9.71, removed 10.32 (hunk 5.79). None is under 4.5.

## Asking, answering, closing

The view opens at once with the head and `Loading…`. Each opening is a number; a reply draws only when it is the current
one and the view is open, so the first file's reply after a second click, a reply after the view was closed (also when
another file was opened meanwhile) and a reply to a view closed before it arrived draw nothing and open nothing. A
`Cancelled` failure closes the view; any other failure, a rejection among them, shows its message in place of the body.
The refusal of an edited move (an uncommitted `x` moved to `x/a.txt`, the move staged, the new file edited unstaged) is
such a failure: the case builds that repository, holds that the list pairs it as `Renamed (x → x/a.txt)`, and holds the
head `x → x/a.txt`, the message letter for letter, and the view open.

The view closes on Escape and on its own button (the details stay open, the area back under its row at its height,
its row in view by `keepInView`), and with its details: the area's button, another row opened, `keepDetails` for a page
without the row (the place that calls nothing of the pane), another repository, a `Cancelled` reply, and any `show` or
`clear` of the files pane (`on.reset`), which covers a Refresh's re-read. A click on a file replaces the diff; a folder
click and a change of view or option leave it. Escape closes one thing: the files menu, then the view, then the details;
the Branches list's own Escape still comes first.

**Keys, measured** on a diff of 200 lines (the body's height was not recorded): Arrow Down 40 px each; Page Down 366 and 366 px
(446 then 812); End to 3 199 (the end); Page Up 366; Arrow Up 40; Home to 0, all by the browser, the body having the focus
(`tabindex`, focused at each opening with `preventScroll`). After a click on another file's row the body has the
focus. Ctrl and Shift with the arrows moved no row; `keys.ts` leaves every arrow to the browser while a diff is shown, and
still gives them to an open files menu first.

## What it costs

Case `diff-view-cost.spec.ts`: the live row elements equal the pool's bound for a reply of 100 lines and for one of
5 000 lines in 5 000 hunks (10 000 rows); a burst of 25 scroll events registered 1 frame and ran 1; idle for two seconds
with a diff shown, and again with it closed, no frame. **Reading, not a verdict** (the span from the reply handed, a task,
and two frames, in ms, five runs): 100 lines `25, 22, 19, 22, 32` and `39, 34, 22, 28, 23`; 10 000 rows `104, 96, 89, 98,
67` and `123, 94, 86, 106, 97`. The first set was taken on 2026-12-02 with the load not sampled. The second set, `diff-view-cost.spec.ts` run alone on
2026-12-02 from 22:59:03 to 22:59:23 (local time), is qualified: 100 lines `38, 37, 33, 33, 22`, 10 000 rows `113, 99, 88,
75, 81`. The load was sampled every 2 to 3 seconds by a PowerShell script (`Win32_PerfFormattedData_PerfOS_Processor`
for the whole machine), starting 70 seconds before the run. The run's own share was counted as the processor time of
the processes whose command line holds the spec's name and of their descendants, each matched by process id and start
time (within one second, because the two APIs round the start differently), and subtracted. The share of everything
else was 54.0 % on average over the minute before the run (23 samples, the largest 100 %) and 77.1 % on average during it (6 samples,
the largest 95.9 %). **The machine was not free by `AGENTS.md` §11's measure** (under 40 % on average and no sample over 75 %), so
these readings are recorded and are not a verdict; the lane adds no budget. The sampler's own use is inside the "everything
else" figure.

## Stacking

The view is at `z-index: 1`; the list's head and the Branches list are at 2, the opening notice at 3 and the files menu at
10. Probes, each one run of the stacking cases against a rebuilt application on 2026-12-02: the view at 2 and at 4 turns
`the list head is under the view and the Branches list over it` red and leaves the two cases of `diff-view-over.spec.ts`
green; the view at 11 turns the options-menu case and the Branches case red; the notice's own `z-index` set to -1 turns the
opening-notice case red. **The view at 4 does not turn the opening-notice case red**, measured: the reason is an inference, not measured: the
stage is likely a stacking context of its own, in which case the view's number does not reach the notice. The
files menu of a file's row never reaches the view: measured on 2026-12-02 in a window held at its least height (355 pixels of
page, with the panel dragged to its least), that menu is 73 pixels tall and starts at 278 where the view ends at 235, so a
view above 10 would show nothing there. The options menu is the same element and does reach it, and its case holds that it does
(the menu's top above the view's foot) before it holds each line's hit.

## What was looked at, and what was seen

The built application on a repository the review made of three files in one commit, 2026-12-02, in the light and in the dark
scheme, screenshots taken outside the worktree and deleted. A truncated diff (7 000 added lines in one file): the head, a
note saying the diff stops at 5 000 lines or 1 048 576 bytes, one hunk row `@@ -0,0 +1,5000 @@` and the rows under it; the
note is a line of its own above the hunk and is not coloured as a row. A line of 3 400 characters among two short ones: it is
cut at the window's edge and scrolls to the right under a horizontal scrollbar, the added tint covering the visible width of
every row. A file with tabs, a Japanese line and a column of tab-separated words: each tab is four columns, the Japanese
line is two columns a character and stays one row. The light scheme was drawn from a diff with its rows, not from the
loading state, and its added rows read as a pale green over white. Nothing was changed after seeing them. Not looked at:
the failure's message as a person meets it (only held by text and visibility in `diff-view-closing.spec.ts`), the view
with the panel docked and a truncated diff, and the scrolled-right end of the long line (measured above, not looked at in
this pass).

## Making room under the line limit

`renderer.ts` ends at 300, `graph-table.ts` was brought under it by moving `watchPixelRatio` to `src/ui/pixel-ratio.ts`
(a whole concept, nothing joined or dropped). The listening for the files pane and the close button, and the opening,
live in `src/ui/diff-open.ts`; the element and its pool in `src/ui/diff-body.ts`. `PanelParts` gained `diff`,
`PanelState` gained `diffShown`, `keepDetails` takes the parts.

## Sizes

`renderer.js` 46 639 → 51 959 (+5 320), `renderer.css` 14 237 → 16 776 (+2 539), by `npm run gates:size` at Base
and at head; the budgets moved by exactly that and the total by the sum (`comment-e04-m02-s05` of
`scripts/gates/size-budget.json` has the per-module bytes). `repository.cjs` reads 3 bytes more (48 680 against 48 677)
inside its budget: identifier renames of the minifier, no source of it differs from Base.

## What the runner showed the end-to-end cases

Continuous integration (Windows, `npm run gates:e2e`) failed this lane's cases on four heads, where the cases passed on
the development machine. Measured on 2026-12-03 from the runner's own logs and from probes pushed to a branch of this
lane (deleted since): in `diff-view.spec.ts`, `diff-view-over.spec.ts` and `diff-view-closing.spec.ts` the first click on a
name below the first row, right after the list view was chosen, timed out after 30 seconds with Playwright's "element is
not visible", on the same element that a sampler in the page, run every frame for four seconds, read as `visible`, with a
box of 89 by 16 pixels, `checkVisibility()` true and the stage not inert (five runs, two to seven cases each). The
window there is 1008 by 655 pixels. A click by the name's box instead landed on the row in seven of the eight cases and on
nothing in one. The cause was not found by those probes. **Inference, not observed:** the files pane draws its rows one frame
after a change and the click met rows of the view before. `changed-files.spec.ts` waits two frames for that, and the three
cases now do too, before each click. Whether that is the cause is read from the run of the head that carries it.
