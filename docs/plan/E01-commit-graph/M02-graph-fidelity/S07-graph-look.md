# E01-M02-S07 · The graph's look

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s07-graph-look`

Until now the eight lane colours were a constant, every change of lane was a curve and every label sat before the
subject. This slice gives each a choice, kept for the person across restarts: a list *Graph Style* (*Rounded*,
*Angular*), a list *Reference Label Alignment* (three values) and the eight lane colours, all after *Use Mailmap* in the
Graph Options panel. **Under the defaults every drawing, every row and every column is what it was at Base**: the two
golden images are byte-identical and were not re-recorded.

## Reference behaviour, and what is this project's own

Observed in Git Graph 1.30.0 under VS Code 1.104.1 on 2026-12-06 (the task file's *Reference behaviour*, in this
project's own words): *angular* draws every change of lane as straight segments, a short diagonal into the lane and then
straight down, with the vertices unchanged; the two non-normal alignments put tags at the right end of the Description
column; *branches aligned to the graph* puts branch and stash labels in the Graph column, each starting just right of its
own commit's vertex past the lanes of that row, widens the Graph column to fit the widest, and puts the hollow HEAD mark
at the start of the Description cell. The reference keeps these as settings of the person.

**The orchestrator's decisions, for the owner to overrule** (not observed):

- Kept per person, as three fields of `GraphOptions` in S01's store.
- The default colours stay this project's eight, because the reference's default list was not observed from a source
  `AGENTS.md` §1 allows; adopting it later needs an observation and would re-record both golden images.
- Eight colours, always, each `#rrggbb` in lower case; a *Reset Colours* button (the orchestrator's addition); a colour is
  applied when the picker commits it (`change`), not on each step of a drag.
- The diagonal has the same two ends as the rounded curve it replaces (the centre heights of the two rows); only the path
  between them changes.
- A stash, a remote branch, a combined label and a remote HEAD go with the branches under the aligned value; **not
  observed** (in `repo-C` remote branches were hidden and labels not combined).
- The aligned labels start past every lane whose ink can reach the row's band, which can be up to half a lane further
  right than the ink needs on a row where a line changes lane at an edge; the reference's own rule was not measured.
- The widest aligned column is capped at 480 pixels; the reference was not seen with a label that long.
- **The gap** between the lines and the labels, and after the widest label, is 8 pixels (`LABEL_GAP` of
  `src/ui/aligned-labels.ts`): lanes are 14 pixels apart and a line is 1.6 wide, so 8 keeps a label clear of the ink and
  reads as one step further. It is a choice, not a measurement of the reference.

## What was built

**The option** (`src/contracts/graph-options.ts`): `GraphStyle = 'rounded' | 'angular'` with `GRAPH_STYLES`;
`LabelAlignment = 'normal' | 'branches-left-tags-right' | 'branches-graph-tags-right'` with `LABEL_ALIGNMENTS`;
`DEFAULT_LANE_COLOURS` (frozen, the eight of the old palette in order); and the fields `graphStyle` (default
`'rounded'`), `labelAlignment` (`'normal'`) and `laneColours: readonly string[]` (`DEFAULT_LANE_COLOURS`). An absent field
reads as its default, a present one of the wrong kind refuses the record, and `laneColours` is right only as an array of
exactly eight strings matching `^#[0-9a-f]{6}$`. The check is split so that every function stays within eslint's limit:
`checkedLook` holds the three new fields and `checkedOptions` calls it (complexities in the audit).

**The places** (`src/contracts/graph-look.ts`): `labelPlace(kind: RefKind, alignment: LabelAlignment): LabelPlace` with
`LabelPlace = 'graph' | 'description' | 'right'`, and `rightmostLane(rows: LayoutRows, row: number): number`, the
greatest lane whose ink can reach the row's band: the vertex lane, every lane of the row's own segments, the far lane of a
segment of the row above that ends where one of this row's begins, and of the row below that begins where one ends. The
comment of the function carries the argument by construction.

