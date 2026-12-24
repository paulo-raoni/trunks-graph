# E03-M02 · Find widget — proposal

**Status:** a proposal, not approved. Written on 2026-12-24 against `ed7e4de` (`dev`). It is not a task file, and no
task file may be written from it before the owner approves the milestone (`AGENTS.md` §2).

**How facts are marked.** A path and a symbol mean the file was read. *Measured* means measured for this proposal on
2026-12-24 (Linux, four cores at 2.1 GHz, Chromium 159), over the production `renderer.js` built from the tree with a
stub bridge and a made-up page, or over a throwaway form of the matching pass. The application runs Chromium 152
(`scripts/build.js`), and Electron was not run, so those readings size the design and prove no gate. Everything else
is marked as an inference or a choice.

## Goal

With a repository open, a person presses Ctrl+F or a button on the bar and types a phrase. Every loaded commit whose
message subject, date, author, hash, branch or tag matches is counted, and the matching text is marked in the rows.
Enter and Shift+Enter go to the next and previous match, bringing its row into view. With a mode button on, each
match's Commit Details open as well. Today the only way to find a commit is to scroll and read.

**Deliberately out:**

- commits that are not loaded. `docs/PLAN.md` §2 says "across the loaded commits"; Load More adds to what is searched;
- the commit's body: the window does not hold it (question 1);
- the uncommitted changes row, which is not a commit;
- any matching mode the plan does not record (item 4 below asks what the reference has);
- rebinding the shortcut (E01-M03-S05 if it stays there, else E02-M03), and keeping the phrase or the mode across a
  restart;
- predefined branch glob patterns in the Branches dropdown (question 3, which does not hold this milestone).

## What exists today

**What the window holds**

- The renderer holds the whole page it draws: `GraphPage` with `CommitColumns` and `Refs`
  (`src/contracts/graph-page.ts`), as `PanelState.page` (`src/ui/details-panel.ts`). Load More answers the whole page
  again, not a delta.
- Subjects are one string with offsets and **no separator** between two subjects (`src/contracts/commits.ts`,
  `subjects`), so `xfi` followed by `xy` holds `fix` across the boundary. "Commit bodies are deliberately absent"
  (same file). Authors are an interned table. A reference has a name, a kind and a commit index, `UNKNOWN_INDEX` when
  that commit is not loaded (`src/contracts/refs.ts`).
- A row shows the subject, `dateText` in the chosen format, the author's name, the first 8 hash characters, and its
  labels (`src/ui/row-model.ts`, `rowViewAt`). Tags or stashes switched off in the options are never read, so they are
  not in the page (`src/contracts/shown-references.ts`); remote HEAD labels are only hidden (`labelsOn` of
  `src/ui/row-model.ts`).
- Date, Author and Commit can each be hidden; the stylesheet then hides the cell, which is still written
  (`.graph--no-date` and its two siblings in `src/ui/renderer.css`; `writeRow` of `src/ui/row-element.ts`).

**Where a search could run**

- `ADR-0002` decision 1 puts searching in `core/`; decision 4 says it walks the columns and yields an index list. The
  renderer may import `contracts/` only (`.dependency-cruiser.cjs`).
- The utility process is alive after a load: it is forked at the first request and stopped with the last window
  (`src/app/repository-client.ts`, `src/app/main.ts`). It **no longer holds the subjects**: an open repository keeps
  its laid-out rows, layout state and hashes, and the commit store "is rebuilt by every read"
  (`src/app/repository-host.ts`, `OpenRepository` and its opening comment).
- Rules that decide something over the loaded page already live in `contracts/` and run in the renderer, under the
  mutation gate: `headAncestorMarks` (`src/contracts/muted-rows.ts`), `reachingMarks` (`vertex-tooltip.ts`),
  `rowAfterMove` (`row-moves.ts`), `matchingEntries` (`branch-menu.ts`). The ADR's text admits only the decoders
  (amendment of 2026-09-12).

**Keys and focus**

