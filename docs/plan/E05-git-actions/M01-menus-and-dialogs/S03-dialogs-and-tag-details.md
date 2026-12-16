# E05-M01-S03 · The window's dialog, and an annotated tag's details

**Milestone:** E05-M01 · Menus, dialogs and read-only actions
**Lane:** `feat/e05-m01-s03-dialogs-and-tag-details`

An annotated tag's menu now starts with *View Details...*, which opens a dialog in the application's colours with the
tag's name, its tag object's and its commit's hashes, its tagger and date, and its message. A failure of the read shows
git's own message in the same dialog. Escape, Enter and *Close* close it, and while it is open nothing behind it takes
the pointer or a key. The dialog is one element for the window, which S04 reuses for the archive's failures.

## Reference behaviour, and what is this project's own

**Read from the reference extension's Marketplace page** by the orchestrator on 2026-12-14 (Git Graph 1.30.0 listing,
as the task file records it, repeated here in this project's own words):

- Viewing an annotated tag's details is a read-only action reached from the tag's menu; the details show its name, the
  tagger's email, the date and the message.
- Escape closes the active dialog, context menu or Commit Details View.
- Enter submits an open dialog, taking its primary action, which is the left button.

**Not observed; this project's choice.** The running extension's menus could not be reached, and the owner ruled on
2026-12-10 that the orchestrator decides what cannot be observed. The orchestrator's record of 2026-12-14 sets the first
group, and the task's author the rest:

- From the record: an entry that opens a dialog ends in an ellipsis; groups are split by dividers; the details dialog
  shows the name, the tagger's name and email, the date, the message and the tag object's and commit's hashes; a menu
  lists only actions that exist.
- An annotated tag's menu is *View Details...*, a divider, *Copy Tag Name to Clipboard*; a lightweight tag's stays the
  copy alone.
