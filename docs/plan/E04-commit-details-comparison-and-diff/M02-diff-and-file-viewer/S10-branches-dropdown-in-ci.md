# E04-M02-S10 · The branches dropdown in continuous integration

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S10 the branches
dropdown in continuous integration

One end-to-end case, "unchecking Show Remote Branches drops remote entries, labels and selections" in
`test/e2e/branches-dropdown.spec.ts`, was red on every hosted runner and green on the development machine. This slice
measured why on the runner and repaired the case. No file of `src/` changed. Nothing here is behaviour of Git Graph.

Figures below were taken by this slice's executor on 2026-12-01 and 2026-12-02: on the development machine (Windows 11,
the Electron the repository pins, one run of the case with diagnostic lines added) and on GitHub's `windows-latest`
runner (run 46796860604 of `paulo-raoni/trunks-graph`, job `end to end`, read with `gh`). The failure itself was
recorded before this slice by the orchestrator: runs 45823589494 (`dev`), 46765015025 and 46781903055.

## What the runner showed

The probe printed, before and after unchecking Show Remote Branches, the screen, the window, the bar, every item of
the bar, the picker, the variable `fit` writes, the box, the font and the canvas width of each label. All widths are
CSS pixels.

| figure | runner, before | runner, after | development machine, before | development machine, after |
| --- | --- | --- | --- | --- |
| screen, width x height | 1024 x 768 | 1024 x 768 | 2560 x 1080 | 2560 x 1080 |
| available area | 1024 x 720 | 1024 x 720 | 2560 x 1032 | 2560 x 1032 |
| window inner | 1008 x 655 | 1008 x 655 | 1264 x 735 | 1264 x 735 |
| window outer | 1024 x 720 | 1024 x 720 | 1280 x 800 | 1280 x 800 |
| `devicePixelRatio` | 1 | 1 | 1 | 1 |
| bar width, `scrollWidth` | 1008, 1008 | 1008, 1008 | 1264, 1264 | 1264, 1264 |
| repository path element (104 characters) | 315.6 | 315.6 | 527.2 | 570.2 |
| Open Repository button | 129.5 | 129.5 | 129.5 | 129.5 |
| Refresh button | 71.7 | 71.7 | 71.7 | 71.7 |
| "Branches:" label | 58.6 | 58.6 | 58.6 | 58.6 |
| `.branches` picker | 80 | 80 | 124.5 | 81.4 |
| `--branches-width` (what `fit` wrote) | 118px | 54px | 118px | 54px |
| box | 80 | 80 | 124.5 | 81.4 |
| Show Remote Branches label | 164.6 | 164.6 | 164.6 | 164.6 |
| theme label, theme select | 42.0, 74 | 42.0, 74 | 42.0, 74 | 42.0, 74 |
| font `fit` measured with | 14px system-ui, -apple-system, "Segoe UI", sans-serif | the same | the same | the same |

The canvas widths of the labels were the same on both machines, to the printed precision: Show All 53.33, main 30.50,
feature 43.68, release 43.29, topic 31.04, origin/HEAD 77.34, origin/feature 85.16, origin/main 71.97,
origin/only-remote 117.88. So the widest entry is `origin/only-remote`, 118 once rounded up, with remote branches and
`Show All`, 54, without them. The font is not the cause.

## The cause

`fit` is correct on the runner: the variable went from 118 to 54 pixels, as it does on the development machine. What
differs is the room the bar gives the picker. The window cannot be larger than the runner's screen, and its inner width
is 1008. The bar's other items are fixed in the stylesheet (`flex: none`, read from `src/ui/renderer.css`, not measured), and
only the path and the picker give way. At 1008 the path was left at 315.6 and the picker, which cannot go under its
80-pixel floor (`.branches { min-width: 80px }`), sat at that floor both times. `.branches__box` has `max-width: min(320px, 100%)`, so
it was capped to the picker's 80 whatever the entries were, and the case's two reads of the box's width, `toBeLessThan`
and `toBe`, could not differ.

On the development machine the same cap is at work, at a different place: before the box wanted 162 (118 + 44) and
was given 124.5, after it wanted 98 (54 + 44) and was given 81.4. The case passed there because the picker's own width
changed with the path's, which is the bar's flexing (an inference from the stylesheet, not a separate measurement) and is not what the case guards.

That is the first of the two outcomes the task names. The product behaves as the reference behaviour recorded in
`docs/plan/E03-branch-filtering-and-find/M01-branches-dropdown/S10-branches-dropdown.md` says ("as wide as its widest
entry, up to 320 pixels") where the bar leaves it room, and the runner's window leaves it none. It is not a defect of
the product that this lane may repair, and the case was wrong for that layout. One observation outside the boundary,
raised and not built: if the path gave way more before the picker reached its floor, the dropdown would have room at
1024 pixels (an inference, not tried). That is a change to `src/ui/renderer.css` and is for the orchestrator to decide.

## What the case asserts now

The case reads the width in three places, as before, through one helper, `fitted`. The helper reads the
`--branches-width` that `fit` wrote on the picker, and requires the box's width to equal the smallest of that
variable plus 44, 320 and the picker's own width, to one decimal place. It returns the variable.

- After unchecking Show Remote Branches the variable is smaller than at the start: the guarantee, the box following its
  widest entry, held on every window. A `fit` that stops narrowing leaves it at 118.
- The box itself is still checked, against the stylesheet's formula, so a box that ignored its variable, or was wider
  than 320 or than its picker, is red on a roomy window and on a cramped one.
- After checking Show Remote Branches again the variable equals the first one, and the box has the formula's width.
  The box's width has the formula's value in both states. The runner's window left no room, so there the equal variable
  is what is meaningful, the box sitting at the picker's floor both times; the development machine's window left some
  (81.4 and 124.5), and no window roomy enough to reach the 320 cap was tried.

The case keeps its title. Three other statements of the file changed: the `transparent` constant was inlined, `freshHome` became an arrow
function, and the `built` constant of `beforeAll` was inlined with its message shortened to "run `npm run build`".
They only keep the file under the 300 lines `max-lines` allows, which the new helper
exceeded.

## Evidence

On the development machine the case, and the other six cases of the file, pass at this slice's head. The runner's reads
of the lane head and of the probe that plants a `fit` that never narrows the box are in the lane's audit.