- `src/ui/keys.ts` ignores a key whose default was withheld, a key with Alt, and a key pressed in an input. The
  graph's menu, the dialog and the opening notice take Escape in the capture phase and withhold it
  (`src/ui/context-menu.ts`, `dialog.ts`, `opening.ts`).
- No code in `src/app/` sets an application menu or reads a key (searched for `setApplicationMenu`, `before-input` and
  `globalShortcut`), so Electron's default menu is in force. As far as known, Electron has no find bar of its own and
  that menu binds no Ctrl+F; S02 checks it in the built application.
- `docs/plan/E04-commit-details-comparison-and-diff/M01-commit-details-view/S11-keyboard-navigation.md` assigns Ctrl+F
  to this milestone. No key was ever observed in the running reference.

**Opening details costs git**

- `openDetails` asks for a row's details at once (`src/ui/details-panel.ts`). An ordinary commit costs one git
  process, a merge of three branches two or three, a stash with untracked files four (`src/adapters/git-details.ts`,
  header). S11 of E04-M01 measured 20 presses of a held key as 20 git processes, one reply drawn.

**Room**

- `src/ui/renderer.ts` has 300 counted lines and `src/ui/graph-table.ts` 299, against a limit of 300
  (`eslint.config.js`; counted by stripping comments and blank lines, which approximates the rule). `renderer.js` is
  111 bytes under its budget of 91 428 (`scripts/gates/size-budget.json`).
- The bar is full at the minimum window. *Measured* at 704 pixels of client width with this container's fonts: the
  repository path has 24 pixels left and Branches is at its 80-pixel floor. A 24-pixel button fits and takes the last
  of the path; one of 28 overflows by 4 pixels, a text button *Find* by 30. `test/e2e/window.spec.ts` (*at the window
  minimum size every control of the bar is whole*) refuses an overflow.

**What E03-M01 left**

- Selecting a branch from its context menu **was delivered** by E05-M01-S01 (`S01-context-menus.md` of that
  milestone). Predefined glob patterns were **not**. The setting, `customBranchGlobPatterns`, falls to E02-M03 with
  every other setting (`docs/PLAN.md` §2, E02). Its entries in the dropdown wait for E05-M01 in `docs/PLAN.md` and
  E03's `EPIC.md`; E05-M01 was delivered without them, and no later milestone names them.

## Slices and waves

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | the matching rule | 1 | One pure module says which loaded rows match a phrase, which match is next, and which characters of a cell to mark; it runs in short steps, and its cost is a benchmark. |
| S02 | the Find widget | 2 | A person opens the widget, types, sees the count and the marked text, and moves with Enter and Shift+Enter, through Load More, Refresh and a change of branches. |
| S03 | details on each match | 3 | A mode button makes each match open its Commit Details, with one details read a press and one after a burst. |

One lane a wave, and no parallel work is claimed: S02 calls S01's functions, and S03 edits S02's module. Splitting S02
was rejected: its halves would share `graph-table.ts`, `renderer.css` and `size-budget.json`.

**Before S01**, the orchestrator amends `docs/ADR-0002-architecture-and-performance.md` as E02-M01's question 6 asks,
and the observation below is done. S01 can start on items 1 to 9 alone.

### S01 · the matching rule

**Files:** `src/contracts/find-matches.ts` and `src/contracts/find-matches.test.ts` (new), `src/contracts/index.ts`,
`test/contract/shapes.snapshot.txt` (`gates:contract` is red until it is updated), `perf/find.timed.perf.test.ts`
(new), `perf/baselines.json`, `perf/workloads.ts` (pages with varied subjects, authors and dates),
`scripts/gates/budgets-paired-cases.js` (`test/gates/budgets-paired.test.ts` compares its list with the timed files on
disk), its slice document, and `scripts/gates/mutation-survivors.json` only if a mutant is proved equivalent. No
shipped bundle changes: the renderer does not call the module yet, and `src/contracts/date-text.ts` is used as it is.

