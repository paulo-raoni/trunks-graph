# E01-M02-S09 · The columns

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s09-columns`

Every column of the table can now be resized by dragging the divider at its edge in the header. A right-click on the
header opens a menu that shows or hides Date, Author and Commit, and chooses the commit order (S05). The choices are
kept for the person and found again after a restart and in any repository. A narrow window keeps every shown column
inside it: the text columns give up width first, then Graph, and Description keeps 160 pixels while any of them can. With
the defaults, in a window wide enough for every column at its width, every cell box is what it was at Base: Date 132,
Author 148, Commit 84, Graph from `graphWidthOf`.

## What was observed of the reference, and what was not

The reference extension was not observed for any of these questions: its header needs a right-click and a drag, which the
orchestrator's screen tool cannot make in VS Code (task file, 2026-12-10). **R1 to R12 are all answered by the task's
fallbacks, which are this project's choices and not the reference's.** What the reference's Marketplace page states, read
by the orchestrator on 2026-12-10: each column can be resized; Date, Author and Commit can be shown or hidden; a setting
holds their default visibility and its example sets all three to true.

| | question | answer built, a fallback |
| --- | --- | --- |
| R1 | the header's menu | Date, Author, Commit, a shown one marked; then the heading *Commit Order* and its three values; the same menu from every heading |
| R2 | after a choice | it closes; any of the three can be hidden, all three included |
| R3 | defaults | all three shown |
| R4 | which dividers, what moves | Graph, Date, Author and Commit each have one at their own left edge; Description absorbs |
| R5 | pointer and hit area | `col-resize`, 6 pixels centred on the boundary, no line drawn |
| R6 | limits | floor 40 (Graph 64), ceiling 600, Description keeps 160 |
| R7, R8 | kept | widths and visibility kept for the person |
| R9 | narrow windows | the rule below |
| R10 | resize after a drag | the widths wanted are never changed by a window's size |
| R11 | a hidden column's room | Description takes it |
| R12 | double-click | nothing |

**Wording of the task, read as written and not as it reads at first.** The task says hiding a column leaves "the other
columns' boxes unmoved". That holds for Date. Description takes the hidden column's width, so a column between Description
and the hidden one moves right by that width and keeps its own, and a column after it does not move. `columns.spec.ts`
asserts that reading (hiding Author moves Date right by 148; hiding Commit moves Date by 84 and Author by 84).

## The decisions of the task, as this lane carried them out

Each is the task author's, for the orchestrator and the owner to overrule.

1. **Kept per person**, as seven fields of `GraphOptions` in S01's store. Widths and visibility change how rows already
   read are drawn, as S06's and S07's options do. The commit order stays in the repository's selection (S05); the menu
   only changes it.
2. **The rule is in the contracts ring**, `src/contracts/column-widths.ts`, which is mutation-tested; `src/ui/` measures,
   calls it and writes CSS variables.
3. **Under the defaults, in a wide window, every cell box and pixel is what it was at Base.** The golden images stay
   byte-identical.
4. **A hidden column keeps its cells** in every row and in the head, drawn at width 0 with no padding and `visibility:
   hidden`. Nothing is built or removed on a choice.
5. **One menu for the header**, a second `createFileMenu()` instance used as it is, its root given the class
   `graph__menu` in place of `files__menu` so that the specs that locate `.files__menu` bare still find one element.
6. **Nothing new in the Tab order**: the dividers and headings take no focus and the menu opens by a right-click.
   *Reaching the menu or a divider from the keyboard is not built*; carried finding.
7. **Choices from the header travel the panel's road**: a column choice reports a whole options record through
   `GraphOptionsControl.choose`, an order choice through `CommitWalkControl.orderGroup`, so the panel's controls show
   what the menu chose.
8. **A drag writes only CSS variables until it ends**: each move writes the variables and asks for one frame through
   `state.schedule`; the release reports the record once. No timer, and nothing when no divider is held
   (measured by `columns.spec.ts`, which reads a frame counter after moving the pointer across the head).
9. **Narrow widths are computed when the table's width changes**, in a `ResizeObserver` callback on `.graph__scroll`
   (its content box excludes the scroll bar), and when the options, the page's Graph width or a drag change; never in
   `paint`. The callback writes the variables and schedules a frame, and it does not call `state.flush`: on the first
   frame `paint` may read the canvas before the observer has run, and the frame the callback asks for reads the new
   width. Until the first measurement (`0`), `showPage` and `setOptions` write the wanted widths unchanged.

## What was built

In `src/contracts/graph-options.ts`: the fields `dateColumn`, `authorColumn`, `commitColumn: boolean` (default `true`),
`dateWidth`, `authorWidth`, `commitWidth: number` (132, 148, 84) and `graphWidth: number | null` (`null`: the width
`graphWidthOf` gives); `MIN_COLUMN_WIDTH` 40, `MAX_COLUMN_WIDTH` 600, `MIN_GRAPH_COLUMN_WIDTH` 64 (a copy of the private
`MIN_GRAPH_WIDTH` of `src/ui/geometry.ts`) and `isWidth(value: unknown, floor: number): value is number`, an integer from
`floor` to 600. The checks are `checkedShown`, `checkedWidths` joined by `checkedColumns`, joined to `checkedDrawing` by
`checkedLater`, because `checkedOptions` was at the complexity limit. A record kept before this lane reads each as its
default. The Graph column has no way back to automatic in this slice; carried finding.

In `src/contracts/column-widths.ts`: `type ColumnWidths = { readonly graph, description, date, author, commit: number }`,
`MIN_DESCRIPTION_WIDTH = 160`,
`drawnWidths(available: number, graph: number, options: GraphOptions): ColumnWidths` and
`draggedWidth(start: number, delta: number, floor: number, ceiling: number): number`. The module holds no top-level call
and `graph-options.ts` imports nothing from it, so it is in `renderer.js` only (`gates:size` confirms; the manifest lists
it there).

In `src/ui/column-header.ts`: `buildHead()`, `createHeadMenu()`, `writeColumns(view, state)`,
`watchWidth(parts, state)`, `listenHead(parts, state)` and the interfaces `ColumnState` and `ColumnParts`. The head's
cells carry `graph__heading--graph`, `--description`, `--date`, `--author`, `--commit`; the dividers are
`graph__divider graph__divider--graph|date|author|commit`, absolutely positioned children of the sticky head, with no
`z-index`. A hidden column is a class on `.graph`: `graph--no-date`, `graph--no-author`, `graph--no-commit`.

Wiring: `GraphTableView.onChooseOptions(listener)` and `addHeaderOptions(group)`, `GraphOptionsControl.choose(options)`,
`CommitWalkControl.orderGroup: OptionGroup` (title *Commit Order*), `PanelParts.headMenu` (so `keys.ts` closes it on
Escape before anything else and steps it with the arrows), two lines in `renderer.ts`. The CSS variables are
`--graph-width` (now the **drawn** Graph width, which the details area's first track and `.row__graph-labels` already
read), `--date-width`, `--author-width` and `--commit-width`, each with Base's literal as its fallback; Description is
`minmax(0, 1fr)`. `table-build.ts` lost `HEADINGS` and `buildHead`.

## The narrow rule and its values

`drawnWidths`, for a table `available` pixels wide whose Graph column wants `graph` (the kept width, or the page's):

- a hidden column is 0, and Description takes its room;
- when `graph` plus the shown text columns' wanted widths plus 160 fit in `available`, each is drawn as wanted and
  Description takes the rest;
- otherwise the shown text columns are scaled by one factor, `(available - graph - 160) / sum of wanted`, each floored
  to a whole number and raised to 40 if below; if the sum still does not fit, Graph gives up the excess, down to 64;
  Description takes the remainder. With no text column shown, Graph alone gives up what it must;
- only when every floor is met and the table is still too wide does Description go below 160. At the values above that is
  a table narrower than 64 + 3 x 40 + 160 = 344 pixels, unreachable at the minimum window of 720 (arithmetic, not
  tested end to end). `drawnWidths(100, 320, defaults)` is covered by a unit case.

The wanted widths are never changed by it. The values (40, 64, 160) are the task's; they are argued from the readings
below. At 720 by 420 under *Normal* on `chaos`, Description gets 162 pixels, where it had 16 at Base, and the three text
columns keep a width that shows a day and month ("3 Nov 202…"), an author's first name and a hash's start. Under the
aligned value the three text columns are at their floor, 40, and show "Da…", "Fi…" and a hash's first characters, and
Graph, 409, gives up the 71 pixels needed: a floor of 40 reads as a column that is there and is cut, which is what the
fallback asked for. Whether 40 should be wider is the owner's call.

## What was measured

Method, the same script at Base and at the lane head (an uncommitted Playwright spec in a scratch folder, not
committed): the application launched on the `chaos` fixture with 3000 commits, a profile of its own, the window set with
`BrowserWindow.setSize` and read 600 ms later; each heading's and the first row's cells' left edge and width, and
`.graph__scroll`'s `scrollWidth` and `clientWidth`. Base is `7c212f2`, measured in a scratch copy made with `git archive`.
One reading each; the machine was not sampled for load, and a layout width does not depend on it.

Columns as `left/width` of the head, which every row's cell matched at both commits in every reading:

| window, alignment | commit | Graph | Description | Date | Author | Commit | `scrollWidth` / `clientWidth` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1280 x 800, Normal | Base | 0/320 | 320/565 | 885/132 | 1017/148 | 1165/84 | 1249 / 1249 |
| 1280 x 800, Normal | head | 0/320 | 320/565 | 885/132 | 1017/148 | 1165/84 | 1249 / 1249 |
| 720 x 420, Normal | Base | 0/320 | 320/16 | 325/132 | 457/148 | 605/84 | 689 / 689 |
| 720 x 420, Normal | head | 0/320 | 320/162 | 482/75 | 557/84 | 641/48 | 689 / 689 |
| 1280 x 800, aligned | Base | 0/480 | 480/405 | 885/132 | 1017/148 | 1165/84 | 1249 / 1249 |
| 1280 x 800, aligned | head | 0/480 | 480/405 | 885/132 | 1017/148 | 1165/84 | 1249 / 1249 |
| 720 x 420, aligned | Base | 0/480 | 480/16 | 480/132 | 612/148 | 760/84 | **844** / 689 |
| 720 x 420, aligned | head | 0/409 | 409/160 | 569/40 | 609/40 | 649/40 | 689 / 689 |

At Base under the aligned value at 720 the rows were 844 pixels wide inside a 689 pixel element that hides its sideways
overflow: Date started at 480, over Description's 16 pixels, and Commit ended at 844, 155 pixels outside the view. That
replaces S07's single 16 pixel reading as the figure of record. The window's content width is 689 at 720 on the machine
the lane ran on, 31 pixels under the window's, by the frame and the scroll bar; it is a reading and may differ elsewhere.

`columns-chaos.spec.ts` prints every width it reads, and these were printed by its last full run: at 1280 x 800 under
*Normal* a drag of the Date divider by -40 and the Author divider by +40 gives Date 172 and Author 108, Description 565;
at 720 x 420 the same wanted widths are drawn as Date 98, Author 62, Commit 48, Description 161, and at 1280 x 800 again
as 172, 108, 84, 565, the wanted ones. After a drag of each floor, Graph 64, Date 40 and Commit 40.

## What was looked at

Eighteen screenshots of `chaos` were taken under `out/` (nine steps, light and dark) and not committed. **Looked at, one
by one:** in light, the menu open on the Date heading (three entries and the three orders, a bullet beside each shown
column and the chosen order, set over the Date and Author headings and rows, inside the window), Author hidden
(Description wider, Date and Commit in place, no gap or overlap), a drag of Date in progress (Date's left edge moved, head
and rows in step, no line drawn at the divider), 720 x 420 under *Normal* (every column inside the window; Description
cut to "Uncommitted chang…", Date "3 Nov 202…", Author "Fixture", Commit "9b…"), the same with an open details area (the
area's first track is the Graph column's width), and 720 x 420 under the aligned value (labels cut at the Graph column's
edge, the three text columns at 40, headings cut to "Da…", "Au…", "Co…"); in dark, the menu, a drag in progress and 720 x
420 under the aligned value, which read as their light twins. **Not looked at:** the default window in either scheme,
the drag ended, and the aligned value at 1280 x 800 in light; in dark, Author hidden, the drag ended, 720 x 420 under
*Normal*, the open details area and the aligned value at 1280 x 800. The small fixture was not photographed (its boxes
are asserted by `columns.spec.ts`), and the pointer's shape over a divider cannot be seen in a screenshot: the divider's
computed `cursor` is asserted `col-resize`.
