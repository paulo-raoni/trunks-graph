# E01-M05 · Graph in view

**Epic:** E01 · The commit graph
**Base tag:** v0.8.0
**State:** delivered, promoted as v0.9.0

## Goal

On a repository with many branches side by side, every lane of the graph can be seen; and while a file's diff is
read, the graph stays on screen and the way back to it is plain. Both answer what the owner met on 2026-12-21, using
v0.8.0 on a real work repository. The milestone is promoted as **v0.9.0**.

Approved by the owner on 2026-12-21: "aprova os dois, E01-M05 primeiro".

## What the owner met, and what the code says

**A. Lanes cut off at the Graph column's right edge.** The owner's screenshot shows the lane lines running off the
right of the Graph column and disappearing under Description. Read by the orchestrator in the code on 2026-12-21, not
run:

- `graphColumnWidth` in `src/ui/geometry.ts` gives the column `2 × 12 + maxLane × 14` pixels, at most
  `MAX_GRAPH_WIDTH`, 320. A lane's centre is at `12 + lane × 14`, so lanes 0 to 21 are drawn whole and every lane from
  22 on is cut by the canvas. That cap is a choice of E01-M01-S05, written in the function's comment: past about twenty
  lanes the right-hand lanes are clipped rather than squeezing the text columns off the window.
- A width dragged on the Graph divider (E01-M02-S09) replaces it, up to `MAX_COLUMN_WIDTH`, 600, in
  `src/contracts/graph-options.ts`, which by the same arithmetic shows lanes 0 to 41.
- The dragged width is kept with the person's graph options. `test/e2e/columns.spec.ts` asserts across two launches of
  one profile that a dragged Commit width and a hidden Date are kept; the Graph width is a field of the same record and
  has no case of its own. Read, not run.
- Carried issues #90 (a width above 600 cannot be kept) and #92 (no way back to the automatic Graph width once dragged)
  are the same column.

**B. The diff covers the graph.** Clicking a changed file shows its diff over the whole list, down to the docked
details panel (`.diff` in `src/ui/renderer.css`: `top`, `left` and `right` at 0), so the graph is hidden while a file is
read. Escape already closes it (`escape` in `src/ui/keys.ts`), and so does a 22-pixel button marked `×` at the head's
right end; the owner had to discover the button and did not know Escape.

**The reference was not observed for B.** The reference extension shows a diff in the editor that hosts it, in an
editor group a setting chooses (`openNewTabEditorGroup`, `docs/PLAN.md` §2, *Not reproduced*, read from its Marketplace
page on 2026-09-11), so it has no view of its own to observe, as E04-M02-S05 recorded. That the graph stays visible
there is the owner's recollection and is not used as reference behaviour (`AGENTS.md` §1). B is designed from the
owner's need: see where the file's commit is in the graph while reading the file, and close the file obviously.

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | every lane in reach | 1 | The Graph column is as wide as its lanes need, giving up width only where the window is too narrow; a dragged width can reach the window's width and can be given back to automatic; and a graph still wider than its column says so at the column's edge. |
| S02 | the diff beside the graph | 2 | A file's diff opens beside the graph instead of over it: the Graph column and the commit's row stay visible and live, and the view's head has a labelled control that returns to the graph and names Escape. |

Scope and boundary of each slice live **only** in its task file (`AGENTS.md` §3). Both change how the list's width is
shared (`drawnWidths` in `src/contracts/column-widths.ts`, `src/ui/column-header.ts`, the stylesheet), so they run one
after another.

**Why one milestone, and why E01.** The two defects share files and must be designed together: a diff beside the
graph leaves the graph less room, exactly when S01 lets it ask for more. Two milestones would cost two reviews and two
promotions for one change of how the list is shared. Both are E01's: the outcome of each is that the graph can be
seen, and E01's inventory already promises that lines are not cropped (`docs/PLAN.md` §2, E01, *Drawing*). S02 moves
where E04-M02's diff view sits, which E01's epic leaves to E04; that one exception is recorded in E01's epic.

**The orchestrator's choices, for the owner to overrule:**

- **A, weighed:**
  - *Let the column grow to what the graph needs* (chosen), into the room the window has left. The automatic width
    stops where the shown text columns are at their own widths and Description at 320 pixels, and is never less than
    it was at v0.8.0, so a wide graph does not crush the text by itself. A person who drags the divider may go past
    that, under S09's rule, which shrinks the text columns first and keeps Description its 160 pixels. (Corrected on
    2026-12-21: the proposal said S09's rule shrinks Graph first; `drawnWidths` shrinks the text columns first.) On
    the `chaos` fixture, whose first page is 75 lanes wide (`maxLane` 74, read by the orchestrator in the built
    application that day), the graph needs 1060 pixels, so a window of 1280 still cuts it and a drag shows more.
  - *Narrow the lanes when there are many* (not chosen). It keeps the column small, but at a few pixels apart lanes
    and their colours stop being readable, and it only moves the limit.
  - *Raise or remove the drag cap* (chosen, as part of the first). A fixed 600 makes no sense once the column's own
    width can exceed it; the cap becomes the room the window has.
  - *Scroll the graph sideways on its own* (not built now). It is the only option that shows any number of lanes in
    any window, and the costliest: the canvas, the aligned labels and the vertex tooltip would all learn an offset.
    **Gate condition:** built only if, after S01, the owner's work repository still has lanes out of reach at the
    window size the owner uses, which the owner reports.
- **A, the edge mark.** Where lanes are still cut, the column's right edge fades, so a cut graph does not read as a
  whole one. How it looks is S01's task.
- **B, beside rather than over.** The diff takes the list's width to the right of the Graph column; the Graph column
  keeps drawing and scrolling, and the open commit's row is kept in view. Below a width the task sets, where the diff
  would be too narrow to read, the Graph column gives way to the diff and not the reverse. A divider between them, and
  keeping its place, are not built unless the task's measurement shows the split unreadable at the default window.
- **B, closing.** The `×` becomes a labelled button ("Back to graph", with Esc shown beside it); Escape keeps working as
  it does. Clicking another row of the graph while a diff is shown is S02's task to decide and write down.
- **B, the observation not made.** If the owner wants the reference's arrangement reproduced instead, it must be
  observed in the running extension first (`AGENTS.md` §1, §7), which this cloud session cannot do.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11.
`drawnWidths` and the graph options are in the contracts ring, under the mutation gate, so S01 runs the full tier.
The end-to-end suite, the golden images and the wall-clock budgets run in continuous integration on each lane
(`AGENTS.md` §11). Each slice adds a generated fixture or uses `chaos` with lanes past the old cap, and looks at the
result on screen (`AGENTS.md` §7, *Open the actual thing*). The milestone is reviewed once, at its end.

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.8.0 |
| reviewed commit | `db2b51497c0cdba9cdcdf9b39e015e1a22ae4692` (review round 01, `FAIL` on two end-to-end cases, repaired by FIX-01 and FIX-02) |
| review rounds | 1 |
| tasks | S01, S02, FIX-01, FIX-02 merged |
| tag created | v0.9.0 |