**Where it runs: in the renderer, from a pure module in `contracts/`.** This overrides ADR-0002 decision 1, which
gives "searching" to `core/`, so it rests on the owner's answer to E02-M01's question 6: that a pure rule over what
the window already holds lives in `contracts/` and runs in the window. Such rules already do (mute, tooltip, row
moves, the branch filter). The reason here is that the page is already in the window: nothing crosses the process
boundary, no channel is added, no answer can arrive late against a page that has changed, and the browser build of
E08-M01 gets it with no work. Decision 4 is kept: the pass walks the columns and yields an index list. Rejected:

- *`core/` in the utility process.* It would keep a second copy of the subjects, dates, authors and references while a
  repository is open, cross two processes per keystroke, and need a guard against a Load More landing between question
  and answer. The browser build has no such process.
- *Letting the renderer import one module of `core/`*: the amendment of 2026-09-12 refused to widen that rule. *A
  worker in the renderer*: a fifth bundle and a copy of the page. *Chromium's own find in page*: it sees only the
  document, which holds about forty rows (`src/ui/pool-rows.ts`).

**What matches.** The phrase as typed, spaces included, ignoring case:

| field | rule | recorded or chosen |
| --- | --- | --- |
| subject | contains, never across two subjects | message: `docs/PLAN.md`; subject alone: question 1 |
| author | the name contains | `docs/PLAN.md`; not the address, which the row does not show: chosen |
| date | the text the Date column spells contains | `docs/PLAN.md`; as spelt: chosen |
| hash | the **full** hash **begins with** it, so a pasted hash is found | `docs/PLAN.md`; the prefix rule: chosen |
| branch, remote branch, tag | the name git reports contains, when its commit is loaded | `docs/PLAN.md` |
| stash name | not matched; the stash's row is, by its subject and other fields | the plan does not list it: chosen |
| a hidden column, a hidden remote HEAD | not matched | chosen: a match with nothing to see looks like a defect |

The observation can overturn every choice in this table. An empty phrase matches nothing. "Ignoring case" means
`toLowerCase` on both sides with the Greek final sigma made a plain one, because lower-casing alone turns a capital
sigma into either form by its neighbours, and a whole word typed in capitals would miss.

**The limit, and the design that meets it.** Two limits, both choices, because ADR-0002 has none for typing: **the
search never holds the window for more than about 4 ms at a time, and answers within 100 ms at 50 000 commits**,
whatever the phrase and however the dates are spread.

- **The pass is resumable.** A search holds the next row and one mark a commit. A step takes the next 256 rows: it
  lower-cases that slice of the subjects, tests each row's other fields, and stops at the first field that matches.
  The references are taken first, 1 024 names a step. The module reads no clock; S02 calls steps until 4 ms have
  passed, then lets the window paint and take input before the next slice.
- **A new keystroke drops the unfinished search.** The answer is a `Uint32Array` of layout rows in ascending order: at
  most 200 KB for 50 000 matches.

*Measured* in Chromium with that form, eleven searches for each of eight phrases (`e`, `fix`, `20`, `2023`, `nov`, a
full author name, `ab`, `zzzz`). Subjects average 68 characters. The ranges are the per-phrase medians of one run, and
the last column is the slowest answer of seven:

| page | work | from keystroke to answer | slowest answer |
| --- | --- | --- | --- |
| 50 000 commits, one an hour | 3.5 to 20.4 ms | 8 to 46 ms | 57 ms |
| 50 000, one a day | 3.5 to 20.5 ms | 7 to 46 ms | 64 ms |
| 50 000, one a day, ISO dates, 20 000 references, some text outside Latin-1 | 8.5 to 26.1 ms | 19 to 56 ms | 74 ms |
| 200 000, one a day | 13.9 to 80.9 ms | 31 to 167 ms | 204 ms |

Most slices ended within 5 ms; the longest over the repeated runs was 9.4 ms. Spelling the dates is most of the work,
and because each date is spelt afresh, a sparse history costs what a dense one does. The answers agreed with a
row-by-row comparison for eight phrases over 20 000 commits, Greek among them. Rejected:

- *One pass per keystroke with the day's text reused between rows.* *Measured* in Node 22, it took 7 to 12 ms with
  commits an hour apart but 6 to 24 ms, once 29, with commits a day apart, where there is no day to reuse; and all of
  it in one piece.
- *Waiting for a pause in the typing, or narrowing the previous answer as a phrase grows.* A delay, or more state, for
  a time already under the limit.

**Tests and gates.** Unit tests compare whole answers with literals. The mutation gate covers the file. Each case
names the probe that must turn it red:

- a phrase spanning two subjects is not a match (remove the end-of-subject check), and does not hide a real match just
  after it (resume at the next subject);
- the answer is the same wherever steps end (drop the last partial step); the rows shift when the uncommitted row is
  shown (drop it); a one-digit and a 40-character hash, and a phrase inside a hash but not at its start (use
  *contains*);
- a reference whose commit is not loaded, a hidden remote HEAD, each hidden column (drop each test);
- a date in each of the five formats, at a given time (pass another format); a Greek word in capitals, whole and half
  typed (drop the sigma rule); `İ` (U+0130), the one code point whose lower case is longer (*measured* over all of
  Unicode), with later rows still matching (search the slice without the length check). A cell whose lower case has
  another length gets no text mark; its row still counts; next and previous wrap at both ends, and start from a row
  that is not itself a match (drop the wrap).

The benchmark's judged case is the sparse page with `2023`, as microseconds a commit. Its ceiling is 1, which is 50 ms
of work at 50 000 commits, about 100 ms with the pauses; the measured form is at 0.4. It also prints the longest step.
Its probe spells each row's date twice more, which goes over the baseline's tolerance. `gates:budgets` runs its
benchmarks case.

**Risks.** On the lane's own paired run the Base lacks the new module, so the new figure is unmeasured there.
*Measured* with two throwaway files: Vitest still runs and prints the other files, and exits 1. S01 confirms that the
paired job reads the three older figures through that exit code.

### S02 · the Find widget

**Files.** New: `src/ui/find-widget.ts` (elements, keys, state, the slices), `src/ui/find-marks.ts` (the marks in the
drawn rows), `test/e2e/find.spec.ts`, `test/e2e/find-pages.spec.ts`, `test/e2e/find-cost.spec.ts`, its slice document.
Edited:

- `src/ui/shell.ts`: the button, the strip, and when the strip is inert;
- `src/ui/renderer.ts`: mounts it, and its header's "nothing waits on a timer" is reworded;
- `src/ui/graph-table.ts`: the hook. Both files are full at `ed7e4de`, and E02-M01 and E01-M03 reshape them first.
  Their room is counted again at this slice's Base; a move, if one is still needed, is named in the task and is a
  commit of its own;
- `src/ui/pool-rows.ts`: the current match's band, as a second mark of the per-row marks E01-M03-S04 leaves, and that
  slice's function (`src/ui/jumps.ts`) for bringing a row into view. If E01-M03 is not delivered, S02 builds both in
  the smaller form, the second in `src/ui/details-panel.ts`, and E01-M03 takes them over;
- `src/ui/renderer.css`, `scripts/gates/module-manifest.json`, `scripts/gates/size-budget.json` and the browser
  build's size budget;
- the table of keys of E01-M03-S05, whose Find row gets its command;
- `test/e2e/window.spec.ts`, whose list of the bar's controls gains the button; `test/e2e/branches-dropdown.spec.ts`,
  whose `ROOM` reading counts every child of the bar, in case it goes red; `test/e2e/graph-options.spec.ts`, whose Tab
  walk from Show Remote Branches to Theme needs one more press than the count at this slice's Base (36 at `ed7e4de`,
  *measured*).

**Design choices**

- **A strip in the flow, between the notices strip and the content**, holding the field, the count (*3 of 120*),
  previous, next and close. *Measured*: a 36-pixel strip caused one canvas redraw and took the pool from 40 rows to
  39, because the size observer already asks for a frame. After the notices, it leaves the Tab order from Theme to a
  notice's Close as `unkept-notice.spec.ts` holds it. Rejected: a box over the graph, which would cover rows or the
  diff's way back. Item 10 may overturn this.