- The lines of the details dialog, in order: *Tag:*, *Object:* (the tag object), *Commit:*, *Tagger:* (`Name <email>`),
  *Date:* (as the Commit Details View spells a date, in the tagger's own offset); then the message, its line breaks and
  spaces kept. A tag object with no tagger has no *Tagger:* and no *Date:* line.
- The error dialog is titled *Unable to View Tag Details* and holds the failure's message whole. A cancellation shows
  nothing.
- The dialog is modal, centred, wholly inside the window, a long message scrolling inside it; it has one button, *Close*,
  at the left of its row; it closes on Escape, Enter and *Close*; a click outside does nothing; the focus moves in when
  it opens and goes back when it closes; a dialog asked for while one is open replaces its content.
- Escape closes the dialog and nothing else (an open Commit Details View stays open until a second Escape); an arrow does
  not move the open Commit Details View behind it.

## What was built

| piece | where |
| --- | --- |
| whether a tag is annotated, the *View Details...* entry | `src/contracts/context-menus.ts` |
| the request for a tag's details and its check | `src/contracts/tag-details.ts` |
| the question end to end | `src/ports/repository-reader.ts`, `src/adapters/git-repository-reader.ts`, `src/app/repository-protocol.ts`, `src/app/repository-host.ts`, `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/preload/bridge.ts`, `src/app/handlers.ts` |
| the window's one dialog | `src/ui/dialog.ts` |
| the two dialogs of the menus and their wiring | `src/ui/menu-dialogs.ts`, `src/ui/graph-context.ts`, `src/ui/renderer.ts` |
| the look | `src/ui/renderer.css` (classes beginning `dialog`) |

### Which tags are annotated

`labelTarget` of `src/contracts/context-menus.ts` reads `annotated` from the page: it looks for a reference of kind
`RefKind.Tag`, on the label's commit row, with the label's name, whose `RefFlag.AnnotatedTag` bit is set
(`isAnnotatedTag`). All three conditions are needed, because a branch can have a tag's name and the same tag name can be on
two rows, one annotated and one not; `context-menus-tags.test.ts` holds a page with each of those, so a mutant that drops
the kind, the name or the row is killed (the gate that proves it is the continuous-integration run named in the audit,
not run locally). `MenuAction` gained `'view-tag-details'`, which opens a dialog, so `entryText` spells it *View Details...*.

### The request and its main-process check

`tagDetailsRequestOf` accepts an object whose `name` is a non-empty string and answers a new object holding `name` alone,
as `copyTextRequestOf` does. The handler in `src/app/handlers.ts` runs it on the page's request and refuses one that is
not with `FailureKind.BadRequest`, asking the utility process nothing. The utility process builds `refs/tags/<name>`
itself (`tagDetails` of `src/app/repository-host.ts`), so the adapter's own check (`isRefName`, the `refs/tags/` prefix)
refuses any name that is not a tag's before git runs. The reply is dropped with a cancellation if another repository was
opened while the tag was read (`readOpen`).

### The dialog frame: a native `<dialog>`, and how its keys are kept

`src/ui/dialog.ts` builds one `<dialog>` for the window and opens it with `showModal()`, because the platform then makes
the rest of the page inert, which is what keeps the pointer and the keyboard from reaching a row or the open details.
Measured by the lane's cases in the built application (Electron, as the suite launches it): a mouse click on a row behind
the open dialog and a click in the corner of the window leave the dialog open and the details as they were
(`tag-details-keys.spec.ts`).

**Escape.** The platform closes a modal dialog on Escape, but the same `keydown` also reaches `src/ui/keys.ts` on the
document, which would close the Commit Details View in the same press. `keys.ts` does not change. As `src/ui/context-menu.ts`
does, one `keydown` listener on the document in the capture phase, acting only while the dialog is open, closes the
dialog on a plain Escape or Enter and calls `preventDefault` on the event, which `keys.ts` reads as "an inner control took
it" (`defaultPrevented`) and leaves alone. It also calls `preventDefault` on ArrowUp and ArrowDown, with or without a
modifier, which is what keeps the open details from moving. Probe 3 below measures this: with the listener not taking
Escape, the Escape case of `tag-details-keys.spec.ts` goes red.

**The content.** Built from elements and `textContent` only, so a name or a message is never read as markup; the lines are
a bold label and a value in `.dialog__line`, the message is `.dialog__text` with `white-space: pre-wrap`. The dialog is
empty of text when closed (a `close` event clears it). The frame holds no rule about which dialog shows what.

**The look.** `--raised`, `--line`, `--text-primary` and the `light-dark()` shadow of the context menu: no colour of its
own. `max-width` and `max-height` are 100 % minus 32 px, the body is `overflow: auto` and the title and buttons do not
shrink, so a long message scrolls inside and *Close* stays in view.

## Where the lint headroom came from

By ESLint's own counts (`max-lines` with `max: 0`, skipping blank lines and comments, over each file at the head; the limit
is 300): `src/ui/renderer.ts` 300 (298 at Base: the import and the call of `mountMenuDialogs` in `connectContext`, as the
task allowed; `connect` is unchanged at 46 lines), `src/app/repository-host.ts` 296, `src/app/handlers.ts` 289,
`src/ui/graph-context.ts` 124, `src/contracts/context-menus.ts` 170, `src/contracts/context-menus.test.ts` 275.

`answer` of `src/app/repository-host.ts` was at the complexity limit (10 of 10 at Base) and a tenth `case` would have failed
`gates:lint`. The questions that only read the open repository (`details`, `file-place`, `file-diff`, `directory-diff` and
now `tag-details`) moved, unchanged, into `answerRead`, a function of their own, and `answer`'s `default` calls it. Each
of them is one `if` that names its kind and returns what the same function returned from its `case` before; the last,
`tag-details`, is the return after the four, which the compiler types as the one kind left. What each question answers did
not change; after the edit `answer` has a complexity of 6, `answerRead` 5. The file's lines went from 282 to 296 net of that.

## Interfaces

