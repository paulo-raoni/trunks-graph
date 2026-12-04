# E04-M02-S06 · The file at a revision, and against the working file

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S06 the file at a revision and
against the working file

A file's context menu in the Commit Details View now offers up to three views of the file, each drawn in the diff view
of S05: `View Diff` (what a click on the row shows), `View File at This Revision` (the whole text of the file as the commit
holds it) and `View Diff with Working File` (the diff from the file at the commit to the file in the working folder). No
new view and no new channel: the request of S04 gained one field, `compare`, and the reader gained two reads.

Every measurement below was taken by this slice on 2026-12-03 on the development machine with git 2.56.0.windows.4,
by `npx vitest run --config vitest.fixtures.config.js src/adapters/git-file-revision.spec.ts` (27 cases, on scratch
repositories the suite builds and removes, and on the `stashes` fixture) and by the end-to-end cases of
`test/e2e/diff-view-revision.spec.ts` in the project's Electron, unless it names another author.

## What comes from the Marketplace page and what is a choice

- **From the Marketplace page of Git Graph** (the task's author read it on 2026-12-03, and recorded it in the task; this
  slice did not read the page again): the listing says that a click on a changed file in the Commit Details View opens its
  diff in the host editor, and the settings list describes a tab that shows a file as it was at a given revision. Nothing
  else of the reference was found there: the names of its menu entries, which files offer which, and any diff with the
  working file. The page's Changelog tab was not read. The reference's file context menu was never observed
  (`S10-changed-files.md`).
- **No label was taken from the reference's interface, which was never observed.** Each label traces to where this project
  got the idea of the view, and the wording is this project's own:
  - `View Diff`: the listing's sentence that a click on a changed file opens its diff;
  - `View File at This Revision`: the settings list's description naming a tab that shows a file at a given revision;
  - `View Diff with Working File`: `docs/PLAN.md` §2, "the diff with the working file can be shown".
- **Choices of this project:** the three labels and their order (the changes first, so that the entry a click would have
  made is the first of the menu); which file offers which entry (the table below); the sentences of the two new views and
  the head each draws; that the file at a revision is shown as plain uncoloured lines with the new column numbered from
  1; that the working file is compared at the commit's own path (a rename is not followed); every wording of a refusal.

## Which file offers which entry

| the file is | `View Diff` | `View File at This Revision` | `View Diff with Working File` |
| --- | --- | --- | --- |
| modified, added, renamed, copied or type-changed, in a commit or a stash | yes | yes | yes |
| untracked, in a stash | yes | yes | yes |
| deleted, in a commit or a stash | yes | no (nothing of it exists at the commit) | no |
| any file of the uncommitted changes | yes | no (its revision is the working file, which *Open File* opens) | no |

A stash's untracked file offers `View Diff with Working File` although it is nearly always refused or shown as deleted: its
working copy, when there is one, is usually untracked too, and git compares the third parent with the files the index
tracks (measured below). It is offered because the rule is by kind of file and not by what the disk holds, which a menu
cannot know without reading it. For that file the hash in the head is the stash's, while the text comes from the stash's
third parent, which is where git keeps a stash's untracked files.

## The request, the rules and the head

`FileDiffRequest` (`src/contracts/file-diff.ts`) gained the required field `compare: FileCompare` (`'changes'`,
`'at-revision'`, `'with-working-file'`). `fileDiffRequestOf` accepts it only as one of the three, accepts the last two only
with a target of kind `commit` and an `oldPath` of `null`, and answers a new object of the five fields. The check is one
function and one helper (`compareOf`), under the lint's complexity limit.

