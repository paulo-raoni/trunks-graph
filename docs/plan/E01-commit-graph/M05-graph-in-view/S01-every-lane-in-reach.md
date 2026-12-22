# E01-M05-S01 · Every lane in reach

**Milestone:** E01-M05 · Graph in view
**Lane:** `feat/e01-m05-s01-every-lane-in-reach`

The Graph column is no longer cut at 320 pixels. It takes the width its lanes need while the window has the room, a
person can drag it as far as the window allows and give it back to automatic, and a graph still wider than its column
fades at the column's edge and says so. With a page whose lanes fit in what v0.8.0 gave, nothing is drawn differently.

## What was built

- **The lanes' width has no cap.** `graphColumnWidth(maxLane)` (`src/ui/geometry.ts`) is `2 x 12 + maxLane x 14`, at
  least 64. `MAX_GRAPH_WIDTH` is gone.
- **Aligned labels keep their cap for the labels only.** `graphWidthOf` (`src/ui/aligned-labels.ts`) returns the greater
  of the lanes' width and the labels' width capped at 480 (`MAX_ALIGNED_WIDTH`). A plain minimum with 480 would cut
  the lanes the moment a page needs more than 480.
- **The automatic width is a rule of the contracts ring** (`automaticGraphWidth`, `src/contracts/column-widths.ts`):
  `min(needed, max(floor, available - the shown text columns' wanted widths - 320))`, with `floor` 320, or 480 under the
  aligned value. The floors are what the column could reach at v0.8.0, so no table is given a narrower Graph column than
  it had, and a page whose need is within its floor is drawn as at Base. A table not measured (`available` not above 0)
  is unlimited in the function, and the window never draws that: `sizeColumns` (`src/ui/column-header.ts`) reads the
  scrolling element's `clientWidth` once, when a page is shown and the width is still 0, before the widths are written.
  The result goes through `drawnWidths`, which is unchanged.
- **While the width is automatic and the graph is still cut, resizing or hiding a text column gives or takes its room
  from Graph, with Description held at 320.** This is intended. With a kept width, Description absorbs it as before and
  the text columns give up width first (`drawnWidths`). The head's header comment says both.
- **How far a drag goes** (`graphDragCeiling`): the table's width, less 160 for Description and 40 for each shown text
  column, not under 64 and not over `MAX_GRAPH_COLUMN_WIDTH`. The drag of the Graph divider starts from the width the
  column is drawn at. A press that moves the pointer by nothing changes nothing: an automatic width stays automatic and
  a kept one stays kept. The other dividers stop at 600.
- **What may be kept**: a `graphWidth` from 64 to `MAX_GRAPH_COLUMN_WIDTH`, 10 000, a sanity bound on a file and not a
  design limit. The text columns keep 600. Records of v0.8.0 read unchanged.
