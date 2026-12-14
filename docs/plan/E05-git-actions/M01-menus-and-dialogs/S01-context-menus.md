# E05-M01-S01 · The context menus and the copy actions

**Milestone:** E05-M01 · Menus, dialogs and read-only actions
**Lane:** `feat/e05-m01-s01-context-menus`

A right-click on a commit, a local branch, a remote branch, a tag or a stash in the graph opens that thing's menu. Its
entries only read: a commit's hash or subject, a branch's, tag's or stash's name and a stash's hash are put on the
clipboard, and a branch can be checked or unchecked in the Branches dropdown. The menu closes on the next interaction.
The uncommitted changes row has no entry, so no menu opens on it. Slices S03, S04 and S05 add entries to the frame this
slice builds, through the interface named below.

## Reference behaviour, and what is this project's own

**Read from the reference extension's Marketplace page** by the orchestrator on 2026-12-14 (Git Graph 1.30.0 listing,
as the task file records it, which this section repeats in this project's own words and does not extend):

- Actions are reached by right-clicking a commit, a branch, a tag, a stash or the uncommitted changes row.
- The read-only actions are copying a commit's hash and a branch's, a stash's and a tag's name, and viewing an annotated
  tag's details. `docs/PLAN.md` §2 adds a commit's subject and a stash's hash to what is copied.
- Escape closes the active context menu.

**Not observed; this project's choice.** The observer could not right-click in the running extension, and the owner
ruled on 2026-12-10 that the orchestrator decides what cannot be observed, so everything below is the task author's
choice and no reading of the reference:

- **Which entries each menu holds, and their order.** A commit: *Copy Commit Hash to Clipboard*, *Copy Commit Subject to
  Clipboard*. A local or a remote branch: *Select in Branches Dropdown* (*Unselect…* when it is checked), a divider,
  *Copy Branch Name to Clipboard*. A tag: *Copy Tag Name to Clipboard*. A stash: *Copy Stash Name to Clipboard*, *Copy
  Stash Hash to Clipboard*. A menu lists only actions that exist: a write action is absent until the milestone that
  builds it.
- **A combined label is two targets:** a remote's section is that remote branch (`<remote>/<name>`), the rest of the
  label is the local branch.