`src/contracts/diff-rows.ts`, pure and under the mutation gate: `fileDiffRequestFor(target, file, compare)` (the last two
leave `oldPath` out), `fileViewsOf(target, file)` (the table above), `diffRowsOf(diff, compare)` (at a revision: one
`context` row per line, `oldNumber` `null`, `newNumber` from 1, no hunk row), `diffNotesOf(diff, compare)` and
`diffTitleOf(request)`. Stryker over `diff-rows.ts` alone: 140 mutants, all killed; over `file-diff.ts` alone: 59, all
killed (`npx stryker run --mutate <file>`, 2026-12-03, locally; the full gate is continuous integration's).

The sentences, this project's wording:

| `compare` | no line | old side lacks a final line feed | new side lacks one | cut at a bound |
| --- | --- | --- | --- | --- |
| `changes` | `No line of this file changed.` | `The old file does not end with a line feed.` | `The new file does not end with a line feed.` | `Only the first part of the diff is shown: …` |
| `with-working-file` | `The working file is the same as at this revision.` | `The file at this revision does not end with a line feed.` | `The working file does not end with a line feed.` | the same |
| `at-revision` | `The file is empty.` | none | `The file does not end with a line feed.` | `Only the first part of the file is shown: it stops at 5000 lines or 1048576 bytes.` |

A binary reply says `Binary file: its content is not shown.` alone, whichever view. The head is `<path>` (or
`<oldPath> → <path>`) for the changes, `<path> at <hash7>` at a revision and `<path>: <hash7> against the working file`
for the diff with it, `<hash7>` being the first seven characters of the target's hash.

## The reading

`src/adapters/git-file-diff.ts` takes the revision from `diffPairOf` in both new cases: the commit itself, or a stash's
third parent for its untracked file. Nothing under `src/core/` changed (`src/core/parse/file-diff.ts` is at the lint's
limit of 300 lines).

- **A target that is not a commit** is refused by the main process (`fileDiffRequestOf`) and again by the reader, which
  answers `A file at a revision, or its diff with the working file, is read only for a commit.` after the one
  `git rev-parse` that finds the place and before any other git (measured: one git process, for each new `compare`, tracked
  and untracked).
- **At a revision**: one `git cat-file blob <revision>:<path>` (`fileAtRevisionArgs`), its output pushed into the parser the
  untracked file uses and finished with `unread` `false`, so the bound and the binary rule are the untracked file's. No
  filter and no textconv is applied: the bytes are the commit's. Two git processes. A failure with an exit status (a path
  the commit does not hold, a submodule's entry) is answered ``\`<path>\` is not a file at that commit.``.
- **Against the working file**: a `git cat-file -t :0:<path>` first. When the index holds no entry at stage 0 and the disk
  holds a file or a link there, the reply is ``The index holds no single entry for `<path>`: it is untracked, or in a
  merge conflict, so git cannot compare it with the working file.`` (see the measurement below: git would call the file
  deleted). Otherwise `readPatch` with the commit against the working tree and no old path, so renames are not followed.
  When git prints nothing the reply is a diff with no hunk, by giving the parser a section of its own first, as `readMove`
  does. Three git processes (`rev-parse`, `cat-file -t`, `diff`).

### What each read answers, measured

`src/adapters/git-file-revision.spec.ts` holds each reply whole against a scratch repository of two commits, and the
`stashes` fixture:

- **At a revision.** A modified file: the commit's own lines, not the parent's (`one`, `TWO`, `three` at the second commit,
  `two` at the first). An added file; a renamed file at its own path; an empty file (no hunk); a file with no final line
  feed (the line is held, `newLacksFinalNewline` is true); a file with a NUL among its first bytes (`binary`, no hunk); a
  symbolic link (the one line it holds, the path it names, no final line feed); a stash's untracked file read from the
  stash's third parent (its lines, two git processes). Refused, with the sentence above: a path the commit does not hold
  and a submodule's entry (the case holds that git ends with an exit status for both, which is what the reader answers as
  the refusal; the message git printed for the submodule, `fatal: git cat-file <revision>:<path>: bad file`, is the task's
  author's measurement, not repeated here).
- **Against the working file.** A file with a staged and an unstaged edit: both in one hunk, the working side being the
  working tree's file and not the index's. The commit named and not its parent (the same working file gives a different
  diff against the first commit). A working file equal to the commit's: no hunk, for a modified, an added and a renamed
  file. A working copy with carriage returns under `core.autocrlf=true` (set through `GIT_CONFIG_*` for the run): no
  hunk, git reading the working file through its clean filter. Two binary files that differ: `binary`, no hunk. A file
  deleted from the working folder with the index still holding it: all its lines removed. A file the index lets go of
  and the disk holds (untracked in the working folder, or `git rm --cached`): refused. A file in a merge conflict
  (built by a real `git merge` that stopped, so the index holds it at stages 1 to 3 only): refused. A path neither in the
  index nor on the disk: left to git, which shows it as deleted. A stash's untracked file: shown as wholly deleted, its
  working copy not being there.
- **Past each bound.** At a revision, a file of 5001 lines holds 5000 and says it was cut; a file of 1100 lines of 1001
  bytes holds `floor(1048576 / 1001)` = 1047 and says it was cut. Against the working file, a diff of 5001 lines holds
  5000 and says it was cut.

The author of the task measured, before this slice (2026-12-03, in a scratch repository, recorded in the task and not
repeated here): `git diff <stash>^3 -- u.txt` with `u.txt` on the disk and not in the index showed it as deleted, which is
why the untracked check exists, and `git cat-file -t :0:u.txt` for it exits 128.

**Not handled:** a file marked `skip-worktree` or `assume-unchanged`, whose working copy git may not read; no case is
built for it. **Not in scope, as the task says:** following a rename to the working file's current place; an entry for a
deleted file beyond `View Diff`; a menu on a folder's row; keys, a hover text and the eye mark for the entries.

## The menu and the view

`fileEntries` (`src/ui/file-menu.ts`) builds a file's menu: one entry for each of `fileViewsOf(target, row)`, then the
entries of `row.actions` as before. It moved there from `src/ui/file-pane.ts`, which had room for nine lines under the
lint's limit of 300 and needed more: the pane keeps one call of it. Choosing a view calls `PaneListeners.file(row, target,
compare)`, which is what a click calls with `'changes'`, so the last request wins by `openDiff`'s token, the view replaces
what it shows, and it closes, takes its keys and places the area as S05 built. `diff-body.ts`'s `draw` is handed the
request's `compare` and asks `diffRowsOf` and `diffNotesOf` itself, so the reply stays `git`'s `FileDiff` and no row is
made twice.

## The probes

Each gate this slice adds or relies on was watched failing with its probe planted and green with it removed (2026-12-03):

| probe | where | result |
| --- | --- | --- |
| `fileDiffRequestOf` accepts `'at-revision'` for the uncommitted changes | `src/contracts/file-diff.ts` | `file-diff.test.ts` 1 failed of 17 |
| `fileViewsOf` offers the new entries for a deleted file | `src/contracts/diff-rows.ts` | `diff-rows.test.ts` 1 failed of 42 |
| `diffRowsOf` at a revision keeps the hunk row | `src/contracts/diff-rows.ts` | 1 failed of 42 |
| the hash in the head is eight characters | `src/contracts/diff-rows.ts` | 2 failed of 42 |
| the reader reads the parent in place of the commit | `src/adapters/git-file-diff.ts` | `git-file-revision.spec.ts` 8 failed of 25 |
| git's empty output falls to the refusal (no priming section) | `src/adapters/git-file-diff.ts` | 2 failed of 25 |
| the untracked check dropped | `src/adapters/git-file-diff.ts` | 3 failed of 25 |
| the new argument list not listed | `src/adapters/git-colour.spec.ts` | 1 failed of 14 |
| the contract changed, snapshot not re-recorded | `npm run gates:contract` | 3 findings, then `contract: ok` after `npm run contract:record` |
| every menu entry opens the changes | `src/ui/file-menu.ts` | `diff-view-revision.spec.ts` 5 failed of 6 |
| the entry bypasses `openDiff`'s token | `src/ui/diff-open.ts` | 1 failed (the order case), 5 passed |
| one row written through `innerHTML` | `src/ui/diff-body.ts` | 1 failed (the markup case), 5 passed |
| `fileDiffRequestOf` accepts a request with no `compare` | `src/contracts/file-diff.ts` | `file-diff.spec.ts` 1 failed |
| a module not in the manifest enters `renderer.js` | `src/ui/zz-probe.ts` (planted, removed) | `gates:size`: `renderer.js contains src/ui/zz-probe.ts, which its manifest entry does not name` |
| a budget passed | `npm run gates:size` before the budgets moved | `main.cjs`, `repository.cjs` and the total over their budgets, then `size: ok` |

The probes of the first four rows were planted by a script that changes one line of the file, runs the single suite and
restores the file; the end-to-end probes rebuilt the application each time.

## Sizes

`npm run gates:size`, production build, at Base 76d0f63 (a scratch copy made with `git archive`, which is not a worktree)
and at this lane's head: `main.cjs` 13829 → 14067 (+238), `repository.cjs` 48680 → 49741 (+1061), `renderer.js`
51959 → 53275 (+1316, inside its budget), `preload.cjs` 1516 → 1516. `main.cjs` and `repository.cjs` exceeded their budgets
and moved once, by the growth and no more (`comment-e04-m02-s06` of `scripts/gates/size-budget.json`), the total by
the sum, 155207 → 156506. `renderer.css` and `index.html` did not change. No module was added to any bundle, so the module
manifest did not change.

## Seen

The built application, on the `details` fixture and on a repository of the lane's own (a commit of a file of 6500 lines,
a file that differs in the working folder, one that does not, and a file the index let go of), in the light and the dark
scheme: the menu, a file at a revision, the diff with the working file, a binary file at a revision, the truncation note
of the long file, the no-change sentence and the refusal. Nothing was changed after looking: the notes and the refusal
read as the other messages of the view do, and the head names the revision in both schemes. The screenshots were taken
outside the worktree and deleted; none is committed.
