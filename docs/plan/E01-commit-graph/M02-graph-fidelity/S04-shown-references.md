# E01-M02-S04 · Which references are shown

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s04-shown-references`

Every tag, every stash and every commit only a tag reaches was always shown, and a remote's symbolic HEAD
(`origin/HEAD`) was never labelled, where the reference extension labels it by default. This slice gives each of those
a switch, and gives `origin/HEAD` its label. The Graph Options panel now holds four more checkboxes, each hiding or
including what it names at once.

## Reference behaviour, and what is this project's own

Observed by an observer context in Git Graph 1.30.0 under VS Code 1.104.1 on 2026-12-06, on a repository with the
extension's defaults and on one whose workspace settings hide tags and remote branches (the task file's *Reference
behaviour*, repeated in this project's own words).

**Observed:**

- With the defaults, tags have labels, a commit reachable only from a tag is a row carrying that tag's label, a stash is
  a row, `origin/HEAD` has a label, and the Show Remote Branches box is ticked.
- `origin/HEAD` is its own label on the commit it names, to the left of `origin/main`, looking like a remote branch
  label: the coloured square with the branch icon, then the full name in regular weight. It is never combined into
  `origin/main`.
- With tags hidden there is no tag label anywhere and the commit only tagged is absent; the stash still appeared. That
  hiding tags is what removes that commit is the observer's inference, as it has no other reference.
- With remote branches hidden there is no remote label, `origin/HEAD` included.

**The orchestrator's choices, for the owner to overrule** (labelled so in the task, not observed):

- **Show Commits Only Referenced by Tags off, Show Stashes off and Show Remote HEADs off** were not observed. A commit
  only a tag reaches is not read; there is no stash row, no stash label and no commit only a stash reaches; there is no
  remote HEAD label.
- **Label order**: stash, local branch (with its combined remotes), remote HEAD, remote branch, tag.
- **Where each switch is kept**: Show Tags, Show Commits Only Referenced by Tags and Show Stashes per repository, as
  fields of the repository's kept selection, because they change what git reads and the selection is the one record that
  reaches every read. In the reference, tag-only commits are kept per person; keeping them per repository here is the
  orchestrator's choice. Show Remote HEADs is kept per person, as an option of the graph, because hiding a label changes
  nothing git reads.
- **The controls and their wording** (*Show Tags*, *Show Commits Only Referenced by Tags*, *Show Stashes*, *Show Remote
  HEADs*): the reference sets these in its settings, not from the graph.
- **Every switch is on by default**, as in the reference's defaults. Tags and stashes are what the application already
  showed; `origin/HEAD` gains its label.

## What was built

### The selection

`BranchSelection` (`src/contracts/ipc.ts`) gains three optional fields, `showTags?: boolean`,
`showCommitsOnlyReferencedByTags?: boolean` and `showStashes?: boolean`. **An absent field reads as `true`**, so every
record kept before this slice, every literal in the suites and an open that says only `showRemoteBranches` keep their
meaning. `OpenRepositoryRequest` and `openingSelection` did not change.

`src/contracts/shown-references.ts`, exported through `src/contracts/index.ts`:

```ts
interface ShownReferences {
  readonly showRemoteBranches: boolean;
  readonly showTags: boolean;
  readonly showCommitsOnlyReferencedByTags: boolean;
  readonly showStashes: boolean;
}
function shownReferences(selection: BranchSelection): ShownReferences;
function walksTags(selection: BranchSelection): boolean;
```

`shownReferences` resolves each optional field: `true` unless it is exactly `false`. `walksTags` says whether the walk of
every branch names `--tags`: true only when both `showTags` and `showCommitsOnlyReferencedByTags` resolve to true.

`src/contracts/branch-menu.ts`: `selectionOf(menu: BranchMenu, shown: ShownReferences): BranchSelection` builds a
selection holding all four flags, and `sameSelection` compares the four resolved flags and the branches, so toggling
any switch asks for a page. `src/contracts/kept-selection.ts`: `keptSelection` keeps each of the three that is a boolean,
leaves an absent one absent and refuses a record where one is present and not a boolean; `survivingSelection` carries
every field it is given. `src/app/selections.ts` needed only a sentence corrected.

The slices that follow read these. S08 (a commit's tags and stashes in the tooltip) should take the shown flags through
`shownReferences`; S05 (reflog commits, first parent only) adds reads to the same walk, in `revisionArgs`.

### The read

`revisionArgs` names `--tags` on every branch only when `walksTags(selection)`. `referenceArgs(repositoryPath: string,
showRemoteBranches = true, showTags = true)` lists `refs/tags` only when `showTags` is true. `readGitPage` does not run
`git stash list` when stashes are hidden and goes on with an empty list, so there is no stash row, no stash reference, no
stash base walked and no extra commit asked for per stash. **A selection with none of the three fields, or all three
`true`, gives argument lists identical to Base's**; the existing fixture suites and both golden images are unchanged.

With Show Tags on and Show Commits Only Referenced by Tags off, the tags are still listed as references, so a tag a branch
reaches keeps its label; a tag only it reaches points at no loaded commit and is not drawn.

### The option for remote HEADs

`GraphOptions.showRemoteHeads: boolean`, default `true`, kept per person with the others; an absent field reads as the
default and a present non-boolean refuses the record. `keptGraphOptions` was at the complexity limit (10), so its field
checks moved into `checkedOptions`, and the module's header now describes the recipe for a list option and a boolean one.

The label: `LABELLED_KINDS` in `src/ui/row-model.ts` gains `RefKind.RemoteSymbolicHead` between the local and the remote
branches, so `origin/HEAD` sits to the left of `origin/main`. `rowViewAt` leaves remote HEAD labels out when the option is
false. The known remotes S03's `combineLabels` needs are still collected in the remote-branch pass whatever the option says, so
combining does not change. The class is `ref ref--remote-head` (`src/ui/row-element.ts`): the label shape of a remote
branch, branch icon and regular weight, so no stylesheet rule was needed. The walk of the reference block per row is now
five times the reference count, four while remote HEADs are hidden.

### The checkboxes

`src/ui/shown-references.ts` builds the three per-repository checkboxes (`mountShownReferences`), each a
`label.bar__label` around an `input[type=checkbox]`, indeterminate and disabled until a repository is shown. The Show
Remote HEADs checkbox is built by `src/ui/graph-options.ts` (`switchOf`, a second builder beside `rowOf`) and disabled
until `show` is called. The panel's order is Date Type, Date Format, Branch Labels, Show Remote Branches, Show Tags, Show
Commits Only Referenced by Tags, Show Stashes, Show Remote HEADs. The accessible names are exactly those words. A change
leaves the panel open, and Escape on one is the panel's alone, as on the others.

The renderer's session holds one `ShownReferences` in place of its boolean, an open sets the boxes from the selection its
page was read under, and a change goes through `choose`. `src/ui/renderer.ts` was at the 300-line limit: **`report`, `run`
and `keeping` moved, unchanged, into `src/ui/reporting.ts`** to make room (the renderer ends at 293 counted lines). In
`src/ui/shell.ts`, a small `mountPanel` builds the panel and the checkboxes so that `mountShell` stays within 50 lines.

## Measurements

Each was taken on 2026-12-08 by this slice's executor on the development machine, which is shared.

- **The panel at the window's minimum size** (720 by 420, set through the main process, a repository open, `remotes` and
  `chaos` alike): the window's content was 704 by 355; the open panel's box x 253.3, y 39, 310.8 wide and 247 high, so its
  right edge is at 564 and its bottom at 286, inside the window; the bar's scroll width equalled its client width (704)
  and the document did not scroll sideways. Looked at in a screenshot in both colour schemes: eight controls, the four
  checkboxes below Show Remote Branches, all legible.
- **`origin/HEAD` beside `origin/main`**, on `remotes`, in both colour schemes: the two labels sit side by side on one
  row, `origin/HEAD` first, each a coloured square with the branch icon and the full name in regular text, not combined.
  On `chaos` the labels were asserted by the end-to-end case by scrolling a screen (20 rows) at a time until `origin/main`
  was on screen.
- **Complexity** (eslint's `complexity`, measured at the head with the command of the task): `keptGraphOptions` 4 (was
  10), `checkedOptions` 9 (new), `keptFlags` 4 (new), `keptSelection` 8 (was 7), `survivingSelection` 3,
  `shownReferences` 1, `walksTags` 2, `sameSelection` 2, `selectionOf` 2, `labelsOn` 8 (unchanged), `readShownStashes` 3
  (new), `readGitPage` 7, `revisionArgs` 7, `referenceArgs` 5.
- **Size** (`npm run gates:size`, production build): at Base main.cjs 15963, repository.cjs 52856, renderer.js 59908,
  preload.cjs 1750, renderer.css 18600; at the head 16324, 53295, 61334, 1750 and 18600. The budgets moved once, in
  `scripts/gates/size-budget.json`, under `comment-e01-m02-s04`.
- **The cost while scrolling, and the continuous-integration run's verdicts**, are in the lane's audit, read from the
  run's log.