- **The bar's button is a 24-pixel icon after Graph Options**, drawn for this project, with a name for screen readers.
  There Branches stays third in the Tab order and Theme last, which two existing tests hold; a third, in
  `graph-options.spec.ts`, counts one press more. Its room is measured on E02-M01's bar, where the words *Branches:*
  and *Theme* are already hidden at the minimum window; the reading at `ed7e4de` above no longer applies. If the
  repository box would fall under the width E02-M01-S03 proved, the button goes to the right end of the column
  headings.
- **The marks use the CSS Custom Highlight API**, ranges over the text the rows already hold, painted with
  `::highlight()`. *Measured*: marking 24 pieces of text, labels among them, left the rows' HTML and every box
  identical, and rebuilding the marks of 40 rows took 0.4 to 0.6 ms (medians). So `writeRow`, the label's text that
  the context menu reads back (`labelKindOf`, `.ref__name`) and the width measured by `graphWidthOf` are untouched.
  Rejected: wrapping matches in elements, which would split that text and add elements while scrolling.
- **The current match's row has a band**, distinct from the open and hovered rows in both schemes, because some
  matches have no text to mark: `origin/main` drawn inside a combined label, a subject cut by an ellipsis, a pasted
  hash beyond its eight drawn characters. Rows are recycled, so `writeRows` sets the band beside `row--hovered` for
  every row it writes, and a move to another match also updates the rows already drawn. The hash cell is marked only
  from its start.
- **The search runs in short tasks, outside the frame.** Typing starts a search in a task of its own, so many
  keystrokes in one task are one search. Each task runs steps for 4 ms and, if rows are left, arms a zero-delay timer
  for the next. The last one sets the count, the marks and the current match together, brings that match into view,
  and asks for one frame. So `paint` still reads before it writes (invariant 3 of `src/ui/graph-table.ts`), and a
  scroll is drawn once (*measured*: one redraw for a scroll written in a task). Until the answer the last one stays
  shown, unless the page changed. Each task first checks that the page and the six options are those its search began
  with, and otherwise ends without an answer. Timers exist only while rows are left to search: none when idle.
- **One hook at the end of `paint`.** It rebuilds the marks for the rows drawn, and starts a new search when the page
  changed or one of the six options the rule reads did: date type, date format, the three column switches, Show Remote
  HEADs. Load More, Refresh and a branch selection then need no wiring, and dragging a column's divider, which makes a
  new options object for each width (`dragTo` of `src/ui/column-header.ts`), searches nothing. Closed, it is one null
  check a frame.
- **Moving.** Enter goes to the next match, Shift+Enter to the previous, wrapping at the ends. Pressed before the
  answer, it is applied when the answer comes. A key pressed while an input method is composing (`isComposing`) is the
  input method's: neither Enter nor Escape acts on the widget. **Typing moves the view too** (item 12 decides): the
  current match becomes the first at or below the previous current one, else below the first row on screen, else the
  first of all. A row already in view is not scrolled to; otherwise Find follows Auto Center as details do (centred
  when on, the smallest scroll when off), counting the gap an open details area makes.
- **When the page changes.** The current match is remembered by its commit, as open details are (`rowOfTarget`), and
  kept if it still matches; otherwise there is none until the next Enter. Neither case scrolls. Its row is found again
  when the page is shown, before the first paint, so the band is never on another commit. The old list of matches is
  dropped then, and Enter waits for the new answer. The widget stays open with its phrase across all of them, another
  repository included. At the last loaded match Enter wraps; it never presses Load More.
