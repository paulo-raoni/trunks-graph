# E05-M01-S04 · Saving an archive from a branch's or a tag's menu

**Milestone:** E05-M01 · Menus, dialogs and read-only actions
**Lane:** `feat/e05-m01-s04-archives`

A branch's, a remote branch's and a tag's menu now has *Create Archive...*. It opens the system's save dialog, modal to the
window. Once a file is chosen, the window's dialog names the running action (*Creating Archive*, the reference and the
file, no button) while git writes the file, closes, and on a failure other than a cancellation opens the error dialog
*Unable to Create Archive* with git's own message. S02's `writeGitArchive` is now reachable: it enters `repository.cjs`
for the first time.

## Reference behaviour, and what is this project's own

**Read from the reference extension's Marketplace page** by the orchestrator on 2026-12-14 (Git Graph 1.30.0 listing, as
the task file records it, in this project's words): creating a tar or zip archive at a branch or a tag is one of the
read-only actions; errors from git show in a dialog, and the running action's name is shown while it runs.

**Not observed; this project's choice** (the owner ruled on 2026-12-10 that the orchestrator decides what cannot be
observed). Everything else is the task author's decision:

- Which menus have the entry: local branch, remote branch (a remote's `HEAD` and a combined label's remote section
  included) and every tag. A commit, a stash and the uncommitted row have none.
- Its place: after *Select in Branches Dropdown* and a divider for a branch; after *View Details...* in the same group for
  an annotated tag; first for a lightweight tag; a divider before the copy in each.
- What is archived: the reference by its full name (`refs/heads/`, `refs/remotes/`, `refs/tags/`), its whole tree, from the
  repository's top level whatever folder was opened.
- The save dialog's title, its two types (TAR then ZIP), its default file name, and the format being the chosen file's
  extension without regard to case; any other name is refused before git runs.
- The running dialog and what follows it.

## What was built

| piece | where |
| --- | --- |
| the entry, `archiveReferenceOf` | `src/contracts/context-menus.ts` |
| the two requests and checks, the default name, the format | `src/contracts/archive.ts` |
| the write through the reader, from the top level | `src/ports/repository-reader.ts`, `src/adapters/git-repository-reader.ts`, `src/adapters/git-file-place.ts` (one export) |
| the question | `src/app/repository-protocol.ts`, `src/app/repository-host.ts`, `src/app/open-reads.ts` |
| the two channels and the pair kept between them | `src/app/archive-handler.ts`, `src/app/handlers.ts`, `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/preload/bridge.ts` |
| the dialog's running showing | `src/ui/dialog.ts` |
| the wiring | `src/ui/graph-context.ts`, `src/ui/menu-dialogs.ts` |

### Why the save dialog and the write are two channels

The window can name the running action only once the person has chosen a file, and only the main process can show the
system's dialog. And the page is not trusted: if one channel took a path, a page could name a path the person never chose.
So `CHANNELS.chooseArchiveFile` shows the dialog and keeps the pair (reference, chosen path), replacing any kept before, and
`CHANNELS.writeArchive` writes only a request equal to that pair, once, forgetting it as it asks the utility process. A
refused request does not forget the pair.

### Where the lint headroom came from