- **What the clipboard gets:** the full 40-character hash, the subject as the row shows it, a branch's name as its label
  shows it (a remote branch's with its remote), a tag's name, a stash's name as its label shows it.
- **Where the menu appears and what closes it:** the pointer, kept 4 pixels inside the window; Escape (the page says
  that much), choosing an entry, a click outside, any right-click, any scroll, the window losing focus.
- **The keys:** Escape closes the menu and nothing else, the arrows move the focus and stop at the ends, Enter and Space
  choose.
- **An entry that opens a dialog ends in `...`.** None of this slice's does.
- **The uncommitted row opens no menu**, because its actions all write (E05-M03).

## What was built

| piece | where |
| --- | --- |
| the targets, the entries, what each copy puts on the clipboard | `src/contracts/context-menus.ts` |
| the check of a copy request | `src/contracts/clipboard-text.ts` |
| one channel, one bridge member, one handler | `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/preload/bridge.ts`, `src/app/handlers.ts` |
| the menu element, its placing, its closing and its keys | `src/ui/context-menu.ts` |
| the right-click on a row, reading the label under the pointer, running the chosen entry | `src/ui/graph-context.ts` |
| the label's kind read back from its element | `src/ui/row-element.ts` |
| mounting and wiring | `src/ui/graph-table.ts`, `src/ui/renderer.ts` |
| the look | `src/ui/renderer.css` |

### The contracts ring decides, the window shows

Which target a pointer names, which entries a target has and what an entry copies can each be wrong, so they sit in
`src/contracts/context-menus.ts`, where the mutation gate reads them and 100 % coverage is required
(`docs/ADR-0002-architecture-and-performance.md` decision 1). The window reads the label under the pointer and asks.

`menuTargetAt(page, row, label)` takes the page, the layout row and what was under the pointer. The layout row is one
below the commit row while uncommitted changes are shown, so the row is shifted by one first; a row above every commit is
the uncommitted row, and a row past the last commit is nothing. With a label, `labelTarget` decides by the label's kind
(a stash label is the stash of this row, and the hash is the row's); without one, the row is a stash when a stash
reference sits on its commit (`stashAt`) and a commit otherwise. A stash is therefore a stash whether its row or its
label is pointed at.

`menuGroupsOf(target, isChecked)` answers the groups of entries, each with its `MenuAction`, its label and whether it
opens a dialog; `entryText(text, opensDialog)` is the one function that appends the ellipsis, and the test calls it with
both values because no entry of this slice opens a dialog. `copiedTextOf(target, action)` answers what a copy entry
puts on the clipboard, or `null` for an action that copies nothing; it is a frozen table of one function per action so
that it stays under the complexity limit. `referenceOf(target)` answers `refs/heads/<name>` or
`refs/remotes/<remote>/<name>` for a branch target, which is what `toggleBranch` and `isChecked` of `branch-menu.ts`
take.

### How a label element is matched to its label

The row's label is drawn by `labelElement`, and the contract needs its kind, its name and, for a combined label, the
remote section under the pointer. This slice **reads them back from the element** the pointer was on, when the
right-click happens, and does not attach anything to the element when the row is written:

- the kind from the label's classes (`labelKindOf` in `src/ui/row-element.ts`, which matches the class list
  `LABEL_CLASS` of that file gives each kind);
- the name from the text of its `.ref__name` part;
- the remote from the text of the `.ref__remote` ancestor of the pointer, which is there only on a combined label's
  remote section.

Why this way: `writeRow` is the scrolling path, and a stored reference, a data attribute or an array per label would cost
every row written while nobody right-clicks. Reading back costs a handful of lookups at one right-click. The price is
that the element's texts are the source of the name, which is true while `labelElement` writes the name unchanged; the
combined-labels case of `combined-labels.spec.ts` and this slice's alignment case (below) read the same texts.
`writeRow` is not changed. Argued by reading the code and by the e2e cases; the cost while scrolling is the paired
budgets verdict of the lane's run, in the audit.

### The menu element

`createContextMenu()` builds one element for the window, rewritten at each opening, empty and hidden while closed. It is
made from elements and `textContent` only, with `role="menu"`, `"menuitem"` and `"separator"` and class names beginning
`context-menu`, so that no locator of an existing case (`.files__menu`, `.graph__menu`) matches it.

- **Placing.** It is shown at 0, 0, measured by `getBoundingClientRect` (the box, not `offsetWidth`, which rounds: the
  first run of the edges case read a menu 0.48 pixel past the margin with `offsetWidth`), and then moved to the pointer
  and kept 4 pixels inside the window.
- **Closing.** A click outside it, a `contextmenu` in the capture phase (so a right-click closes it before opening the
  next), a `scroll` in the capture phase (scroll does not bubble) and the window's `blur`.
- **Keys.** One `keydown` listener on the document **in the capture phase**, active only while the menu is open and with
  no modifier held. Escape closes it; ArrowDown and ArrowUp move the focus, stopping at the first and the last; each key
  it takes gets `preventDefault`, which is what makes `src/ui/keys.ts` skip the event, so that file did not change.
  Enter and Space are left to the focused entry, which is a button, as in the files menu.

### The copy channel

`CHANNELS.copyText` (`clipboard:copy-text`), the bridge member `copyText` (named as its key, which `window.spec.ts`
compares) and a handler in the main process that writes `clipboard.writeText`. `copyTextRequestOf` of
`src/contracts/clipboard-text.ts` checks the request in the main process, because the page is not trusted: a request
whose text is not a non-empty string is refused with `FailureKind.BadRequest` and writes nothing. The reply is
`Result<{ text }>`. A failure of the call is reported where the window reports every other failure (`keeping`). The
comment above the handlers said sixteen channels; counting the `ipcMain.handle` registrations at the head gives nineteen
handled by `registerHandlers` and its helpers, seven of them by the helpers, and the comment now says so and names the
clipboard write. That count is this lane's reading of the file, not a measurement of anything running.

## Interfaces

For S03, S04 and S05, exported by `src/contracts/index.ts`:

- `MenuTarget`: a union on `kind`: `commit` (`hash`, `subject`), `branch` (`name`), `remote-branch` (`name`), `tag`
  (`name`), `stash` (`name`, `hash`) and `uncommitted`. S03 adds whether a tag is annotated from `RefFlag.AnnotatedTag`.
- `MenuAction`: `copy-commit-hash`, `copy-commit-subject`, `select-branch`, `copy-branch-name`, `copy-tag-name`,
  `copy-stash-name`, `copy-stash-hash`. They are the keys S05 keeps a choice of hidden entries by, so they do not change.
- `MenuItem`: `{ action, label, opensDialog }`. (Named `MenuItem`, not the task's working name `MenuEntry`, because
  `src/ui/file-menu.ts` already has an entry type of its own.) `MenuGroups`: the groups of items, a divider between
  groups; an empty answer opens no menu.
- **Adding an entry** (S03, S04): a literal in `MenuAction`, its text in the `TEXTS` table, one line in the target's case
  of `menuGroupsOf` (`entryOf('<action>')`, with `opensDialog` true for one that opens a dialog, which `entryText` ends
  in `...`), and in `graph-context.ts` the line of `chosen` that runs the action. **Hiding one** (S05): filter the
  answer of `menuGroupsOf` by `MenuAction` before it reaches `contextMenu.open`.
- The copy channel as above; its request `{ readonly text: string }`, its reply `Result<{ text }>`.

## Where the lint headroom came from

`src/ui/graph-table.ts` was at 295 lines that are neither blank nor comment and `src/ui/renderer.ts` at 297 at Base (by
ESLint's own `max-lines` with `max: 0`, run over the file at Base and at the head; the limit is 300). At the head they
are 299 and 298.

- `graph-table.ts` gained five lines net, within the room. The graph's `clicked` function moved, unchanged, into
  `src/ui/graph-context.ts` (with the listener registration `listenRows`, which registers `click` and `contextmenu` on
  the spacer), and the file imports from there. `viewOf` was at 50 lines of the 50 allowed (by ESLint's
  `max-lines-per-function`); `onFileAction`, `onFileDiff` and `addFileOptions` moved out of it into `filesOf`, a function
  of their own in the same file, and `viewOf` now spreads `filesOf(parts)` and `contextOf(state)`, 43 lines.
- `renderer.ts` gained one line net. The new wiring is `connectContext`, a function of its own called from `connect`
  (47 lines at Base, 46 at the head). Lines were made without changing behaviour: `showStoredOptions` is called with
  `report.bind(null, shell)`; `view.onDetails` and `choose` use `.then(...)` where they wrote the same call in two
  statements; the refresh handler's guard and `sameSelection`'s are one-line `if`s.

## Evidence

Read by this lane's author on 2026-12-14, in the application built at the lane's head, on the repository
`context-menus.spec.ts` prepares (a copy of the `details` fixture with a stash, a remote's `HEAD`, a combined label, two
tags and another local branch). The machine was shared; none of these readings is a wall-clock one.

- **Which target a right-click names.** `context-menus.spec.ts` right-clicks each target and each section of the combined
  label, and reads what the replaced `clipboard.writeText` was handed: the full 40-character hash, the subject, `side`,
  `origin/side`, `topic`, `light`, `stash@{0}` and the stash's hash. Its alignment case repeats the combined label in each
  of the three alignments of the Graph Options (Description column, Graph column, right). The first run of the two
  files failed four of 11 cases: three were faults of the spec (the Branches box's text was assumed to start with
  *Branches:*, a click on a combined label's divider landed on its remote section, and the first files row was not the
  row that opens the files menu) and one was a fault of the product (a menu placed with `offsetWidth` ended 0.48 pixel
  past the margin, which `getBoundingClientRect` fixed). The third run of the two files passed 11 cases.
- **Gates seen failing** (probes planted and removed; the audit records each run): a swap of the stash entries and a
  stash row read as a commit each fail `context-menus.test.ts`; an empty string let through fails `clipboard-text.test.ts`;
  an 8-character hash and a remote section opening the local menu each fail the e2e case that names them; the missing
  `preventDefault` on Escape fails the closing spec because the Commit Details View closes with the menu.
- **The menu inside the window.** The closing spec opens it at the right, the bottom and the left edges at 1280 by 800 and
  at the window's minimum size (720 by 420 set from the main process, a client size of 704 by 355 read back), and checks
  that its box lies inside the window with 4 pixels to spare. Read by this lane's author in screenshots at the minimum
  size in the light and the dark scheme (a remote section's menu, a commit's menu): the menu follows the bar's borders and
  colours in each, and its text is legible. The screenshots were deleted.
- **Nothing else changed.** The existing end-to-end cases for the files menu, the column headings' menu, Escape's order
  and a left click on a row run in continuous integration and are named in the audit; `context-menus.spec.ts` also
  asserts that the headings' menu and the files menu still open and this menu does not.
- **A blur is simulated**, by dispatching a `blur` event on the window: a real loss of focus is not guaranteed to reach
  the suite's window. The listener is the one a real loss reaches; a real loss is not observed.
- **The cost while scrolling** is the paired budgets verdict of the lane's run, in the audit.
