# E01-M05-S02 · The diff beside the graph

**Milestone:** E01-M05 · Graph in view
**Lane:** `feat/e01-m05-s02-diff-beside-the-graph`

A file's diff opens beside the graph instead of over it. The Graph column and the open commit's row stay on screen and
in use, and a labelled button leads back. None of this was observed in the reference extension, which shows a diff in
the editor that hosts it: every behaviour here is this project's choice.

## What was built

- **Where the view sits** (`.diff`, `src/ui/renderer.css`). It starts at `--graph-width` and ends at the table's right
  edge and the docked panel's top. It is never narrower than 480 pixels, its separating line included: where the column
  would leave less, it starts further left, over the column's right part. It is one CSS expression, and no script
  measures anything. The window's least width is 720 (`src/app/window.ts`), so the floor of 0 needs no case.
- **The open row is brought into view** when the diff opens (`openDiff`, `src/ui/diff-open.ts`), by the same
  `keepInView` that closing uses. A second file and another encoding do not run it, and nothing else brings the row
  back while the diff is shown. Closing the diff does.
- **A click on the open commit's row closes the diff and keeps the details** (`toggleDetails`,
  `src/ui/details-panel.ts`), and so does the view's public `toggleDetails`. With no diff shown it closes the details,
  as before. Another row opens that commit and closes the diff, as before. A files menu that is open closes with the
  click, by the listener it already had.
- **The way back** is the head's first element: `← Back to graph` with an `Esc` hint, drawn as the window's buttons
  are, named `Back to graph`, with the tooltip `Back to graph (Esc)`. It keeps the class `diff__close`. It never
  shrinks. The encoding select gives up width first, down to 8em, and then the path, by its ellipsis.
- **Keys are unchanged.** Escape closes a menu, then the diff, then the details. With the focus in the encoding select
  it does nothing, because a form control's keys are its own (`isField`, `src/ui/keys.ts`, read in the code). The
  arrows never move to another commit while a diff is shown; they are left to the browser.

## What is accepted

- The list's scroll bar is under the diff.
- Load More Commits is cut by the diff where the Graph column is narrower than the button. On the `large` fixture, with
  a column of 64 pixels, a click on its visible part loaded the next page and the diff stayed shown.
- The vertex tooltip is drawn over the diff.
- Where the 480 rule applies, the fade of a cut graph (S01) is under the diff and the separating line is the edge.
- The Graph column's own divider is left as it is. Its left half is hit in the head and its right half is under the
  diff. Where the 480 rule applies the diff covers it (from the stylesheet, not exercised).

## What was measured, and how

In the built application on a Linux container under Xvfb. The cases are in `test/e2e/diff-view-beside.spec.ts`; they
compute from measured boxes.

- On `chaos` at a window of 1280 by 800 the table is 1280 pixels wide, the Graph column 581 and the diff 699. At 720
  wide the column is 320 and the diff 480. On `details` the column is 64 and the diff 1216, or 656.
- The head at a diff of 480: the button is 146 pixels, and as a longer title was written into the head the select
  went from 220 to 96, after which the title stayed at 213.
- With `left: 0` put back, the three cases that scroll the list beside the diff stayed green as first written: the
  wheel over the covered column still moved the list. They now ask what is hit at that point, and go red.

## What was seen

The application was run on `details` and `chaos`, light and dark (chosen with the Theme control, the page's background
read before each shot), at 1280 by 800 and 720 by 420, with the details chosen inline and docked, and the screenshots
were looked at and not kept. The graph stays beside the diff with the open row's band in it, and the panel is the same
under a diff whichever place was chosen. At 720 by 420 the diff has about three rows of body on `details`. The button
shows a focus ring in both themes and no change on hover, like the window's other buttons. `chaos` with no diff,
scrolled to lanes past the column's edge, shows S01's fade against the dark surface as well as the light one.

## Not done

A divider between the diff and the graph, moving through commits by keys while a diff is shown, and showing
Description beside the diff.