**For S04, to show a failure's message or any other dialog.** `src/ui/menu-dialogs.ts` creates the window's one dialog and
mounts it; `mountMenuDialogs(shell, view)` returns `{ dialog, showFailure }`. `showFailure(title, message)` opens the dialog
with `title` and the message whole, line breaks kept, and no lines. `dialog.show({ title, lines, text })` opens any other:
`lines` are `{ label, value }` pairs and `text` is the body. S04's dialogs are added to `src/ui/menu-dialogs.ts`, which today
returns the two members from the one call `connectContext` makes; it will need the same `view` (a `ContextView`) to register
its own hook beside `onTagDetails`.

**For S05, the new `MenuAction`.** `'view-tag-details'`, which does not change once it lands, and the `tag` arm of
`MenuTarget`, now `{ kind: 'tag'; name; annotated }`.

**The channel.** `CHANNELS.tagDetails` (`'repository:tag-details'`), the bridge member `tagDetails(request: TagDetailsRequest):
Promise<TagDetailsResponse>`, the question `{ kind: 'tag-details', name }` and `RepositoryReader.readTagDetails`.

## What the end-to-end cases hold

`tag-details.spec.ts` compares each line of the dialog with what git says of the tag: `git cat-file -p` for the tagger,
`git rev-parse <tag>` for the object and `git rev-parse <tag>^{commit}` for the commit, for the fixture's annotated tag and for a
second one on another commit whose message is a subject, a blank line and a two-line body. The date is computed in the
spec from the tagger line's seconds and offset, not by `dateText`. The failure case removes the tag object's loose file
after the window has read the page, so that git itself fails, and asserts that the dialog's message contains the tag object's
hash and `refs/tags/<name>` and not git's English words. The task states, from its critic's run, that on git 2.56.0 the message is `fatal: missing object <hash> for refs/tags/<name>` and that those two strings hold on every git from 2.25; this lane ran git 2.56 only, so the claim for older gits is the task's and not measured here. The spec asserts no exit code and no wording. `tag-details-keys.spec.ts` holds Escape (the dialog closes, the details stay, a
second Escape closes them), Enter, *Close*, an arrow and a click behind the dialog, and the dialog's box inside a 720 by 420
window with 80 lines of message.

## Evidence

Read by this lane's author on 2026-12-15 in the application built at the head, on the repository `prepared()` makes,
on a machine shared with other projects. None of these readings is a wall-clock one.

- **Which tag the dialog shows.** The details of `v1-annotated` and of a second annotated tag on another commit are each
  compared with what git prints for them, by `tag-details.spec.ts`: the two tags' object hashes differ, and every line
  matches. Probe 6 (the utility process building `refs/heads/<name>`) turns the details case into an error dialog.
- **Escape's order.** `tag-details-keys.spec.ts` opens the details of a row, opens the dialog, presses Escape (the dialog
  closes, the details stay), presses Escape again (the details close); then Enter, then *Close*, each leaving the details open.
- **The pointer and the focus.** With the dialog open, a click on a row behind it and one in the window's corner leave it
  open and the details unchanged. The focus was read from `document.activeElement`: in the dialog's *Close* button at
  each of the 8 openings read (two sizes, two schemes, two tags); after Escape, 6 of the 8 readings found the body and 2
  found *Close* still the active element, read right after the key press. The menu entry that had the focus is removed
  when the menu closes, so the focus does not go back to it; it is on the body.
- **The look.** Screenshots of the dialog at 720 by 420 and 1280 by 800, in the light and the dark scheme, with a short
  message and with 80 lines, were read by this lane's author and deleted. The dialog is centred, inside the window, in the
  application's colours in each, the long message scrolls inside with *Close* in view. At 1280 by 800 in light, the backdrop
  dims the table. The native *Close* button is as the platform draws a button in each scheme.
- **Nothing else changed.** Run locally after the change, all passing: `context-menus.spec.ts`,
  `context-menus-closing.spec.ts`, `keyboard-escape-menu.spec.ts`, `keyboard-moves.spec.ts` and `window.spec.ts` (the
  bridge's members against `CHANNELS`' keys). The copy of a tag's name, the files menu and the column headings' menu were not
  tried by hand; the first is a case of `context-menus.spec.ts`, and the others are cases of the whole suite of the lane's
  continuous-integration run.