- **Back to automatic** (issue #92): a double-click on the Graph divider, and a menu entry *Automatic Graph Width*,
  after Commit and before the *Commit Order* heading, marked while the width is automatic. Both report
  `graphWidth: null` through `state.chosen`. Choosing it while automatic, or a double-click on it, reports nothing. A
  double-click on another divider does nothing.
- **A cut graph says so.** While the column is drawn narrower than `graphColumnWidth(maxLane)`, the view carries
  `graph--cut`, the canvas is masked by a gradient over its last 24 pixels, and the Graph heading's `title` reads *Some
  branches are cut off. Drag the edge or widen the window to see more.* Otherwise there is no title. The class and the
  title are written in `writeColumns`, where the widths are, never per frame.

## What was measured, and how

Every figure below was read in the built application on this Linux container under Xvfb, the table being 1265 pixels
wide at a window of 1280 by 800 (`clientWidth` of the scrolling element, read by the cases, which compute what they
expect from the measured width and write none down). The Windows run in continuous integration decides what holds there.

- **`chaos` at 1280 by 800**: the first page is 75 lanes wide (`maxLane` 74, read by the orchestrator on 2026-12-21),
  needing 1060 pixels. The automatic Graph width is 581 (1265 - 364 - 320), Description 320, Date 132, Author 148,
  Commit 84. Under the aligned value it is 581 too, because the floor of 480 is below it. At 720 by 420 it is 320 under
  Normal (Description 162), and 425 under the aligned value with the three text columns at 40 and Description at 160, as at
  Base (the rule's floor, then `drawnWidths`).
- **`chaos` at 1900 by 1000**: the automatic width is 1060, Description 461, and the graph is not cut.
- **The first width written** for `chaos` was read by an observer on the view's style from the moment the view existed:
  596 pixels, then 581. The first is the rule for the table before its spacer is sized, which has no scroll bar yet (15
  pixels wider than the settled table); the second is the settled one. 1060, the unlimited width, was never written.
  Without the one-time read of `clientWidth` the case goes red (probe below).
- **A drag past 600**: from 581, a drag of +2000 stops where `drawnWidths(available, graphDragCeiling(...))` says, which
  the case computes. At a table of 1265 the ceiling is 985 and the drawn width 974: `drawnWidths` shares the text
  columns' shrinkage by one factor (the task's critic measured the same 974; this lane's case reads it from the function,
  not from a number). A further drag changes nothing. A drag to 100 draws a column of 100, cut, with the title.
- **Kept over 600 and restart**: on the small `details` fixture a drag of +700 is kept as 764 and found again after a
  restart in the same profile, in the record on disk and in the drawn widths.
- **The double-click and the menu entry** each bring the width back to the automatic one of the same window, the entry
  is marked exactly while the width is automatic, and a press without movement changes nothing, automatic or kept.
- **What the fade costs on a scroll.** Six alternating readings each side (Base first, each a fresh
  launch; `chaos`, 1280 by 800, 900 frames of `scrollTop += 41` read through `requestAnimationFrame`, the first 30
  discarded): the median, the 95th percentile and the worst frame at Base were 16.70, 16.70 or 16.80, and 16.80 ms in
  every reading, and at the head 16.70, 16.70 or 16.80, and 16.80 ms in every reading, with the head's column 581 pixels
  wide and masked and Base's 320 pixels. That is the display's 60 Hz interval at both, so on this machine the frame
  cadence cannot see a cost under about a frame; it shows no cost, and does not show that there is none. The mask was kept
  and no overlay element was built. The budgets' fixture is one lane wide and is never cut, so the budgets cannot see this
  cost either. (Method: a temporary case, not committed, launched `.` in a scratch copy of Base 8da8713 made with `git
  archive` and in the lane's worktree, alternately.)

## What was seen

The application was run on `chaos` at 1280 by 800 and at 1900 by 1000, and on the small `details` repository, and
screenshots were looked at and not kept: the automatic width (the lanes of the first screen whole, none cut at 1900); the
list scrolled to rows whose lanes reach past the column's edge (they fade out at the edge); the column dragged to its limit
(Description, Date, Author and Commit squeezed to their floors, the lanes whole); the column at 100 pixels (lanes past
100 cut and faded); a commit's details open inline (its first track is the Graph width, the files pane on the right);
the aligned labels (the labels in the Graph column beside their lanes); and the small repository, whose Graph column
is the 64 it had at Base. **The dark theme was not seen**: the screenshots labelled dark, taken after setting the native
theme to dark, came out light, so the colour of the fade against the dark surface was not looked at. The mask changes only
alpha, so it does not depend on the theme's colours.

## Decisions, and what is not done

- **Aligned labels never widen the column past 480 on a page whose lanes need more.** The labels' room is capped at 480
  as before and the lanes decide the rest. A label longer than the room is still cut at the column's edge, as at Base.
- **Scrolling the graph sideways, narrower lanes, keyboard access to the dividers (issue #91) and the diff view (S02)** are
  not part of this lane.
- `src/core/layout/lane-layout.ts` still says in a comment that the column clips the graph at 320 pixels. That file is
  outside this lane's boundary; its comment is stale and is raised in the audit.
