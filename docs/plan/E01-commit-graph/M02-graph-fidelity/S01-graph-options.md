# E01-M02-S01 · The graph options

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s01-graph-options`

The Date column used to show one fixed spelling of the author date, and the graph had no options. This slice builds the
place the graph's options live and gives it its first two: a store that keeps them across restarts, a *Graph Options*
button in the bar that opens a panel of them, and the Date column's **date type** (author date or commit date) and
**date format** (five spellings). A person opens the panel from the bar, picks a type and a format, sees the column
change at once, and finds the same choice after a restart. Slices S02 to S09 add their options through the interface
named below.

## Reference behaviour, and what is this project's own

The reference extension was observed by an observer context in Git Graph 1.30.0 under VS Code 1.104.1 on 2026-12-06
(the task file's *Reference behaviour*, which this section repeats in this project's own words and does not extend).

**Observed:**

- Two settings decide the column: the date type, *Author Date* (the default) or *Commit Date*, and the date format,
  one of five: *Date & Time* (the default), *Date Only*, *ISO Date & Time*, *ISO Date Only*, *Relative*.
- *Date & Time* reads `14 Jan 2024 10:00` and `5 Jan 2024 10:00`: the day with no leading zero, the English
  three-letter month, the four-digit year, then 24-hour `HH:MM`. *ISO Date & Time* reads `2024-01-14 10:00`.
- A commit with an author date of 5 Jan and a commit date of 9 Jan showed 5 Jan by default and 9 Jan under *Commit Date*.

**Inferred by this slice's task author, and so this project's choice until an observation says otherwise:**

- *Date Only* is the *Date & Time* text without its time (`14 Jan 2024`); *ISO Date Only* is the ISO text without its
  time (`2024-01-14`).
- *Relative* reads `<n> <unit> ago`, the unit the largest whole one of second, minute, hour, day, week, month, year,
  plural unless `<n>` is 1. A date that is not in the past reads `0 seconds ago`. A month counts as 30 days and a year as
  365.
- An hour or a minute under ten is written with a leading zero (`09:05`).

**The orchestrator's choices, for the owner to overrule:**

- A date is spelt **in the offset recorded with it**, the author's for the author date and the committer's for the commit
  date, which is the rule the column had before this slice. The viewer's time zone was not observed in the reference and
  is not used.
- The options are kept **per person**, in one file `graph-options` in the user-data folder, not per repository. The
  reference allowed both scopes for these two settings, its default scope for an editor setting is the person's, and the
  pattern this project already has for options that are not a repository's layout or selection is one file for the
  person (`details-options`).

**This slice's own choices**, argued below: where the spelling function lives, how the table holds the options, the
control's look.

## What was built

| piece | where |
| --- | --- |
| the options: type, defaults, the check of a record | `src/contracts/graph-options.ts` |
| the spelling of one date | `src/contracts/date-text.ts` |
| the store, one file per person | `src/app/graph-options-store.ts` |
| two channels, two bridge members, two handlers | `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/preload/bridge.ts`, `src/app/handlers.ts` |
| the control in the bar, and reading, applying and keeping the stored options | `src/ui/graph-options.ts` |
| the row's date follows the options | `src/ui/row-model.ts`, `src/ui/graph-table.ts` |

### The contracts ring decides, the window shows

Which values an option may take, which record is one, and how a date is spelt are decisions that can be wrong, so they
sit in `src/contracts/`, where the mutation gate reads them and where 100 % coverage is required
(`docs/ADR-0002-architecture-and-performance.md` decision 1). `src/ui/` and `src/app/` call them and hold no rule.

`dateText` is a module of its own, `date-text.ts`, beside `graph-options.ts`, and not a function of it. The options module
is the one every later slice edits; the spelling is a different decision that no later option changes, and a reader of
either does not have to read the other.

**How `dateText` meets the constraint on objects per call** (argued by reading it; the paired scrolled-frames verdict in
CI is the measurement, recorded under *Evidence*). The fixed spelling it replaced made one `Date` and the strings of its
text. `dateText` makes one `Date` for the four calendar spellings, the strings of its text, and nothing else: no array,
no object of parts, no table. The month names are one constant array of the module, the relative units another, and the
relative spelling makes no `Date` at all. It uses no `Intl` and no `toLocale*`, so the text is the same on every
machine.

### The interface later slices add their options through

An option is added in three places of `src/contracts/graph-options.ts` and one of `src/ui/graph-options.ts`:

1. **The type.** A field of `GraphOptions` (`readonly <field>: <union of its values>`), with the list of its values
   beside it as `DATE_TYPES` and `DATE_FORMATS` stand beside theirs.
2. **The defaults.** `DEFAULT_GRAPH_OPTIONS`, a frozen object: one more entry.
3. **The check.** `keptGraphOptions(value: unknown): GraphOptions | null`: one more destructured name with its default
   (`const { dateType = …, dateFormat = …, <field> = … } = value`) and one more `isOneOf(<VALUES>, <field>)` test in
   the refusal. The answer lists the known fields alone.
4. **The control.** `groupsOf(state)` in `src/ui/graph-options.ts` returns the panel's list of option descriptions; one
   more `group(state, '<title>', '<field>', [[<value>, '<label>'], …])` entry adds a labelled list to the panel, built
   by the same code as the first two.

**A record kept before a field existed** holds no such field, and **a field that is absent reads as its default**, so
the record stays valid and keeps its other fields; a field that is present and not one of its values refuses the whole
record (the rule `keptDetailsLayout` uses for `encoding`). A value that is not an object, an array included, is refused:
a choice sent by the page must never reset the options to their defaults by being nothing.

The option description list reuses the shape of `OptionGroup` and `OptionChoice` of `src/ui/file-menu.ts`: a title, and per
value its label, whether it is the one in force (`selected()`), and what choosing it does (`choose()`). The panel builds a
native `select` from each `OptionGroup`, so a later option of another kind (a checkbox) adds a second builder beside
`rowOf`, not a different list.

**The channels.** `CHANNELS.graphOptions` (`graph:options`) reads the options in force and
`CHANNELS.chooseGraphOptions` (`graph:choose-options`) applies and keeps a choice; the bridge members carry exactly the
names of their keys (`graphOptions`, `chooseGraphOptions`), which `window.spec.ts` compares. The type of their reply is
`GraphOptionsResponse = Result<GraphOptions>`. The main process checks a choice again before it writes it, because the
page is not trusted, and answers the options in force, which are unchanged when the choice is refused.

**The store.** `openGraphOptionsStore(directory)` answers `options()` and `choose(requested)`. It reads its file once when
opened (missing, unreadable or refused means the defaults), and writes through `writeRecord`, chained, with `what` reading
`graph options`, so a failed write shows the existing notice *The graph options could not be kept…*. No build under the
former application name wrote this file, so it is **not** in `STORE_ENTRIES`; only the comment above that list was made
true again.

**The table.** `GraphTableView.setGraphOptions(options)` stores the options in the table's state, hides every pool
element, marks every slot unwritten (`forgetRows`) and asks for one frame. The frame writes the visible rows again from
the page already held: no re-read of the repository, no change to the scroll offset, the selection or the open details
area (`forgetRows` touches the pool alone, as the details area's own moves do). The current time for *Relative* is read
once per frame that writes rows (`writeRows`), never once per row, and nothing rewrites rows on a timer: a relative date
stays as written until its row is written again.

**The control.** `mountGraphOptions()` builds, once, a `div.graph-options` holding a button *Graph Options* and a hidden
panel with, for each option, a visible `label` and a native `select`. It is placed after the Branches control and before
Theme, so the panel's elements come before Theme in the document and are not focusable while it is closed. The button
says whether the panel is open (`aria-expanded`) and names it (`aria-controls`). The panel closes on a second press of the
button, on Escape inside the control, on a press outside it and on the focus moving to another control; changing a list
does not close it. `showStoredGraphOptions(control, view, keeping)` reads the stored options before the first page is
drawn (`renderer.ts` waits on it beside the details options), shows them in the lists, hands each change to the table at
once and sends it to be kept through the `keeping` path the details options use.

**Escape is the panel's alone**, on both paths: `keepsEscape` of `src/ui/shell.ts` now takes the bar's controls that own
an Escape (the Branches control's parts and this one's root) so an open's Cancel leaves it alone, and the panel's own
handler calls `preventDefault` so that `src/ui/keys.ts` skips the event and an open details area stays open.

**The look.** The button is a `bar__button` and the lists share the styles of the Theme control's list by a selector in
`renderer.css`, not by its class (two end-to-end cases select Theme by `.bar__theme`, and the panel comes before Theme in
the bar), so the control uses the bar's tokens and both colour schemes with no colour of its own. The panel is a two-column grid hanging from the button's
right edge, so it stays inside the window wherever the bar puts the button, over the table like the Branches list. The
panel is the executor's choice, within the bar's existing style.

### Where the lint headroom came from

`src/ui/renderer.ts`, `mountShell` and `graph-table.ts` were at or near their limits. `renderer.ts` gained no net line:
the reading is one call into the new module, paid for by writing two existing guards (`report`, `keeping`) as one-line
`if` statements. `mountShell` gained none: its failure view moved into `failureView`, in the same file. `registerHandlers`
registers the two new channels through `registerGraphOptionsHandlers`. `graph-table.ts` gained none net: `resizePool`'s
removal of the last element is `state.pool.pop()?.root.remove()`, and `clicked`'s guard is a one-line `if`.
`src/ui/bar-options.ts` was not needed.

## The bar at the window's minimum width, and the checkbox in the panel

The task requires the bar, the new button included, to fit whole at the window's minimum width. **With the Show Remote
Branches checkbox in the bar it did not.** Measured by this lane's first session on 2026-12-06, in the built application
with no repository open, the window set smaller than its minimum (it answers its minimum, 704 pixels of client width, 720
of window): the bar's scroll width was 809 pixels. The children were the Open Repository button 130, Refresh 72, the
*Branches:* label 59, the Branches picker 80 (its `min-width`), the Show Remote Branches label 165, this control's
button 117, the Theme label 42 and the Theme list 74, with 8 pixels between children and 8 beside the bar's ends.
`test/e2e/window.spec.ts`'s minimum-size case failed at its check that the bar does not scroll sideways (809 against 704),
locally and in continuous integration.

**The owner's ruling of 2026-12-06:** the checkbox leaves the bar and sits in the Graph Options panel, after the panel's
two options; the button keeps its text; the window's minimum size does not change (E07-M01-S02 recorded that a larger
minimum was not taken). `src/ui/branch-control.ts` still builds the checkbox with the selection it belongs to and hands
its label out as `remotesLabel`; `mountShell` passes it to `mountGraphOptions`, which appends such extra controls to the
panel after its lists. Its state, its change handler, what it keeps per repository and its accessible name are as they
were. A change of it does not close the panel, and Escape on it is the panel's alone, as on the lists.

**Measured by this session on 2026-12-06 at the new head, in the same way** (built application, no repository open): the
bar's scroll width equals its client width, 704 against 704. The children are the path 60 (it gives way, so it takes what
is left), Open Repository 130, Refresh 72, the *Branches:* label 59, the picker 80, the Graph Options control 117, the
Theme label 42 and the Theme list 74, with 8 pixels between children and beside the ends. Without the path the sum is
574 plus 6 gaps of 8 and 16 at the ends, 638 pixels, so the bar has 66 pixels to spare at the minimum width
(the arithmetic of those readings). `window.spec.ts`'s minimum-size case is green.

## Evidence

Read by this lane's author on 2026-12-06, in the built application, on a repository of 3 000 rows (`chaos`, the fixture
of S10) taller than the window, with a commit's details open in the middle of it. The machine was shared and loaded by
other projects' runs; none of these readings is a wall-clock one.

- **Every row on screen changes at once, and nothing else moves.** With the details of a commit open and the list scrolled
  to a scroll offset of 6 850 pixels, each of four changes of an option (Commit Date with Date & Time, Commit Date with ISO
  Date Only, Author Date with Relative, Author Date with Date Only) rewrote all 37 rows on screen, and after each one the
  scroll offset was the same, the details area was still open and still on the same commit.
- **The choice reaches the disk, and the first paint after a relaunch is in the kept spelling.** The file held
  `{"dateType":"commit","dateFormat":"iso-date-time"}` after the last choice. On a relaunch of the same profile, a
  script that ran before the page's own (it set a flag, which the page read back) recorded, with a mutation observer, every
  text any date cell ever held: 36 texts, every one in the ISO date and time spelling, none in the default one. The record
  shows the default text never reached a cell; it cannot show a frame the observer's batching missed, which is an
  inference to leave to the reviewer's own look.
- **The panel in both colour schemes.** Opened in the light and the dark scheme at a wide window, it is a two-column grid
  hanging from the button's right edge, the bar's own borders and colours in each. Its labels wrapped to two lines at first
  (*Date* over *Type*), which is why a rule keeps them on one line. At the minimum width, with the checkbox in the panel, the
  panel sits inside the window (x 327 to 564, y 39 to 147 of a 704-wide window, three rows: both lists and the checkbox),
  in both schemes, and nothing in the bar wraps or overlaps (screenshots read by this lane).
- **The cost while scrolling** is the paired budgets verdict of the lane's run, in the audit.
