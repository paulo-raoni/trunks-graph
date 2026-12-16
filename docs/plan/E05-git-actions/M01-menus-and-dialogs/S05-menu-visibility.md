# E05-M01-S05 · Which entries the menus show

**Milestone:** E05-M01 · Menus, dialogs and read-only actions
**Lane:** `feat/e05-m01-s05-menu-visibility`

The Graph Options panel now ends in five groups, *Commit Menu*, *Branch Menu*, *Remote Branch Menu*, *Tag Menu* and *Stash
Menu*, each holding one checkbox per entry of that menu, thirteen in all. Unchecking one hides that entry from that menu at
the next right-click, and the choice is kept with the graph's other options across restarts. Nothing is hidden by default.

## Reference behaviour, and what is this project's own

**Read from the reference extension's Marketplace page** (Git Graph 1.30.0 listing) by the orchestrator on 2026-12-14 and
by the task's author on 2026-12-16, in this project's words: its settings list has an entry *Context Menu Actions
Visibility*, which lets a person customise which context menu actions are visible. The page says nothing more; the
setting's shape and keys are documented only in the project's wiki, which `AGENTS.md` section 1 keeps off-limits, and the
orchestrator could not observe it in the running extension (a menu needs a right-click).

**Not observed; this project's choice** (the owner ruled on 2026-12-10 that the orchestrator decides what cannot be
observed). Everything else is the task author's decision:

- What can be hidden: one entry of one menu, named by its menu and its action, so hiding *Copy Branch Name to Clipboard* in
  the branch menu leaves it in the remote branch menu. Five menus, thirteen entries.
- What hiding does: the entry is not listed; a group left with no entry is not listed either, so no divider stands at an
  end or beside another; a menu with every entry hidden does not open; *Select in Branches Dropdown* is hidden whether it
  reads *Select* or *Unselect*; a hidden entry is never shown disabled.
- The control: a `fieldset` per menu whose `legend` is its title, a checkbox per entry labelled with the entry's text
  without its ellipsis, checked meaning shown, disabled until the options are shown.
- **Why an unknown key is dropped and not refused.** The key set grows with every later milestone of E05, and every build
  reads the same `graph-options` file under one user-data folder (an inference from `src/app/main.ts`, not run with two
  builds). `openGraphOptionsStore` answers a refused record with the defaults, which the next choice writes back over the
  file, so refusing would make an older build reset every graph option on meeting a newer build's key and then overwrite
  the newer record. Dropping costs one entry, which shows again after an upgrade. A list that is not a list of strings is
  refused whole, as any record holding a field not of its kind is.

## What was built

| piece | where |
| --- | --- |
| the keys, how a stored list is read, how one box changes it, the filter of a menu | `src/contracts/menu-visibility.ts` |
| `menuActionText`, the entry's text without an ellipsis | `src/contracts/context-menus.ts` |
| the option `hiddenMenuActions`, its default and its check | `src/contracts/graph-options.ts` |
| the filter at the right-click, with the options in force | `src/ui/graph-context.ts` |
| the five groups of boxes | `src/ui/menu-controls.ts`, mounted by `src/ui/graph-options.ts`, one rule of `src/ui/renderer.css` |
| the registries | `scripts/gates/module-manifest.json`, `scripts/gates/size-budget.json`, `test/contract/shapes.snapshot.txt` |

### Why the hidden list is in the graph's options record and not a store of its own

The record, its check (`keptGraphOptions`), its store and its two channels already exist, and the store keeps whatever
`keptGraphOptions` answers. A new field in the record adds no channel, no file and no store: `src/app/` is unchanged. The
list is applied by the window from the options it already holds: `ColumnState.options` of `src/ui/column-header.ts` is
replaced by `setOptions` on every choice, `TableState` extends it, and `listenRows(parts, state)` type-checks with
`src/ui/graph-table.ts` (299 of 300 lines) unchanged.

### One departure from the task: `menu-visibility.ts` imports nothing, not even a type

The task has `src/contracts/menu-visibility.ts` import `MenuTarget` and `MenuGroups` from `./context-menus` as types. The
first version did, and `npm run gates:boundaries` reported three `no-circular` errors: `graph-options.ts` imports
`menu-visibility.ts`, which imported `context-menus.ts`, which reaches `graph-options.ts` through `branch-menu.ts`,
`shown-references.ts` and `ipc.ts` (`tsPreCompilationDeps` is on in `.dependency-cruiser.cjs`, so a type import counts). So
`visibleGroupsOf` is generic over what it reads, `target: { kind: string }` and items with an `action: string`, and answers
the same groups type it was given; `MenuTarget` and `MenuGroups` satisfy it, and a call with them returns `MenuGroups`
(`menuOpened` is the only caller).

### Where the lint headroom came from

ESLint's own count (`max-lines`, `max-lines-per-function` and `complexity` set to report everything, blank lines and comments
skipped), at the head. `src/contracts/graph-options.ts` 238 (224 at Base): `checkedMenus` is a function of its own, complexity
3, 7 lines, called by `checkedLater` (complexity 4, 10 lines, from 3), and `checkedOptions` is untouched at complexity 10.
`src/contracts/context-menus.ts` 183 (180). `src/contracts/index.ts` 233 (225). `src/ui/graph-context.ts` 148 (141),
`menuOpened` 29 lines (24), complexity 7 as at Base. `src/ui/graph-options.ts` 230 (216): `mountGraphOptions` would have been
55 lines with the new controls built in place, so the look's callback moved into `appendedControls`, which builds the three
controls the panel appends after its own (look, muting, menus) and answers them as a list; `mountGraphOptions` appends their
elements with one `flatMap` and shows them in one loop, and is 45 lines (48 at Base). `src/ui/menu-controls.ts` 67 and
`src/contracts/menu-visibility.ts` 54 are new. `graph-options.test.ts` is unchanged at 295: its `LOOK` record gained one
property on an existing line, and the field's own cases are in the new `graph-options-menus.test.ts`.