- **Keys.** Ctrl+F, or Cmd+F, opens the widget, or focuses the field and selects its text. It does nothing with no
  repository shown, during an opening, on the failure view, with a dialog open, or inside an open Branches list,
  repository list (E02-M01) or options panel. The key is the Find row of E01-M03-S05's table, with no listener of
  S02's own; that table's listener ignores fields, so the widget's field answers the same binding itself. If S05 left
  that milestone, S02 keeps a fixed Ctrl+F or Cmd+F listener, and E02-M03 takes it over. With a diff shown it opens
  Find over the graph, not over the diff's text, and leaves the diff open (item 13). Escape in the widget closes it,
  withholds the key, and gives focus back to what had it; `keys.ts` ignores a withheld Escape, so one press closes one
  thing. Escape elsewhere keeps today's order and leaves the widget open.
- **An open widget is inert during an opening and on the failure view.** The strip lies outside `.content`, so
  `src/ui/shell.ts` makes it inert itself, while an opening **or** the failure view is shown. `hold` of `mountContent`
  does this for the graph, because a request made then could be answered from the repository being opened; but a
  failed open shows the failure first and ends `hold` after it (`connectOpenings` of `src/ui/opening.ts`), so neither
  may free the strip alone. The widget is told too, which S03's timer needs.
- **The count is announced by `aria-live="polite"`, without the `status` role**: the notices strip is the window's one
  `status` (`src/ui/opening.ts`), and `unkept-notice.spec.ts` finds it by that role.
- **A known limit.** A relative date is spelt when its row is drawn and again when a search runs, so a row can match
  by a text that has just changed. The passing of time alone never starts a search.

**Tests and gates.** End-to-end in the built application, each with its probe:

- for a fixture with known commits, the count and the order of rows for each field (drop one field's pass);
- a match far below the drawn rows comes into view, with details open above it too (ignore the gap), with Auto Center
  on and off;
- scrolled away from the current match, no row wears the band; scrolled back, exactly one does (drop it from
  `writeRows`);
- Load More raises the count and keeps the current commit; Refresh with a new commit on top keeps it, and no frame
  shows the band on another commit (hold the row, not the commit); a selection that drops it leaves none;
- hiding the Author column drops its matches at once (do not compare the options); dragging a divider runs no search
  (compare the options object);
- during a slow opening, and on the failure view, the open widget takes no focus, click or key (leave the strip out of
  `hold`; for a failed open, let the end of the opening free it); one press of Escape with the widget, details and a
  menu open closes one thing (do not withhold it);
- with the command removed, Ctrl+F does nothing, which settles what Electron does by itself; boxes of rows and labels
  are equal with and without marks (wrap in padded elements), and a right-click on a marked label opens the same menu;
- twenty characters typed in one task, whose match is far below the drawn rows, are one search and one redraw (search
  in the input event); a page too large for one slice is searched in several tasks, and a keystroke between them drops
  the rest (run to the end); Enter pressed before the answer moves once it is there;
- with load at the foot on, Enter at the last loaded match loads nothing (scroll without E01-M03-S04's mark of the
  application's own scrolls);
- a closed widget and an idle open one register no frame and no timer (poll); live row elements stay in their budget
  with the widget open.

E01-M03's live refresh is on by default, so a case that changes the repository from outside and then presses something
itself first stops the following through the bridge member the page uses when hidden, as E01-M03-S02 does for the
older specs; a case that wants the automatic refresh says so. `gates:budgets` runs on the lane, because it changes
what ships and touches `paint`.

**Risks.** Scrolling is read with the widget open as well as closed, because issue 96 records a mean frame 11.7 %
slower over E01-M02.

### S03 · details on each match

**Outcome.** A mode button in the widget. While it is on, going to a match opens its Commit Details, where the person
keeps them (inline or docked).

**Files:** `src/ui/find-widget.ts`, `src/ui/graph-table.ts` (a view member that opens a row and never closes one,
because `toggleDetails` closes an open row), `src/ui/renderer.css`, `scripts/gates/size-budget.json` and the browser
build's size budget, `test/e2e/find-details.spec.ts` (new), its slice document.

**Design choices**

- **A press of Enter opens at once**, and costs what an arrow key costs today: one details read a press.
- **Typing and a held Enter wait.** Each change of the current match by typing, and each repeat of a held key,
  restarts one 200 ms one-shot timer, and only the match standing when it ends is opened. So a burst of typing reads
  once, and a held key twice: its first press, then where it stops. Separate presses are never merged, and a read that
  a later one supersedes still runs to its end, as with the arrows. The 200 ms is a choice. Closing the widget,
  turning the mode off, showing another page and **the start of an opening** clear the timer. Rejected: making
  `askDetails` skip reads, because E04-M01-S11 left that to the plan and `test/e2e/keyboard-cost.spec.ts` holds twenty
  reads for twenty presses.
- **Opening is the only thing that moves the view while the mode is on.** `openDetails` already brings its row into
  view by the person's Auto Center choice (`keepInView`), so the widget's own reveal is skipped for a match that is
  opened at once. That scroll carries the same mark as S02's, so it never loads at the foot. It runs in the key's or
  the timer's task, never inside a frame: `openDetails` hides the rows until the next one, and *measured* from inside
  a frame no row was visible when that frame ended.
- **The focus stays in the field**, so Enter goes on. A diff that is shown closes, as when another row is opened today
  (`openDetails` calls `hideDiff`). Turning the mode on opens the current match; turning it off leaves open details
  alone. It is off at each start.

**Tests and gates.** Each with its probe:

- twelve characters typed quickly read details once, counted at the main process as `keyboard-cost.spec.ts` does (open
  in the input event: twelve);
- one press and twenty repeats read twice (open on each repeat); three separate presses read three times and end on
  the third match;
- closing the widget within the 200 ms reads nothing, and neither does an opening that starts within it (do not clear
  the timer);
- one redraw per opening and no frame with zero rows (open from the hook).

**Risks.** With details inline, each match moves the rows below it, as the arrow keys do now.

## Contract changes

- `src/contracts/find-matches.ts`, exported by `src/contracts/index.ts` (names are S01's to settle): a function that
  starts a search for a phrase over a page, under the graph's options and a given time; one that takes its next step
  and says whether rows are left; one that answers the matching rows; one that answers the next or previous match from
  a row; and one that answers which parts of a cell's text to mark.
- **None** to `ipc.ts`, `bridge.ts`, `src/preload/bridge.ts`, `src/ports/`, `src/app/` or `GraphOptions`.

## Budgets

| budget (`ADR-0002` decision 6) | effect |
| --- | --- |
| Memory at 50 000 commits, 400 MB | Measured by E01-M01-S10 at 182.9 to 191.4 MB. While open, Find holds at most 200 KB of rows and, during a search, 50 KB of marks. No copy of the text is kept. Closed it holds nothing. S02 reads the memory case once with the widget open. |
| Main-thread work while scrolling, 8 ms | Closed: one null check. Open: about 0.4 to 0.6 ms for the marks, as measured above, plus slices of 4 ms while a search runs. S02 measures scrolling with the widget open. |
| Live row elements | None added: a highlight is not an element. |
| Idle processor time | No polling. Timers exist only while a search has rows left, and in S03 for 200 ms after input. |
| Cold start, load, structural bytes a commit | A few hidden elements; no other change. |

**Size.** Not estimated from code. The nearest slices, E05-M01-S01 (menus) and E01-M02-S08 (tooltip), moved the
`renderer.js` budget by 5 027 and 5 401 bytes (`size-budget.json`). S02 and S03 each move `renderer.js`,
`renderer.css` and the total once, to the measured size plus the Base's margin, with the reason written there. Both
grow the browser build too, and move its own budget (E08-M01) in the same commit, with the same reason. `main.cjs`,
`preload.cjs` and `repository.cjs` do not grow.

## To be observed in the reference extension

On the owner's machine, with a repository that has more commits than the first load, a merged branch, a remote, two
tags, a stash, one commit whose body holds a word its subject does not, and uncommitted changes. Write down what
happens, in words; no screenshot is committed.

**For S01**

1. Search for the word that is only in the commit's body. Does the commit match?
2. Type the first three characters of a hash, three from its middle, and paste a full 40-character hash. Which match?
3. Type part of a date exactly as the Date column shows it, then the same day written another way. Which match?
4. List every control the widget has besides the field, in your own words. For each one that changes what matches,
   search the same three phrases (one with capitals, one with punctuation, one with digits) before and after using it.
   What changed?
5. Type part of an author's name, then part of that author's e-mail address. Which match?
6. Hide the Author column and search for the author's name. Does it match, and what is marked?
7. Type a stash's name as its label shows it, a remote branch's name with its remote, and *Uncommitted*. Which match?
8. Search for two words with one space between them, then with two, then with a space at the end. What matches?
9. Search with an empty field, and with a phrase that matches nothing. What does the count say?

**For S02**

10. Where does the widget appear? Does it cover rows or push them? What does it cover when details are open?
11. Where is the button on the control bar, and which key opens the widget? Press that key again with the widget open.
12. While typing, does the view move before Enter is pressed, and to which match?
13. What is marked, and how does the current match differ? Open a file's diff and press the same key: what does it
    search?
14. Press Enter at the last match and Shift+Enter at the first. What happens? Where on the screen does the match land?
15. With the widget open: load more commits, refresh, and change the branches shown. What happens to the phrase, the
    count and the current match? Then switch to another repository.
16. Press Escape in the field with details open, then on the graph. What closes each time? Is the phrase there on
    reopening?

**For S03**

17. Turn the mode button on. When do details open: at once, while typing, on Enter?
18. Hold Enter. Do details open on every match passed?
19. Turn the mode off with details open. Do they close? Is the mode still on after closing the widget, and after a
    restart?

**If never observed**, the choices written in the slices stand and are labelled as this project's own. Items 1, 4, 6,
10 and 17 can change the design; the others change one line of it.

## Questions for the owner

1. Is it acceptable that Find searches the first line of each commit message and not the rest?
   Recommended: yes, because the rest is not loaded (in this repository the bodies weigh 3.8 times the subjects,
   184 120 against 49 077 bytes), and if item 1 shows the reference searching it, that comes back as a slice of its
   own.
2. May Find take Ctrl+F from the browser on the public demo page?
   Recommended: yes, because the browser's own find sees only the forty or so rows drawn and would say that a loaded
   commit is not there, and a visitor can still open it from the browser's menu.
3. May the Branches dropdown's entries for the predefined branch patterns be built in E02-M03, together with the
   setting that holds them?
   Recommended: yes, because E05-M01, which they waited for, was delivered without them, and a pattern cannot be
   offered before a person can write one.

## Risks and what would change this plan

- **E08-M01, before this one.** The browser build uses the same renderer and a second bridge
  (`docs/plan/E08-web-demo/M01-static-demo/MILESTONE.md`). Find works there over the snapshot, with nothing from the
  bridge, and the mode button over the details the snapshot holds. A browser takes Ctrl+F for itself unless the page
  withholds it: question 2. If the answer is no, that build opens Find by its button only. Without the Highlight API a
  browser shows the band only, so S02 tests for it first.
- **E01-M03, before this one.** S02 uses three of its pieces: the row brought into view, the per-row marks and the
  table of keys. Each redraw by its automatic refresh starts one search while Find is open.
- **Shared files with other milestones:** `src/contracts/index.ts`, `test/contract/shapes.snapshot.txt`,
  `src/ui/renderer.ts`, `src/ui/graph-table.ts`, `src/ui/shell.ts`, `src/ui/pool-rows.ts`, `src/ui/renderer.css`, the
  table of keys, `size-budget.json`, `module-manifest.json`, `perf/baselines.json`, `test/e2e/window.spec.ts`,
  `test/e2e/graph-options.spec.ts`. Not touched: `ipc.ts`, `handlers.ts`, either `bridge.ts`, `src/ports/`,
  `package.json`.
- **If a person routinely loads several hundred thousand commits**, the window stays free but the answer takes longer:
  up to 204 ms measured at 200 000. Spelling dates faster is then the next step.
- **If bodies must be searched**, the milestone gains a slice: bodies in the page, or a search by git with its own
  reply.