**The drawing.** `laneColour(colourIndex, colours?)` takes the colours in force as one string of seven characters per
colour (the module's reason for one string stays true); with one argument it answers what Base answers.
`lookOf(options): GraphLook` prepares `{ colours, angular, alignment }` once per change of the options;
`DEFAULT_LOOK` is the defaults'. `segmentLines(into, rows, row, segment, rowTop, side = GAP_NONE, angular = false)` and
`gapLines(into, rows, row, segment, gapTop, gap = DETAILS_HEIGHT, angular = false)`: under `angular` each half's two
control points are its two ends, so the half is the straight chord and the two halves of one change of lane are one
diagonal through the same boundary point; called without it they write exactly what Base writes.
`paintGraph(context, page, first, count, scrollTop, ratio, open = NO_ROW, gap = DETAILS_HEIGHT, look = DEFAULT_LOOK)`.

**The labels.** `writeRow(element, view, top, look = DEFAULT_LOOK, graphLeft = 0)`; `placedLabels(view, look)` builds the
labels of a row by the place `labelPlace` gives each, for the row write and for the width alike. A row element gains a
holder `row__graph-labels` inside `row__graph` and a holder `row__refs-right` after `row__subject`; an empty one is
`display: none`, so under *Normal* the element holds what Base's holds and the subject's line is as long as at Base.
`src/ui/aligned-labels.ts`: `graphLabelLeft` is the centre of `rightmostLane` plus half a lane plus the gap, and
`graphWidthOf` is, under the aligned value, the greater of `graphColumnWidth(maxLane)` and every labelled row's left edge
plus its labels' width plus the gap, at most 480; the labels are built into one element that is laid out and not visible
(`visibility: hidden`, out of the flow) and every width is read after one layout, once per page and once per change of
the options. The rows are found by one walk of the reference block, the commit index plus one when the working tree has
changes (the rule of `rowOfTarget`, repeated here because `row-model.ts` is outside this lane's boundary).

**The panel.** `src/ui/look-controls.ts` builds, after *Use Mailmap*, in the Tab order: *Graph Style*, *Reference Label
Alignment*, the group *Graph Colours* with *Lane 1 Colour* to *Lane 8 Colour* (`input[type=color]`) and *Reset Colours*.

**What moved out of `graph-table.ts`.** To stay at 300 counted lines or fewer, `element`, `buildEmptyState`, `buildHead`
and their three constants moved unchanged into `src/ui/table-build.ts`.

## Measurements

Recorded by this lane's executor, 2026-12-08, on the shared development machine; not budget readings.

- **The panel at 720 by 420** with `details` open and the panel open: at the head its box is x 234.22, y 39, width 329.81,
  height 299 (the *minimum size* case of `graph-look-labels.spec.ts` prints and asserts it inside the window with no
  sideways scroll, and that *Reset Colours*, reached by Tab from *Use Mailmap*, lies inside the panel's client area with
  `scrollWidth <= clientWidth`). **Measured at Base and at the head by the same script** (second session, 2026-12-09:
  `git archive` of `ac3cb90` into a scratch copy, built there, the same steps and the same one-case spec run in each tree,
  window 720 by 420, `details` open, the panel open, *Include Commits Mentioned by Reflogs* focused, read after a second):
  both trees read left 234.22, right 564.03, top 39, bottom 338, width 329.81, height 299, panel `scrollWidth` 313 and
  `clientWidth` 313, document `scrollWidth` 704 and `clientWidth` 704 in a window of 704 by 355. The head's width differs
  from Base's by 0 pixels. S05's executor's figures (left 234.2, right 564.0) agree.
- **What keeps the panel from widening, measured** (same script, the head's build with one rule changed, then restored):
  with `width: 100%` removed from `.graph-options__select--wide` the panel's box is unchanged and each new list is 297
  pixels wide (`scrollWidth` 295), so the *minimum size* case stays green. A list that spans the panel's row over the `1fr`
  track adds nothing to the width of the panel's shrink-to-fit grid (an inference from CSS grid sizing, not read from the
  specification here), and the browser stretches it to the area; the rule is a guard, not what holds the width today.
  With `width: 700px` in its place the panel is 733 pixels wide with its left edge at -168.97, and the *minimum size* case
  goes red at its `expect.poll(inside).toBe(true)` (line 348: `Expected: true, Received: false`).
- **The Graph column on `chaos`**: 320 px under *Normal*, 480 px (the cap) under *Branches (aligned to the graph) & Tags
  (on the right)*, read from `--graph-width` by the *chaos* case.
- **The Description column at a 720-pixel window under the aligned value on `chaos`: 16 px** (the *chaos* case's last
  step, read once, `getBoundingClientRect().width` of the first row's Description cell). That is the number S09 reads: at
  the minimum window the aligned Graph column leaves the Description column almost nothing.
- **The first 300 rows of `chaos`** under *Angular* and the aligned value: no canvas pixel inside any graph label's box is
  inked and no label whose row's left edge plus its labels' width plus the gap is under 480 px is cut, on every screen of
  the scan (the *chaos* case).
- **A caution found by measuring**: reading a canvas back often moves it from the graphics processor to the processor, and
  the two rasterise anti-aliased circles differently (on `branch-and-merge`, 1 pixel apart at the first move and 430 pixels
  apart for a repaint drawn after it, with no option changed). The cases that compare two readings therefore take both from
  a settled state after a repaint they force with a harmless option (*Date Format*). The golden cases avoid this with
  `--disable-gpu`, which `withOwnProfile` does not pass.
- **A change of lane in `branch-and-merge`**: the widest one the case found spans one lane (the case prints it), so the two
  chord pixels lie on a change of one lane.

## Proving the method can fail

This lane cites E04-M02-S09's record (its slice document, *Measured durations, and the proofs that each gate can fail*,
probes 2 and 3) and plants no budgets probe: it changes no budget case file.

## What was seen

Screenshots of the built application on `branch-and-merge` and on `chaos`, under *Rounded* and under *Angular*, with each
of the three alignments, in the light and in the dark colour scheme (emulated), were looked at by this lane's executor
(not committed). On `branch-and-merge` under *Angular* the branch's change of lane is one straight diagonal with no kink
at the row boundary and the vertices are as before. On `chaos` under the aligned value the branch labels sit in the Graph
column to the right of their row's lanes and the Graph column is 480 pixels wide, the tags sit at the right end of the
Description column, and no label lies over a line. Only a few of the twelve screenshots per repository were opened one by one;
the rest are covered by the cases above.

## The cost of the aligned width

Under the defaults the only added work per frame is handing the prepared colours and the style to the paint and the row
write. The aligned width is read once per page and once per change of the options, never per frame. **Measured** by this
lane's executor on 2026-12-08 on `chaos` (3000 commits), a measurement and not a budget reading: ten times, the
synchronous `change` handler of the *Reference Label Alignment* list was timed with `performance.now()` around
`dispatchEvent`, which covers `setOptions` (the look, `graphWidthOf`, forgetting the rows and asking for a frame) and not
the frame that follows. The ten readings, in milliseconds: 28.3 30.5 28.4 16.6 31.1 27.9 19.0 27.1 12.3 23.8; minimum
12.3, median 27.5, maximum 31.1. The processor load was sampled by `os.cpus()` every two seconds across the run, which
lasted about eight seconds, and read 9 % and 18 % in its two samples; the machine was shared with a continuous-integration
run's push and other projects, so the readings are not from a free machine.