## Interfaces

**For E05-M02 and E05-M03.** Adding an action to a menu adds its key to `MenuActionKey` and to `MENU_ACTION_KEYS` of
`src/contracts/menu-visibility.ts`, in the place the menu lists it. The test `MENU_ACTION_KEYS are exactly the entries the
menus list` of `menu-visibility.test.ts` compares the list with `menuGroupsOf`'s answer for one target of each menu (a
branch both checked and not, an annotated tag) and goes red when they differ. The panel's boxes follow from the list; the
label is `menuActionText(action)`. A new menu (the uncommitted row's, E05-M03) adds its name to `MenuName` and a title to
`MENUS` of `src/ui/menu-controls.ts`.

**Exposed through `src/contracts/index.ts`:** `MenuName`, `MenuActionKey`, `MENU_ACTION_KEYS`, `hiddenMenuActionsOf`,
`withMenuAction`, `visibleGroupsOf`, `menuActionText`, and `GraphOptions.hiddenMenuActions`.

## What the tests hold

`menu-visibility.test.ts` (37 cases with `graph-options-menus.test.ts`) holds the module at full coverage: the key list against
the menus, the order and the folding of duplicates, an unknown key dropped, a non-list and a list holding a non-string
answering `null`, the filter's key being menu and action together (hiding `branch:create-archive` leaves the remote branch
menu whole), empty groups dropped at both ends and between two, and every entry hidden answering nothing.
`graph-options-menus.test.ts` holds the field in `keptGraphOptions`: absent reads as nothing hidden and keeps the record's
other fields; an unknown key dropped with the rest kept; duplicates folded; the canonical order; a string, an object, `null` and a
number each refusing the record; a number in the list refusing it.

`menu-visibility.spec.ts` holds, in the built application, the thirteen boxes checked with nothing chosen and the five menus
as `context-menus.spec.ts` reads them; *Create Archive* unchecked in the tag menu (`v1-annotated`: *View Details...*, divider,
copy; `light`: the copy alone; `topic`'s branch menu whole); two entries of the branch menu unchecked (`topic`: the copy alone,
`origin/main`'s menu whole); *Select* and *Unselect*; both entries of the stash menu unchecked (no menu, and the page's
`contextmenu` default not prevented, read by a listener on the document); and a hidden entry checked again back in place.
`menu-visibility-kept.spec.ts` holds a choice kept across two launches on one user-data directory, and the bridge: an unknown key
dropped and the rest kept in the reply and in the file, and a string and a list holding a number each leaving the reply and the
file as they were. `graph-options.spec.ts` changed in two lines: its Tab count to *Theme* rose by thirteen.

## Evidence

Measured on the development machine, Windows, Electron 44.3.0, on the built application driven through Playwright's
Electron driver from a throwaway spec (deleted, with its screenshots).

- **The filter, one entry of each menu hidden at a time**, read as the menu was drawn: commit without *Copy Commit Hash*
  listed only *Copy Commit Subject to Clipboard*; branch without *Create Archive* listed *Select in Branches Dropdown*,
  a divider, *Copy Branch Name to Clipboard*; remote branch without *Select in Branches Dropdown* listed *Create Archive...*,
  a divider, the copy; annotated tag without *View Details* listed *Create Archive...*, a divider, *Copy Tag Name*; stash
  without *Copy Stash Name* listed *Copy Stash Hash* alone.
- **One group left, and none:** the branch menu with *Select* and *Create Archive* hidden listed the copy alone, with no
  divider element; with all three hidden the right-click left the menu element hidden with no child, and no other menu
  took its place.
- **The panel's look**, read as screenshots (deleted) at 720 by 420 and 1280 by 800, in the light and the dark scheme
  (`emulateMedia`), scrolled to the last group: the five legends, the boxes and their labels were legible and nothing was
  cut. Measured in the same runs: the panel inside the window, no sideways scroll in the window or the panel, every label
  20 px high (one line) and every group 297 px wide, at 330 by 299 px at the minimum and 330 by 679 at 1280 by 800, scrolling
  its own content in both.
- **The keyboard:** from *Mute Non-Ancestors of HEAD*, thirteen presses of Tab reached the boxes in the panel's order, *Commit
  Menu / Copy Commit Hash to Clipboard* to *Stash Menu / Copy Stash Hash to Clipboard*; Space on the last one unchecked it;
  Escape closed the panel and the *Graph Options* button had the focus.
- **Kept across a restart:** the file `graph-options` held `branch:create-archive` after the choice, and after the second
  launch the *Branch Menu* box *Create Archive* was unchecked, the *Remote Branch Menu* one checked, and `topic`'s menu read
  *Select in Branches Dropdown*, a divider, *Copy Branch Name to Clipboard*.
- **Nothing else changed:** with nothing hidden, the five menus read as `context-menus.spec.ts` reads them (the first case
  of `menu-visibility.spec.ts`). The cases that press each entry (the copies, *Select in Branches Dropdown*, *View
  Details...*, *Create Archive...*) are `context-menus.spec.ts`, `tag-details*.spec.ts` and `archives*.spec.ts`, which ran in
  continuous integration (see the audit); none was tried by hand.
- **The cost:** no row write and no open reads the hidden list: it is read in `menuOpened`, which runs on a right-click.
  Read by `grep -rn hiddenMenuActions src` outside tests: the only readers in `src/ui/` are `menuOpened` and the panel's own boxes. The paired budgets' verdicts and the mutation score are in the audit, from the logs of the run at the head.