`src/app/repository-host.ts` was at 296 of 300 lines (ESLint's count, blank lines and comments skipped). The questions that
only read the open repository (`readOpen`, `details`, `filePlace`, `fileDiff`, `directoryDiff`, `tagDetails`) and
`answerRead` moved unchanged, but for taking the reader and a `current()` lookup of the open state as a first parameter, into
`src/app/open-reads.ts`, with the new `archive`. After the edit: `repository-host.ts` 220, `open-reads.ts` 135, `answerRead`
complexity 6 (5 at Base), `answer` 6. `src/app/handlers.ts` 291 (289 at Base; `registerHandlers` 49 lines, from 48).
`src/ui/dialog.ts` was at 50 of 50 lines in `createDialog`: the `keydown` listener moved into `takeKeys`, whose decision is
`takenBy` (complexity 9); `createDialog` is now 43 lines and the file 93. `chosen` of `src/ui/graph-context.ts` has complexity 8
(5 at Base: it now tests the archive action first and returns) and the file 141. `src/ui/menu-dialogs.ts` 84. `src/contracts/context-menus.ts`
180 with `menuGroupsOf` still at complexity 9; `context-menus.test.ts` 281.
The head comment of `handlers.ts` counted nine of twenty channels; counted again, twenty `ipcMain.handle` in that file
plus two in `archive-handler.ts` make twenty-two, and nine `context.client.ask` remain in that file.
`renderer.ts` is unchanged at 300.

### The dialog's running showing

`DialogContent` gains `running?: true`. The button row is hidden with the `hidden` attribute (`renderer.css`'s
`[hidden] { display: none !important }` wins over any `.dialog` rule, so no CSS changed), Escape and Enter are taken and
default-prevented as before but do not close it, and the arrows stay withheld. `Dialog.close()` closes it from code. A later
showing without `running` has its button again. One defect found on the way: the `close` event of a dialog is queued, so a
showing made right after `close()` (the error dialog after the running one) was cleared by the earlier close's handler; the
handler now clears only if the dialog is no longer open.

## Interfaces

**For S05:** the `MenuAction` `'create-archive'`, which does not change once it lands, and `archiveReferenceOf(target)`.

**For E05-M02, how to show a running action:** `dialog.show({ title, lines, text: '', running: true })`, then
`dialog.close()` when the work answers, in a `finally`; `saveArchive` of `src/ui/menu-dialogs.ts` is the model. While it
shows, Escape and Enter do nothing and the backdrop takes the pointer.

**The channels:** `CHANNELS.chooseArchiveFile`, `CHANNELS.writeArchive`, the bridge members of the same names, the question
`{ kind: 'archive', reference, format, output }` and `RepositoryReader.writeArchive`.

## What the end-to-end cases hold

`archives.spec.ts` checks first that the trees of `topic`, `origin/main` and `v1-annotated` differ from HEAD's, then that
a tar of `topic`, a zip of `v1-annotated` and a tar of `origin/main` equal the bytes of `git archive --format=<f> <full
reference>` run in the spec; a repository opened at its `deep` folder gives the bytes of the same command from the top level;
the save dialog's options (title, the two types in order, `showOverwriteConfirmation`, the three default names); a cancelled
dialog (empty path, and `canceled` with a path) writes nothing; a `.txt` path shows the refusal's message; the dialog's title
is observed to be *Creating Archive* by a `MutationObserver`; and a deleted tag shows a message containing `refs/tags/<name>`
and leaves the output absent. `archives-guards.spec.ts` calls the bridge from the page: no choice, another output, another
reference, a reference outside the prefixes, a second write of a written pair are each `bad-request` and write nothing, and
with no repository open the reply says so. `archives-running.spec.ts` holds the write channel with a replaced handler: the
title and two lines, no button, Escape twice and Enter leave it and an open Commit Details View open, and it closes on release.

The git failure assertion uses `refs/tags/<name>`, which no translation changes. `git archive` of a missing tag exits 128 with
`fatal: not a valid object name: refs/tags/<name>` on git 2.56.0.windows.4, as the task's author measured; that the name is in
the message on every git from 2.25 is the task's claim, and this lane ran git 2.56.0.windows.4 only.

## Evidence

Measured on the development machine, Windows (Portuguese interface), git 2.56.0.windows.4, Electron 44.3.0.

- **The real save dialog**, opened from a branch (`topic`), a remote branch (`origin/main`) and a tag (`v1-annotated`) in the
  built application. It was driven through Win32 messages sent from PowerShell to its controls (UI Automation exposed only the
  panes). In all three its title was *Create Archive*, its two types were *TAR Archive (\*.tar)* then *ZIP Archive (\*.zip)*
  with TAR selected, and it opened in the user's Documents folder. The default name `topic.tar` was read earlier by UI
  Automation, and for the other two it follows the unit-tested name rule, which this session did not read from the dialog.
  Names given to the dialog, read as the format of the file it produced by its magic bytes: `x` under TAR gave `x.tar` (tar);
  `y.zip` under TAR gave `y.zip` (zip); `a.tar` gave tar; `c.TAR` gave tar and kept its case; `b.zip` and `d.Zip` gave zip. So
  the format follows the extension the system returns, and a name typed with no extension under the first type came back with
  `.tar` appended, which the system did, so the refusal for an extension-less path is not met with the default type.
  **Not measured:** what a name typed without an extension gives under *ZIP Archive*, and whether `name.tar` under that type
  keeps its extension. Selecting the second type from outside the dialog changed the combo box's own selection (read back as 1), yet every run made that way returned a `.tar` file for a name with no extension, and it cannot be told whether the dialog's filter index followed, so those runs are not evidence about the ZIP type.
- **Which reference** is archived: in the built application, for `refs/heads/topic`, `refs/remotes/origin/main`,
  `refs/tags/v1-annotated` and the lightweight `refs/tags/light`, a tar and a zip each were opened (bsdtar for tar,
  `System.IO.Compression.ZipFile` for zip) and their entries compared with `git ls-tree -r --name-only <reference>`: every
  file of the tree was present, the extra entries were the folders, none of the four lists equalled HEAD's, and the one name
  that did not match as a string was the file with accented and non-Latin letters, whose spelling the listing tools printed in
  the console's code page; the byte comparison with `git archive` in `archives.spec.ts` is what holds that name. A `.zip` of the
  same references listed by `tar.exe` failed on that file name (`Archive entry has empty or unreadable filename`), so zip was
  listed with .NET.
- **The running dialog** on a repository of six random 64 MiB files, one commit, saved as zip: the dialog was on screen 59 ms
  after the choice and was gone 18.2 s after it, the file being 402 654 004 bytes. While it showed, Escape, Enter, Tab and
  Space each left it open.
- **The look**, read as screenshots (deleted) of the running and the error dialog at a viewport of 720 by 420 and 1280 by 800
  in the light and the dark scheme: the dialog sat centred and fully inside the window in all eight, its text was readable and
  the running one had no button. In the dark scheme the error dialog's *Close* button took the dialog's own dark button style;
  in the light scheme it showed as the browser's plain default button. That difference was seen once, in screenshots, and not
  looked into.
- **Nothing else changed:** the whole of `context-menus*.spec.ts`, `tag-details*.spec.ts` and `window.spec.ts` pass locally
  (21 cases), which hold the copies, *Select in Branches Dropdown* and *View Details...*; none of them was tried by hand.
- **The cost:** the eight paired budgets jobs of the run at the head were green with no second series needed. Read from the
  logs: `frames-scroll` mean frame work, Base median 3.778 and head 3.804 ms; `start-load` ten thousand commits, 230.9 and
  229.6 ms; `open-answering` round trips, 1713 and 1725. `start-open` and `start-empty` printed their cold-start figure as
  unmeasured on the runner and are carried findings.
