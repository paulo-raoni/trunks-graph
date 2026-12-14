# E01-M02-S03 · Combined branch labels

**Milestone:** E01-M02 · Graph fidelity
**Lane:** `feat/e01-m02-s03-combined-labels`

A person could not tell a local branch that has a remote from one that has none, found the branch names drawn inside
dotted boxes, and found a text cursor where a hand was expected (E07-M01's dropped slice, carried as C-26 and moved
here). This slice draws every label as the reference extension does, a square of the lane's colour holding an icon and
then the name on a dark background, shows a local branch and the remote-tracking branches of its name on the same commit
as **one** label of several sections, adds the option that turns that off, and sets the pointer over the rows and the
labels as the owner observed it.

## Reference behaviour, and what is this project's own

Observed by an observer context in Git Graph 1.30.0 under VS Code 1.104.1 on 2026-12-06, and by the owner on 2026-12-07
for the pointer (the task file's *Reference behaviour*, repeated in this project's own words).

**Observed:**

- Every branch label, local or remote, is a square in the lane's colour holding a white branch icon, then the name on a
  dark background, inside a thin rounded outline. A tag label is the same with a white tag icon, and an annotated and a
  lightweight tag looked identical. A stash's label is the shape it already had.
- A local branch and the remote-tracking branch of **the same name on the same commit** show as one label of two
  sections sharing one outline: the coloured square and the local name, a thin vertical divider, then the remote's name
  alone, `origin`, in italic. A remote-tracking branch on another commit is its own label with the full name,
  `origin/main`, in regular text. With the reference's setting off, the two are separate labels, each complete, the
  remote reading `origin/same`.
- Hovering a label showed no change to the label and no tooltip within about two seconds.
- The pointer, observed by the owner: over a commit's row, the uncommitted row among them, a hand, except over a
  reference label and over a commit's vertex, where it is not a hand. In the open details area the hand shows only over
  a file of the changed-files list, a link and the area's corner buttons.

**The orchestrator's choices, for the owner to overrule** (labelled so in the task, not observed):

- **No dashed or dotted outline on any label.** An inference from the observed thin rounded outline on every label.
- **Two remotes with a branch of the local's name on the same commit** are both joined to the local label, each as a
  section of its own, in the order of the reference block.
- **A remote name that holds a slash**, and a remote label that could join two locals. References are stored without
  their remote's boundary, so `a/b/c` is remote `a` with branch `b/c`, or remote `a/b` with branch `c`; git leaves it
  ambiguous. The rule, below, is this project's choice. The application reads no remote list, so the known remotes are
  the names of the page's remote symbolic HEADs.
- **A remote section is drawn in regular weight**, even on the checked-out branch's label: whether the reference's was
  bold was not recorded. S02's bold stays on the whole label.
- **The light theme.** Every observation was in a dark theme; the label's dark background and grey outline are the same in
  both themes here, as the stash label's already were.
- **The pointer under a read of "not a hand".** The owner did not name the pointer shown over a label; this slice reads
  it as the plain arrow (`cursor: default`).
- **The order of a tag and a branch on one row** is today's kind order.

**Not built, because not observed:** a row highlight on hovering a label (seen inconsistently), and selecting a label's
text.

**Left out, owned elsewhere:** the pointer over a **vertex** needs a hit test on the canvas that slice S08 builds for the
vertex tooltip, so over the graph column the pointer is whatever the row gives it, a hand; S08 takes it. The pointer
**inside the details area** belongs to the details area, and this slice does not change it.

## What was built

| piece | where |
| --- | --- |
| `trackingRemote`, `combineLabels`, `BranchLabel`, `CombinedLabel` | `src/contracts/branch-labels.ts`, exported through `src/contracts/index.ts` |
| `GraphOptions.branchLabels`, `BRANCH_LABELS`, `BranchLabels` | `src/contracts/graph-options.ts` |
| the Branch Labels list in the panel | `src/ui/graph-options.ts` |
| `RowLabel.remotes`, the known remotes, the call to `combineLabels` | `src/ui/row-model.ts` |
| the label's parts: square, icon, name, divider and remote sections | `src/ui/row-element.ts`, `src/ui/renderer.css` |
| the branch icon and the tag icon | `src/ui/ref-icons.ts` |

### The decision

Slice S08 reuses these for the vertex tooltip's chips (`main | origin`), exactly as named:

```ts
function trackingRemote(localName: string, remoteName: string): string | null
function combineLabels(
  labels: readonly BranchLabel[],
  knownRemotes: readonly string[],
): readonly CombinedLabel[]
interface BranchLabel { readonly kind: RefKind; readonly name: string; readonly checkedOut: boolean }
interface CombinedLabel extends BranchLabel { readonly remotes: readonly string[] }
```

`trackingRemote('side', 'origin/side')` is `'origin'`; `'origin/xside'`, `'side'` and `'/side'` beside `'side'` answer
`null`, so a remote whose name merely ends with the local's name does not join it, and an empty remote is not one.

`combineLabels` takes a row's labels in kind order and answers them with every remote-tracking label that joins a local
label of the row removed from its own place and its remote's part appended, in order, to that local label's `remotes`.
Every other label keeps its place with `remotes` empty; a tag and a stash never combine. A remote-tracking label joins by
this rule, which is the orchestrator's choice and not git's:

- a **known remote** that prefixes its name and a `/` decides; of several, the longest. It joins the local of the rest of
  its name when that local is on the row, and otherwise stays its own label;
- with no known remote prefixing it, it joins, among the row's locals for which `trackingRemote` is not `null`, the one
  with the longest name (`a/b/c` beside locals `c` and `b/c` joins `b/c`, remote `a`);
- each remote label joins at most one local.

It is in the contracts ring because whether `origin/side` is half of the label `side` is a decision that can be wrong, and
`docs/ADR-0002-architecture-and-performance.md` decision 1 keeps decisions out of `src/ui/`. The function keeps nothing
between calls and has no DOM.

### The row model adds no walk

`labelsOn` already walks the whole reference block once per labelled kind. Its pass for remote branches also collects the
known remotes there, the name of each remote symbolic HEAD less `/HEAD`, and `combineLabels` then runs over the handful
of labels already found for the row. Only the combined option calls it; with `Separate`, every label keeps `remotes`
empty. A change of the option rewrites the rows on screen through the path S01 built (`setGraphOptions`), which this
slice did not touch.

### The option

`branchLabels` is `'combined' | 'separate'`, the default `'combined'` (the reference's, observed), listed in the panel
after Date Format as `Branch Labels` with `Combine Local and Remote` and `Separate`. Kept per person as S01's two options
are: the reference keeps it as an editor setting, and S01's ruling for such settings stands. A record kept before the
field existed reads it as its default and stays valid; a present value outside the two refuses the whole record, as for
the other fields. `BRANCH_LABELS` and its value type are exported through `src/contracts/index.ts` for S08.

### The look

Every label is a flex row of parts, one element each: `.ref__icon` (the square of the lane's colour holding the icon),
`.ref__name`, and for each remote a `.ref__divider` and a `.ref__remote`. The label's own rule is the stash label's, now
shared (dark grey, a thin grey outline, light grey text); the dashed outline of a remote and the pill's ends of a tag are
gone, and the stash-only rule with them. The class `ref` stays on every label, with `ref--head`, `ref--remote`,
`ref--tag` and `ref--stash` by kind and S02's `ref--checked-out`, whose bold stays on the whole label. The icon holds no
text, so a label of one section reads its name as its whole text. A remote section is italic and in regular weight. HEAD's
mark (S02) is unchanged and sits before the labels.

### The icons, and what they rest on

`src/ui/ref-icons.ts` draws them for this project, as `src/ui/inbox-icon.ts` drew the tray. The reference was observed to
show a white branch icon and a white tag icon on the coloured square; that observation is the whole of what the drawings
rest on. No icon file of the reference extension or of any icon set was opened to make them, and no icon set or other
third-party file was used (`AGENTS.md` section 1). On a 16-unit grid, each one `path`, stroked in `currentColor`:

- **the branch icon:** two small rings one above the other joined by a vertical stroke, and a third ring to the right
  that a curved stroke joins to the lower one, which is what a branch is (a line with another leaving it);
- **the tag icon:** a five-sided outline, square at its upper left and pointing to the lower right, with a small ring
  where a string would pass.

Each is built from elements, never from markup. A stash keeps its inbox tray.

### The pointer

`.row` carries `cursor: pointer`, which every commit's row and the uncommitted row take; `.ref` carries `cursor: default`,
which every label and everything inside it inherits, combined or not. The column header rule is unchanged (`auto`). This
is the owner's observation, with the label's plain arrow the orchestrator's reading (above); the vertex and the details
area are left to S08 and to the details area.

## Measurements

Taken by the executor on 2026-12-07 on the development machine.

- **Size.** `npm run gates:size`, production build, each file's byte length under `reports/size/production/`, at Base
  (`94cbe69`, a scratch copy made with `git archive`) and at this lane's head before the budget commit: `main.cjs`
  15858 and 15963 (+105), `renderer.js` 58019 and 59908 (+1889), `renderer.css` 18270 and 18600 (+330). The budgets moved
  once, by those growths (key `comment-e01-m02-s03` in `scripts/gates/size-budget.json`).
- **The look.** The built application on a copy of `details` with the remote-tracking references added, screenshotted in
  the dark and the light colour scheme (the label looks the same in both, as chosen): a coloured square with a white
  branch icon, the name in light grey on dark grey inside a thin grey outline; `side` reads as one label `side | origin |
  upstream` with the remotes in italic; `origin/main` on another commit is its own label with the full name; the
  checked-out `main` is bold with S02's circle before it and its `upstream` section regular; a tag has the tag icon.
- **Scrolling and the option on `chaos`.** A script drove the built application on `chaos` and counted, after each step,
  the `.ref__remote` elements in the 37 live rows and the labels whose sections and dividers differed in number. The
  first screen held 2 combined labels. After 40 alternating jumps between the top and 9000 px down, the last one to
  9000 px, no combined label was in view and no label had unequal sections and dividers, so none was left on a pool
  element that moved to a row where nothing combines. Choosing `Separate` took the count to 0 at once, also after
  scrolling away and back, and `Combine Local and Remote` brought back 2. In a window 600 px wide the description cell
  clips the labels at its edge, as it did before this slice.
- **The cost while scrolling** is the paired budgets verdict of continuous integration at this lane's head, recorded in the
  lane's audit.
