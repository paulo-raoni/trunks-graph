# Trunks Graph: triage of the open findings, 2026-12-24

A proposal for the orchestrator. It changes no issue, no task file and no product code.

**Scope.** The 108 open issues without the `roadmap` label: #20 to #111 and #135 to #150. The code read and run is `dev` at `ed7e4de`. `dev` moved to `54f9215` during the work; those two commits change only documents, so every verdict about code holds there, and the E08-M01 documents were read at `54f9215`.

**Verdicts.** 75 still real; 25 obsolete; 5 cannot be decided here; 3 already fixed.

**How.** Six agents triaged one area each. Other agents, which had not triaged that area, tried to refute every "fixed", every "obsolete" and every product bug: of the 65 issues they checked, they upheld 38 as written, corrected details of 24, and changed the verdict of three (#101, #135, #143). Where they differed from the triage, the text below is theirs. Two more agents looked for the causes of #23, #26/#84, #34 and #111. Claims about gates and tests that are "still real" were challenged only where marked.

**Run or read.** Each issue says which: 57 run and read; 26 run; 25 read. "Run" means a Linux container: git 2.43.0 (2.25 to 2.29 built where named), Node 22 rather than the project's 24.18.0, the built application under a virtual display with software drawing. **Nothing was run on Windows.** What is said of the Windows runner comes from reading its job logs. The whole end-to-end suite, the mutation gate and the budgets were not run. Unless a line says a fix was tried, it was not; seven of the small ones were tried and thrown away.

## In short

- **No open finding is a serious product bug.** Those a person really meets are: the external diff tool can change working files without saying so (#52), and says nothing when it cannot start (#62); menus are drawn in the wrong font (#108); a long path squeezes the Branches box (#61); a long tooltip is cut (#89); the commit list, the menus and the column headings cannot be used from the keyboard (#91, #109).
- **The most serious gate defect is #26, the same as #84.** The cold-start budgets have produced no verdict in any of the runner jobs sampled, so a slower start would pass unseen. The cause was reproduced, and the fix is to delete one wrong assertion.
- **#34 is explained:** a race in the tests. A files list repaints one frame after the view changes, and the test clicks the old row.
- **#23 is likely explained:** the first PowerShell call of the job stalls for about 45 seconds, so the poll looks once, too late. Nobody has timed that call on the runner.
- **#111 is not explained:** the runner stalled, and which step stalled is unknown.
- **Three findings have no issue yet** (N1 to N3 below). N1 matters most: the bar draws `/tmp/x` as `tmp/x/`, and misdraws `\\server` paths on Windows.
- **The next milestone matters for the order.** Only five batches (B9, B10, B12, B13, B15) share no file with what E08-M01 is expected to touch, and none of them changes the product.
- **No new security vulnerability was found.** #53 was already public.

## Fix batches

This is a proposal, not a set of task files. Each batch is one task for one executor on one lane. The order is by value to a person using the application: B1 to B8 change the product, B9 to B12 repair gates that protect it, B13 to B17 are harness hygiene, B18 holds every prose correction. The tier is the local tier of `AGENTS.md` §11; continuous integration runs every gate on every lane, the paired budgets included. Slice documents are left out of the file lists, except in B18, where documents are the work. Four files are new: `test/e2e/bar-path.spec.ts`, `src/app/archive-handler.test.ts`, `test/e2e/support/diff-view.ts`, `test/gates/tree.test.ts`.

| batch | issues | outcome | size | type | tier | files touched | runs with |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | #62, #59, #40 | A diff tool that cannot start says so; the diff's context no longer follows GIT_DIFF_OPTS | M | `fix` | quick | `src/adapters/git-process.ts`, `src/adapters/git-directory-diff.ts`, `src/adapters/git-directory-diff.spec.ts`, `src/adapters/git-process.spec.ts`, `src/adapters/git-process-ending.spec.ts`, `src/adapters/git-file-diff-configuration.spec.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B2 | #52 | Opening the diff tool says that edits on its right side reach the working files | S | `fix` | quick | `src/ui/file-context.ts`, `src/ui/file-notice.ts`, `src/ui/file-pane.ts`, `src/ui/renderer.css`, `test/e2e/directory-diff.spec.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B3 | #108, #61, N1, #49, #107 | Menus use the application's font; a long path no longer squeezes the Branches box; /paths and \\server paths read in order; modified arrows leave an open menu alone | S | `fix` | quick | `src/ui/renderer.css`, `src/ui/shell.ts`, `src/ui/context-menu.ts`, `test/e2e/branches-dropdown.spec.ts`, `test/e2e/bar-path.spec.ts`, `test/e2e/context-menus.spec.ts`, `test/e2e/context-menus-closing.spec.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B4 | #53, #56, #51, #58, #60, #64, #39 | The file-diff read answers nothing under `.git`, refuses an unreadable file in plain words, and tells what to do about a moved file | M | `fix` | full | `src/adapters/untracked-file.ts`, `src/adapters/git-commands.ts`, `src/adapters/git-file-diff.ts`, `src/adapters/git-file-diff-cases.spec.ts`, `src/adapters/git-file-diff-moves.spec.ts`, `src/adapters/git-file-encoding.spec.ts`, `src/core/parse/file-diff.ts`, `src/core/parse/file-diff.test.ts`, `scripts/gates/size-budget.json`, `test/e2e/diff-view-closing.spec.ts` | B9, B11, B12, B13 |
| B5 | #89, #94 | A long tooltip shows every heading and says how much it left out; the hovered open row is visible | S | `fix` | full | `src/contracts/vertex-tooltip.ts`, `src/contracts/vertex-tooltip.test.ts`, `src/ui/vertex-tooltip.ts`, `src/ui/renderer.css`, `test/e2e/vertex-tooltip.spec.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B6 | #90, N2, N3, #149, #148, #146 | Headings have titles, dates fit, a long aligned label stays on one line, and "branches are cut off" appears only when they are; the fade costs no extra drawing | M | `fix` | full | `src/ui/column-header.ts`, `src/ui/geometry.ts`, `src/ui/graph-canvas.ts`, `src/ui/graph-table.ts`, `src/ui/renderer.css`, `src/contracts/graph-options.ts`, `src/contracts/graph-options.test.ts`, `test/e2e/columns.spec.ts`, `test/e2e/columns-chaos.spec.ts`, `test/e2e/graph-look-labels.spec.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B7 | #91, #109 | The commit list and the column head are reachable by keyboard; focus returns to the list | L | `feat` | quick | `src/ui/column-header.ts`, `src/ui/keys.ts`, `src/ui/graph-table.ts`, `src/ui/dialog.ts`, `src/ui/context-menu.ts`, `src/ui/renderer.css`, `test/e2e/columns.spec.ts`, `test/e2e/tag-details-keys.spec.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B8 | #106 | A cancelled archive choice forgets the earlier one | XS | `fix` | full | `src/app/archive-handler.ts`, `src/app/archive-handler.test.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B9 | #26, #84, #28 | The cold-start budgets print a figure on the runner, so a slower start turns the pipeline red | S | `test` | quick | `test/e2e/budgets-start.spec.ts`, `test/e2e/support/budgets-page.ts`, `test/e2e/open-repository.spec.ts`, `test/gates/budgets-paired-verdict.test.ts` | B1, B2, B3, B4, B5, B6, B7, B8, B10, B11, B12, B13, B14, B17, B18 |
| B10 | #34, #111, #37, #38, #147 | The diff-view cases wait for the state they need, and no longer pass on hidden notes or a failed draw | S | `test` | quick | `test/e2e/support/diff-view.ts`, `test/e2e/diff-view.spec.ts`, `test/e2e/diff-view-closing.spec.ts`, `test/e2e/diff-view-over.spec.ts`, `test/e2e/diff-view-encoding.spec.ts`, `test/e2e/diff-view-beside.spec.ts` | B1, B2, B3, B5, B6, B7, B8, B9, B11, B12, B13, B14, B16, B17 |
| B11 | #139, #141, #142, #140, #138, #137 | The release plan cannot publish by a slip, checks out the tag itself, and its tests guard the command that publishes | S | `fix` | quick | `scripts/release.js`, `test/gates/release.test.ts`, `.github/workflows/ci.yml`, `package.json` | B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B12, B13, B14, B15, B16, B17 |
| B12 | #44, #45 | The packaging gate reads comment lines ending in a backslash and the file description | S | `fix` | quick | `scripts/gates/packaging.js`, `test/gates/packaging.test.ts` | B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11, B13, B14, B15, B16, B17, B18 |
| B13 | #23, #36, #35 | The opening cases print what they saw, refuse a late reader, and run on Linux | M | `test` | quick | `test/e2e/support/opening-frames.ts`, `test/e2e/support/budgets.ts`, `test/e2e/opening-from-path.spec.ts`, `test/e2e/opening-late-notice.spec.ts`, `test/e2e/opening-notice.spec.ts` | B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11, B12, B14, B15, B16, B17, B18 |
| B14 | #46, #93, #47, #110 | The local gates are green in a linked worktree and ignore what git ignores | S | `chore` | quick | `.gitignore`, `scripts/gates/tree.js`, `test/gates/tree.test.ts`, `.dependency-cruiser.cjs`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B15 | #42, #41, #43 | A timed-out case leaves no folder or process behind | S | `test` | quick | `test/e2e/support/profile.ts`, `test/e2e/support/fixtures.ts`, `test/e2e/support/planted-failure.ts`, `test/e2e/profile-cleanup.spec.ts`, `test/e2e/budgets-start.spec.ts`, `test/e2e/shown-references.spec.ts`, `test/e2e/commit-walk.spec.ts`, `test/e2e/budgets-git.spec.ts`, `test/e2e/keyboard-cost.spec.ts`, `test/e2e/file-diff.spec.ts`, `test/e2e/file-actions.spec.ts`, `test/e2e/file-actions-guards.spec.ts`, `test/e2e/diff-view-closing.spec.ts` | B1, B2, B3, B5, B6, B7, B8, B11, B12, B13, B14, B16, B17, B18 |
| B16 | #63 | The unused `repository:startup` request is gone | S | `refactor` | full | `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/contracts/index.ts`, `src/preload/bridge.ts`, `src/app/handlers.ts`, `test/contract/shapes.snapshot.txt`, `test/e2e/open-repository.spec.ts`, `scripts/gates/size-budget.json` | B10, B11, B12, B13, B15, B18 |
| B17 | #32 | The cancel-memory case counts kept repository states instead of mebibytes | M | `test` | quick | `test/e2e/budgets-cancel-memory.spec.ts`, `src/app/repository-host.ts`, `scripts/gates/size-budget.json` | B9, B10, B11, B12, B13, B15, B18 |
| B18 | #65, #66, #67, #68, #70, #103, #136, #143, #150, #77 | Every committed sentence found false is corrected | S | `docs` | quick | `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S04-reading-a-files-diff.md`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S05-diff-view.md`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S06-file-at-revision.md`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S07-file-encoding.md`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S09-ci-on-lane-branches.md`, `docs/plan/E05-git-actions/M01-menus-and-dialogs/S04-archives.md`, `docs/plan/E07-packaging-and-distribution/M03-release-on-tag/S01-release-on-tag.md`, `docs/plan/E01-commit-graph/M05-graph-in-view/S01-every-lane-in-reach.md`, `src/adapters/text-encoding.spec.ts`, `src/adapters/git-commands.ts`, `src/app/repository-protocol.ts`, `src/ui/renderer.ts`, `test/e2e/diff-view-encoding.spec.ts`, `test/e2e/diff-view-over.spec.ts`, `.github/workflows/ci.yml`, `scripts/release.js`, `TASK_TEMPLATE.md` | B1, B2, B3, B5, B6, B7, B8, B9, B12, B13, B14, B15, B16, B17 |

**The file that decides the order is `scripts/gates/size-budget.json`.** At `ed7e4de` the size gate leaves 55 bytes in `main.cjs`, 39 in `repository.cjs`, 111 in `renderer.js` and 99 in `renderer.css` (run: `npm run gates:size`, compared with the budgets). So nearly any batch that adds shipping code will have to move a budget in that one file (inference: only the exact diff can tell), and by `AGENTS.md` §5 two such batches may not share a wave. The table counts that file for B1 to B8, B14, B16 and B17.

**How the overlaps were computed.** A script intersected the file lists of every pair: 63 pairs share a file, 55 of them through the size budget, some through `src/ui` files as well. The others are B4 with B10, B15 and B18; B9 with B15 and B16; B10 with B15 and B18; and B11 with B18.

**Suggested waves** (at most three lanes, no shared file inside a wave, checked by the same script):

1. B1, B9, B10
2. B4, B12, B13
3. B2, B11, B15
4. B3, B18
5. B5
6. B6
7. B8
8. B14
9. B16
10. B17
11. B7

Eleven waves is long. Folding B8 into B4 and B2 into B3 would save two; B16 and B17 can wait without harm to anyone.

**Against E08-M01 (inference from its slice table; its task files are not committed).** Its browser build gets a size budget of its own, so it will probably edit `size-budget.json`, and it is described as touching `src/contracts`, `src/ui`, `scripts/build.js`, `package.json` and `ci.yml`. **Only B9, B10, B12, B13 and B15 share nothing with that.** The rest should wait for E08-M01 or be sequenced by its orchestrator. B16 deserves a word first: it removes a method from the bridge that E08-M01-S03 implements a second time.

**Where these lanes live.** `dev` carries one milestone at a time and is promoted whole, so nothing here can merge beside E08-M01 unless its orchestrator and the owner add it there. The plain route is a findings milestone after it. Under `AGENTS.md` §8 a sequence whose lanes are all on `fix/` branches bumps the patch; the types above include `feat`, `test`, `refactor`, `chore` and `docs`, so this set as typed bumps the minor. Cutting it to B1 to B6 and B8 would be a patch release.

**The prose batch (B18)** holds, besides its issues: `TASK_TEMPLATE.md:104` ("Do not push", against `AGENTS.md` §2 and §6, which have the executor push its lane), `TASK_TEMPLATE.md:81` (a wave-end review, against §7's one review per milestone), `TASK_TEMPLATE.md:68` (run exactly the named tier, against §11's local list; from #77), the stale paragraph `S01-release-on-tag.md:94-103` (#143), and the comment lines of #136 in `ci.yml` and `scripts/release.js`. It touches comments in code, so its tier is quick, not static. `TASK_TEMPLATE.md` is the orchestrator's to commit (§2): those three lines are its own commit, not the lane's.

## The ten most valuable fixes

"Tried" means the fix and its test were written in a scratch copy, in a Linux container: the test was red before and green after. All of it was thrown away. Nothing was run on Windows.

1. **#52, the diff tool edits your working files and nothing says so (B2).** Today: a person opens a commit in the external diff tool, edits the right-hand side, and the working file changes. Run: also for an older commit whose file still equals the working copy. Fix: in `openInDiffTool` (`src/ui/file-context.ts:57-63`) show one sentence when the reply is ok, for every commit; `createNotice` (`src/ui/file-notice.ts:24`) needs a way to show information, and the line a second colour (`src/ui/renderer.css:1171` is the error colour). Test: `test/e2e/directory-diff.spec.ts`, the pane shows the sentence after the tool starts; line 170 of that file asserts the opposite today and must change. Fix not tried. Risk: a sentence shown on every open is noise to people who never edit there; the owner's ruling covered the checked-out commit only.
2. **#62, a diff tool that cannot start says nothing (B1).** Today: the entry is chosen and nothing happens. Run: the adapter answered ok for an unknown tool, a missing program and a command that exits 3. Fix: `startGit` (`src/adapters/git-process.ts:352-384`) keeps standard error in a temporary file and waits about a second; `openIn` (`src/adapters/git-directory-diff.ts:128-130`) answers a failure when git ended in that second having written to it, whatever its status. Test: `src/adapters/git-directory-diff.spec.ts`, a tool whose command names a missing program answers a failure holding git's words. Tried: a missing program and an unknown tool are reported, silent tools still answer ok, `test/e2e/directory-diff.spec.ts` passes. Risk: every successful open answers a second later; a tool that prints a warning and returns at once is wrongly reported as failed (seen in the trial), and a silent exit with an error stays silent; removing the file while git still holds it is unmeasured on Windows.
3. **#108, every right-click menu is in another font (B3).** Today: entries are 13.33px Arial inside a 12px menu (computed, run). Fix: `font: inherit` on `.files__menu-item` (`src/ui/renderer.css:1290`) and `.context-menu__item` (`:1328`). Test: `test/e2e/context-menus.spec.ts`, an entry's computed font family and size equal its menu's. Tried: 6 of 6 cases of that file pass. Risk: none seen; the menu's entries go from 228 to 220 pixels wide.
4. **#61, a long repository path squeezes the Branches box (B3).** Today: at 1024 pixels an 80-character path leaves the box 80 to 84 pixels of the 129 it wants, and its open list is as narrow. Fix: `flex: 1 1000 auto` and `min-width: 32px` on `.bar__path` (`src/ui/renderer.css:88-98`). Test: `test/e2e/branches-dropdown.spec.ts`, with an 80-character path at 1024 the box is as wide as its widest entry; add #49's check of the 320-pixel cap in the same file. Tried: red before, green after, 7 of 7 cases of that file pass. A `min-width` of 96 pixels overflows the bar at 720. Risk: at 720 pixels the path gets very little; only Linux fonts were measured.
5. **N1, the path is drawn with its first slash at the end (B3; no issue).** Today: `/tmp/x` reads `tmp/x/` and a `\\server\share` path ends in its two backslashes; `C:\` paths are right. Network and WSL paths on Windows, every path on Linux and macOS. Fix: put the text in a `<bdi dir="ltr">` inside the span where `src/ui/shell.ts:289` and `:305` set it. Test: new `test/e2e/bar-path.spec.ts`, the first character's box is left of the second's. Tried twice, by two agents: order right, ellipsis still at the start, and no new failure in the open-repository, theme and late-notice files. Risk: low; the whole suite was not run.
6. **#53, the file-diff read answers files under `.git` (B4).** Today: no person meets it; a page that misbehaves could read `.git/config`, a remote's credentials included (run). Fix: `readUntracked` (`src/adapters/untracked-file.ts:39-50`) answers only a path `git ls-files --others` lists and refuses a `.git` segment in the requested and the resolved path; it needs the git executable from its one caller, `src/adapters/git-file-diff.ts:362`, and a new argument list in `src/adapters/git-commands.ts`. Test: `src/adapters/git-file-diff-cases.spec.ts`, `.git/config`, `.GIT/config` and a link to `.git` answer bad-request. Fix not tried. Risk: one more git process for each untracked file opened; the new option must be one the git floor documents.
7. **#56 with #51, refusals that do not help (B4).** Today: an untracked file that cannot be read shows a git failure with an absolute path (the rejection was run; the catch-all at `src/app/repository-host.ts:480` was read); a moved file edited before staging is refused with no advice. Fix: catch `open` and `realpath` errors in `readUntracked` (`src/adapters/untracked-file.ts:34`, `:53`) and answer a refusal with the relative path; add "stage the file's changes, then open the diff again" to the message at `src/adapters/git-file-diff.ts:203`. Only a file moved into or out of a folder of its own name meets the second refusal. Test: the two adapter specs, exact messages. Tried: both red before, green after. Risk: low; `test/e2e/diff-view-closing.spec.ts:335` asserts the old sentence word for word and must change with it.
8. **#89, a long tooltip is cut with no sign (B5).** Today: at 720 x 420 a commit inside 85 references shows 25 chips and hides the Tags and Stashes headings; the joining line can leave the box. The default window needs many more references. Fix: cap the chips of each section with "and N more" in `linesOf` (`src/ui/vertex-tooltip.ts:97`), and return `lineTop: Math.min(y - top, height)` from `tooltipPlace` (`src/contracts/vertex-tooltip.ts:264`). Test: `src/contracts/vertex-tooltip.test.ts`, a `y` in the last 8 pixels gives `lineTop` no larger than the height; `test/e2e/vertex-tooltip.spec.ts`, 85 references and all three headings visible. The second part was tried (487 against a height of 484 before, green after); the cap on chips was not. Risk: the right cap depends on the window's height.
9. **#26 and #84, no cold-start figure exists on the runner (B9).** Today: a person meets nothing, but a slower start would ship green: 138 of 140 readings in seven runs end at one assertion and print `unmeasured`. Fix: delete `test/e2e/budgets-start.spec.ts:120`, keep `:121`, correct the comments at `:105-111` and `test/e2e/support/budgets-page.ts:61-64`. Test: the runner's `budgets (start-empty)` and `(start-open)` jobs print a figure in every reading, then a planted 200 ms delay turns the paired verdict red. Tried here: with line 120 turned into a print, line 121 held in eight of eight launches. Not tried: the runner, which only a pushed lane can show. Risk: the first real figures may read red against Base for reasons nobody has seen yet.
10. **#91 with #109, the keyboard reaches five buttons and nothing else (B7).** Today: Tab cycles the bar; no row, menu, column or divider is reachable, and focus falls to the page body after any menu or dialog. Fix: a Tab stop on the list first, then one on the head built by `buildHead` (`src/ui/column-header.ts:101-114`) that opens its menu on Enter, Shift+F10 or the Menu key; arrows in `src/ui/keys.ts:126` today need open details; closing a menu or dialog focuses the list (`src/ui/dialog.ts:136-148`). Test: `test/e2e/columns.spec.ts`, Date hidden with no pointer; `test/e2e/tag-details-keys.spec.ts`, the active element after Escape is the list. Fix not tried. Risk: the largest batch here and close to a feature; it deserves the owner's word on scope first.

Left out on purpose: #34 and #111 are test races with no product defect shown (B10), except that a files list rewritten between press and release can open another file, seen once by planting it.

## Close, no work needed

- #27: second series has since run on a runner.
- #29: every Base now contains the opening notice.
- #30: the slice it measured is inside every Base.
- #33: the suite runs in continuous integration only now.
- #55: stale entries vanish at restart; nothing writes them.
- #57: the view shows the binary sentence alone, tested.
- #69: no rule names a line width for prose.
- #72: the rule is explicit; a breach, not a defect.
- #74: the missing evidence exists and is green.
- #75: the re-export is used code now.
- #77: lanes no longer owe a local gates:quick (template line in B18).
- #78: each paired case has its own runner.
- #79: a merged commit body cannot be changed.
- #80: the wrong sentence is in an uncommitted audit.
- #81: the wrong figure is in an uncommitted audit.
- #82: recounted, 30 paths, the audit was right.
- #83: looked at here in Light and Dark, fine.
- #85: an eventual assertion fails by its limit, with a specific message.
- #86: placement held by unit and adapter tests; drawing looked at.
- #88: two unit tests guard the neighbour terms.
- #92: double-click and a menu entry restore automatic width.
- #95: the slice document and a test agree with the behaviour.
- #97: three listed survivors, each with its reason.
- #98: the clause is redundant; nothing can go red.
- #99: a recorded decision, held by a fixture spec.
- #100: the states were looked at here; nothing overlaps.
- #101: launches fall into two memory levels, both older than E01-M02; watch the limit instead.
- #144: an accepted deviation, documented and tested.

## Needs hardware, a runner or time

- #20: time. E08-M01 delivers the snapshot and the demo; afterwards narrow the issue to the embeddable component.
- #22: a real Linux desktop and a Mac. Linux under xvfb was run here and works; the README sentence can say so now.
- #25: one `npm run gates:budgets` on a free or reference Windows machine, or the owner's ruling that the paired verdict is enough.
- #31: six single-plant probe branches of the memory case on the runner, hours of runner time; or accept the record.
- #96: a paired frames-scroll series between old slice merges on a Windows runner; suggested only if scrolling is felt slow.
- #104: two minutes by hand on Windows: choose ZIP, type a bare name, read what the dialog returns.
- #105: one look on a real Linux desktop with and without a file-chooser portal; then the fix is decided with E07-M02.
- #145: the first pull request against `dev`; read its `package` job.
- #24: after B9, the runner's first presentation figures, and the owner's ruling below.
- #148 (in B6): the cost of the fade with graphics hardware was never measured; software drawing only.
- #23 (in B13): only a timed query on the Windows runner can prove why PowerShell stalled.

## Questions for the owner

1. **Git floor (#48).** Submodule diffs are refused on git 2.25 to 2.28 (built and run). Recommendation: state 2.29 as the floor in the documents; it costs a few sentences against a special case in the read. Not 2.30: 2.29.0 was run and is right.
2. **Rewording an unpushed commit (#71, #135).** One question: may an executor replace its own unpushed, tree-identical commits to repair a message without a task section? Recommendation: yes, with the hashes in the audit, as the orchestrator already may; it has happened at least twice without harm.
3. **Reruns (#73).** Two lanes were merged on a rerun of a red end-to-end job. Recommendation: allow one rerun only when the audit names the red case and an open issue for it; B10 and B13 remove the two known causes.
4. **Uninstaller copy (#54).** `Un_A.exe`, 159 kB, stays in the temporary folder. Recommendation: keep it and close; a helper that outlives the uninstaller risks more than it saves.
5. **Uncommitted row (#87).** It shows no bold text, time or `*`; the plan asks only for a counted row. Recommendation: close unless you miss them in daily use.
6. **Virtual desktop for end-to-end windows (#50).** Its value fell when the suite moved to continuous integration. Recommendation: close.
7. **Run task commands on the runner's git first (#76).** Recommendation: one sentence in the critique step of `AGENTS.md` §4; cheap; otherwise close.
8. **Outside contributors and `gates:quick` (#77).** The contributing guide asks for the whole local run, about 218 windows, which lanes no longer owe. Recommendation: ask contributors for the no-window gates and let the pull request's run decide.
9. **Presentation time in the start budget (#24).** The compositor's 7 to 101 ms is printed and compared with nothing. Recommendation: after B9, give it a paired verdict; decide later whether the ADR's budget includes it.
10. **A minimum absolute margin for coarse figures (#28, #30).** Figures that move in whole ticks read red on noise. Recommendation: let B9 print decimals first; change the verdict rule of `AGENTS.md` §11 only if false reds continue.
11. **`GIT_DIFF_OPTS` (#59, in B1).** Recommendation: remove it for the application's reads; say if you would rather honour it as the person's setting, and B1 drops that part.
12. **Hosted mode (#21) and pooled memory history (#102).** Recommendation: leave #21 parked as the decision of 2026-11-20 says; close #102, since the job logs hold the figures.
13. **Scope of the keyboard batch (#91, #109).** B7 is close to a feature. Recommendation: approve it as a milestone slice, not as a fix.

## New findings with no issue

**N1 · Repository path in the bar is drawn with its leading slash at the end**  
*still real; product; severity low; size XS; run; challenged: upheld. User meets it: yes: network and WSL paths on Windows, the only packaged platform; every path on Linux or macOS when built from source.*  
No issue records it; found and confirmed by the challenger in the running window. src/ui/renderer.css:96 sets direction: rtl on the path so that the ellipsis falls at its start. A path that begins with neutral characters is then reordered: /tmp/x is drawn as tmp/x/, and \\server\share\repo as server\share\repo\\. C:\work\repo is right. **Fix:** Put the path's text in a `<bdi dir="ltr">` inside the span (src/ui/shell.ts:289, :305). Tried: order right, ellipsis still at the start. `unicode-bidi: plaintext` fails: it shows the path's start. **Test:** New e2e case: for /tmp/x the first character's box is left of the second's; today it is drawn last. **Files:** `src/ui/shell.ts`, `test/e2e/bar-path.spec.ts`.

**N2 · Dates are cut by under a pixel in the default Date column with a wide interface font**  
*still real; product; severity low; size XS; run; challenged: amended. User meets it: hardly on Windows, the only packaged platform; yes on Linux with a wide interface font.*  
No issue records it. The default Date width is 132 (src/contracts/graph-options.ts:183), 116 pixels of room. Over the 366 dates of 2024, cut by under half a pixel: 298 in Inter, 357 in DejaVu Sans, 150 in Liberation Sans, 22 in a font made to Segoe UI's metrics. Real Windows was not measured. **Fix:** Raise the default Date width to 156, or give the cell a title. A kept options record keeps its 132. **Test:** e2e: the widest date of a fixture fits its cell at the default width in the default font. **Files:** `src/contracts/graph-options.ts`, `src/contracts/graph-options.test.ts`, `test/e2e/columns.spec.ts`.

**N3 · A long branch label aligned to the graph wraps onto two cut lines**  
*still real; product; severity low; size XS; run; challenged: amended. User meets it: rarely: labels aligned to the graph (not the default) and a branch name wider than the Graph column.*  
No issue records it; seen by the challenger. With aligned labels and a Graph column of 330 pixels, a 63-character branch name wraps onto two half-cut lines in its row (screenshot). The labels' holder has no white-space: nowrap (src/ui/renderer.css:607); it sits outside the row cells that have it (src/ui/renderer.css:576). **Fix:** white-space: nowrap on .row__graph-labels. Not tried. **Test:** e2e: with aligned labels and a 63-character name, the label is one line tall. **Files:** `src/ui/renderer.css`, `test/e2e/graph-look-labels.spec.ts`.

## Every issue, with its evidence

### Reading git, diffs, external tool, archives

**#39 · No test holds the decoder flush for an untracked file cut mid-character**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
Mutation: the flush at src/adapters/untracked-file.ts:67 was removed and eight adapter specs that touch the file diff or encoding stayed green. The cut-file case at src/adapters/git-file-encoding.spec.ts:156 reads 'at-revision' only. **Fix:** Add an untracked shift_jis file ending in a lead byte to the cut-file case, expecting `+a` and `+U+FFFD`. **Test:** The new case, with the flush removed. **Files:** `src/adapters/git-file-encoding.spec.ts`.

```text
$ delete `pushFileDiff(parser, converter.end())` in untracked-file.ts; run 8 encoding, file-diff and chaos specs
Test Files  8 passed (8)
Tests  88 passed (88)
```

**#40 · Signal half of the endTree guard has no test**  
*still real; gate-or-test; severity low; size S; run. User meets it: no.*  
Mutation: `&& child.signalCode === null` removed at src/adapters/git-process.ts:323 and every case of the three process specs stayed green. The nearest case (src/adapters/git-process-ending.spec.ts:152) covers a process that exits by itself, not one ended by a signal. **Fix:** Add a case beside line 152: the process starts a holder of its output and ends itself with a signal, then the run is aborted; assert the child's kill is not called and no taskkill starts. **Test:** The new case, with the signal half removed. **Files:** `src/adapters/git-process-ending.spec.ts`.

```text
$ remove the signalCode half; run git-process-ending, git-process, git-stdin-closed specs
Test Files  3 passed (3)
Tests  20 passed (20)
```

**#48 · Submodule diff refused on git 2.25 to 2.28, inside the stated floor**  
*still real; product; severity low; size S; run; challenged: amended. User meets it: rarely: only on git 2.25 to 2.28, opening a submodule's diff.*  
Git 2.25.0 to 2.29.0 built from release tarballs: through 2.28.0 `:(exclude,glob)module/**` (src/core/parse/file-diff.ts:184) also drops a submodule, so its diff is refused; 2.29.0 is right. On those versions the adapter alone prints HEAD's history for a selection of only deleted branches, but the application answers 0 commits there (src/app/listed-page.ts:75-80), so nobody meets that half. **Fix:** Owner decides: state git 2.29 as the floor (docs/SETUP.md and the floor spec's header), or pass no exclusion when the path is a submodule. **Test:** The submodule case of src/adapters/git-file-diff-cases.spec.ts run on git 2.28: refused today. **Files:** `src/core/parse/file-diff.ts`, `src/adapters/git-floor.spec.ts`, `docs/SETUP.md`.

```text
$ Ubuntu's git 2.25.1 package, unpacked and put first on PATH: adapter specs, then both commands by hand
submodule lines with exclusion: 2.25.1 = 0; 2.30.2 = 2; 2.43.0 = 2
deleted branch via --stdin, commits: 2.25.1 = 2; 2.30.2 = 0; 2.43.0 = 0
nesting, siblings, moves and floor specs on 2.25.1: all pass
```

**#51 · Refusal for a moved file edited after staging gives no advice**  
*still real; product; severity low; size S; run+read; challenged: upheld. User meets it: rarely: only a file moved into or out of a folder of its own name, then edited before staging.*  
The refusal at src/adapters/git-file-diff.ts:203 states the cause only, and src/ui/diff-open.ts:53 shows it as it is. Run: only the nested move (`m` to `m/a.txt`) is refused; an ordinary rename edited after staging is read normally. The owner has already ruled the message must say what to do. **Fix:** Add the action to the message: stage the file's changes, then open the diff again. **Test:** Exact message assertion in git-file-diff-moves.spec.ts, including the advice. **Files:** `src/adapters/git-file-diff.ts`, `src/adapters/git-file-diff-moves.spec.ts`, `test/e2e/diff-view-closing.spec.ts`.

```text
$ scratch adapter spec under vitest.fixtures.config.js, git 2.43.0: readFileDiff({path:'m/a.txt', oldPath:'m'}) after git mv and an edit
nested: bad-request `m/a.txt` has changes that are not staged, which a move is not read with.
plain rename + edit: ok, added:edit
```

**#52 · No warning that edits in the external diff tool reach the working file**  
*still real; product; severity medium; size S; run+read; challenged: amended. User meets it: yes: anyone who edits the right side in the tool.*  
Nothing in src/ui says it; src/ui/file-context.ts:61 only follows failures. Run through the real open, with a tool that appends to every right-side file: an older commit whose file still equals the working copy left `M a.txt`; one whose file has since changed left the status clean. So a warning limited to the checked-out commit would miss cases. **Fix:** On success show one sentence as information, not in the error colour, for every commit opened: edits to the right-hand side can change your working files. test/e2e/directory-diff.spec.ts:170 asserts the line is hidden and must change. **Test:** directory-diff.spec.ts: after the tool starts the pane shows the sentence, and not in the error line's colour. **Files:** `src/ui/file-context.ts`, `src/ui/file-notice.ts`, `src/ui/file-pane.ts`, `src/ui/renderer.css`, `test/e2e/directory-diff.spec.ts`.

```text
$ git difftool --dir-diff --no-prompt --no-symlinks --tool=ed HEAD~2 HEAD~1; git status --short (tool appends to $REMOTE/a)
adapter, HEAD's commit: before "", after "M a.txt"
by hand, older commit:  M a
```

**#53 · File-diff read answers .git/config as an untracked file**  
*still real; product; severity low; size S; run; challenged: amended. User meets it: no.*  
readUntracked checks only that the path is a plain file below the top level (src/adapters/untracked-file.ts:45,48). Run: `.git/config` (a remote's URL with its credentials), `.git/HEAD`, `.git/logs/HEAD`, a nested repository's config, and `lnk/config` through a link to `.git` were all answered, and so was a tracked file asked as untracked. `./` and `..` forms are refused. **Fix:** Answer only a path `git ls-files --others` lists, and refuse a `.git` segment in the requested and in the resolved path, in any letter case. **Test:** Adapter cases: `.git/config`, `.GIT/config` and `lnk/config` with untracked true answer bad-request. **Files:** `src/adapters/untracked-file.ts`, `src/adapters/git-commands.ts`, `src/adapters/git-file-diff-cases.spec.ts`.

```text
$ scratch adapter spec under vitest.fixtures.config.js, git 2.43.0: readFileDiff({path:'.git/config', untracked:true})
request accepted: true
added:[remote "o"]
added:	url = https://<user>:<password>@<host>/r (planted)
```

**#56 · Unreadable untracked file is reported as a git failure with an absolute path**  
*still real; product; severity low; size S; run+read; challenged: upheld. User meets it: rarely: an untracked file without read permission, or (inference) locked by another program on Windows.*  
open() at src/adapters/untracked-file.ts:53 is not guarded, so the reader rejects; the catch-all at src/app/repository-host.ts:480 turns it into GitFailed with that text. The rejection was run (root without CAP_DAC_OVERRIDE, file mode 000); the catch-all was read. realpath in liesBelow is unguarded too. **Fix:** Catch the open and read errors in readUntracked and answer a refusal naming the relative path and the reason. The wider question of a failure kind for the application itself can stay with the owner. **Test:** Adapter case with fs open mocked to reject EACCES: bad-request, message without the absolute path. **Files:** `src/adapters/untracked-file.ts`, `src/adapters/git-file-diff-cases.spec.ts`.

```text
$ setpriv --bounding-set -dac_override,-dac_read_search ... vitest: readFileDiff on a mode 000 untracked file
rejects: Error: EACCES: permission denied, open '<repo>/locked.txt'
```

**#57 · Oversized binary untracked file is flagged truncated**  
*already fixed; product; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
The reply still differs (untracked and at-revision: truncated true; a commit's changes: false), but the view now decides: diffNotesOf answers the binary note alone whatever the other flags (src/contracts/diff-rows.ts:153), held by src/contracts/diff-rows.test.ts:188. Only an internal inconsistency remains.

```text
$ scratch adapter spec under vitest.fixtures.config.js, git 2.43.0: 2,000,000 bytes with a NUL at byte 10, read three ways
untracked {binary:true, truncated:true}
changes {binary:true, truncated:false}
at-revision {binary:true, truncated:true}
```

**#58 · GIT_LITERAL_PATHSPECS values such as 1k are read differently from git**  
*still real; product; severity low; size XS; run; challenged: upheld. User meets it: rarely: needs the variable set to 1k, 1K, 2m or similar; nobody is known to do that.*  
Number('1k') is NaN, so literalPathspecsOn answers false (src/core/parse/file-diff.ts:152-153) while git reads true. Run on git 2.43.0: 1k, 1K, 2m refuse every tracked diff. 0k is harmless: both sides read false. The unit test at src/core/parse/file-diff.test.ts:128 asserts the wrong answer. **Fix:** Accept an optional k, m or g suffix after the integer, or drop the mirror and remove the variable from the environment given to git. **Test:** Unit case: 1k, 1K, 2m true; 0k false. **Files:** `src/core/parse/file-diff.ts`, `src/core/parse/file-diff.test.ts`.

```text
$ scratch adapter spec under vitest.fixtures.config.js, git 2.43.0: GIT_LITERAL_PATHSPECS=1k|1K|2m|0k, readFileDiff of a changed file
1k, 1K, 2m: git literal=true; bad-request Git printed no change of `big.bin` there.
0k: git literal=false; ok
```

**#59 · GIT_DIFF_OPTS changes the diff's context**  
*still real; product; severity low; size XS; run; challenged: amended. User meets it: rarely: only with GIT_DIFF_OPTS exported.*  
readingEnvironment removes only the seven repository variables (src/adapters/git-process.ts:43-51), so GIT_DIFF_OPTS reaches git, and src/adapters/git-file-diff-configuration.spec.ts:252 asserts that. Run, one changed line in 20: 8 lines plain, 21 with `--unified=10`, 2 with `-u0`. So the context can grow or vanish; the change itself is always shown. **Fix:** Remove GIT_DIFF_OPTS in readingEnvironment, or accept it as the user's own setting and close. The external diff tool uses the same environment. **Test:** The existing case turned round: the reply under GIT_DIFF_OPTS equals the plain one. **Files:** `src/adapters/git-process.ts`, `src/adapters/git-process.spec.ts`, `src/adapters/git-file-diff-configuration.spec.ts`, `src/adapters/git-commands.ts`.

```text
$ npx vitest run --config vitest.fixtures.config.js src/adapters/git-file-diff-configuration.spec.ts
32 of 33 pass, the GIT_DIFF_OPTS case among them (the one failure, diff.srcPrefix, is this container's git 2.43.0)
```

**#60 · Pathspec exclusion does not escape a backslash**  
*still real; product; severity none; size XS; run; challenged: upheld. User meets it: no.*  
src/core/parse/file-diff.ts:184 escapes only `*?[`. The issue's own example did not reproduce: `a\b` replaced by a folder is answered correctly on git 2.43.0 and 2.25.1. `a\*b` does merge the folder's file in. isRelativeFilePath refuses any backslash (src/contracts/file-action.ts:48), so neither is reachable. **Fix:** Give the backslash its own class, `[\\]`. Do it with #64, same function. Worth it only as a one-line extra. **Test:** Unit case: the pathspec of `a\*b` holds an escaped backslash. **Files:** `src/core/parse/file-diff.ts`, `src/core/parse/file-diff.test.ts`.

```text
$ git diff --name-status HEAD~1 HEAD -- ':(literal)a\*b' ':(exclude,glob)a\[*]b/**'
a\b: D only (correct)
a\*b: D a\*b, A a\*b/c.txt (merged)
with [\\] for the backslash: D only
```

**#62 · External diff tool that ends at once says nothing**  
*still real; product; severity medium; size M; run+read; challenged: amended. User meets it: yes: anyone whose diff tool's command is missing or fails.*  
startGit ignores standard error and settles on `spawn` (src/adapters/git-process.ts:358,377), and openIn answers success (src/adapters/git-directory-diff.ts:129-130). Run: the adapter answered ok for a tool git does not know, for a command whose program does not exist and for one that exits 3. By hand git exits 1 only for the first; the other two exit 0, the missing program printing `not found` on standard error. **Fix:** Wait about a second after the start; if git ended in it having written to standard error, whatever its status, answer a failure with that text (standard error to a file, not a pipe). Otherwise answer as now and leave it running. **Test:** git-directory-diff.spec.ts: a tool git does not know, and a cmd naming a missing program, each answer a failure holding git's words. **Files:** `src/adapters/git-process.ts`, `src/adapters/git-directory-diff.ts`, `src/adapters/git-directory-diff.spec.ts`.

```text
$ scratch adapter spec under vitest.fixtures.config.js, git 2.43.0: diff.tool=nosuch, openDirectoryDiff; then git difftool by hand
adapter: {ok:true, value:{tool:'nosuch'}}
by hand: exit 1, Unknown merge tool nosuch
```

**#63 · The repository:startup request is used by nothing**  
*still real; gate-or-test; severity none; size S; read. User meets it: no.*  
The channel is answered at src/app/handlers.ts:414 and exposed at src/preload/bridge.ts:58; a search of src/ui finds no caller. The window gets the folder from its URL (src/app/window.ts:145, src/ui/opening.ts:33). The only caller is the probe at test/e2e/open-repository.spec.ts:171. **Fix:** Remove the channel, bridge method and type; point the probe at another channel the main process answers alone, such as the theme choice. HandlerContext.startupPath goes too if nothing else reads it. **Files:** `src/contracts/ipc.ts`, `src/contracts/bridge.ts`, `src/contracts/index.ts`, `src/preload/bridge.ts`, `src/app/handlers.ts`, `test/contract/shapes.snapshot.txt`, `test/e2e/open-repository.spec.ts`.

```text
$ grep -rn 'startupRepository' src/ui; grep -rn 'startupRepository()' test/e2e
src/ui: no match
test/e2e/open-repository.spec.ts:171: await Promise.race([ends, scope.gitGraphical.startupRepository()])
```

**#64 · Unreachable nested-pair branch of fileDiffPathspecs**  
*still real; gate-or-test; severity none; size XS; run+read. User meets it: no.*  
readPatch sends every nested pair to readMove first (src/adapters/git-file-diff.ts:239-240), so outerPaths inside fileDiffPathspecs (src/core/parse/file-diff.ts:183) never removes anything. Mutation: with it removed no adapter case went red beyond the container's baseline failure; only the unit test did. **Fix:** Map over paths directly and drop the nested unit case and its paragraph. outerPaths itself stays, used by the adapter. **Files:** `src/core/parse/file-diff.ts`, `src/core/parse/file-diff.test.ts`.

```text
$ mutate `outerPaths(paths).map(` to `[...paths].map(`; run git-file-diff*, git-file-revision, git-floor specs; then file-diff.test.ts
adapters: 1 failed (baseline diff.srcPrefix) | 164 passed
unit: 1 failed | 17 passed
```

**#106 · A cancelled or refused archive choice keeps the earlier pair writable**  
*still real; product; severity low; size XS; run+read; challenged: upheld. User meets it: no.*  
`chosen` changes only at src/app/archive-handler.ts:97 (success) and :117 (write). Run with electron mocked: after a second choice was cancelled, or refused for `.txt`, writing the first path was still accepted. Only a file the person did once pick can be written. **Fix:** Set chosen to null as the first statement of the choose handler. **Test:** New unit test of the handler with electron mocked: the write after a cancelled second choice answers NOT_CHOSEN. **Files:** `src/app/archive-handler.ts`.

```text
$ scratch unit test: choose first.tar; choose again (cancelled, then b.txt); write first.tar
cancelled: second="No file was chosen.", write ok=true
.txt: second="An archive is saved as a .tar or a .zip file.", write ok=true
```

### The window

**#49 · No test reaches the Branches box's 320-pixel cap**  
*still real; gate-or-test; severity low; size XS; run+read. User meets it: no.*  
Cap at src/ui/renderer.css:149; the check hides the path (test/e2e/branches-dropdown.spec.ts:149). With the 320 removed all 7 cases stay green. Measured with a 63-character branch name in the real bar: box 320 at 1280, 1600 and 1900 pixels, so the product is right. **Fix:** Call the file's existing width check in the thousand-branch case, whose LONG_NAME entry passes the cap, with the path shown at 1280 pixels. **Test:** Removing 320px from the rule turns that case red. **Files:** `test/e2e/branches-dropdown.spec.ts`.

```text
$ max-width: min(320px, 100%) -> 100%; npx playwright test --project=application test/e2e/branches-dropdown.spec.ts
7 passed (14.7s)
long name, 1280 px window: --branches-width 462px, picker 403.7, box 320
```

**#61 · A long repository path squeezes the Branches picker**  
*still real; product; severity low; size XS; run+read; challenged: amended. User meets it: yes: at 720 pixels any path of 20 or more characters; at 1024 one of about 50.*  
Path and picker shrink in proportion to their natural widths (src/ui/renderer.css:90, :142). At 1024 pixels an 80-character path leaves the box 80 to 84 of the 129 it wants, a 50-character one 112 to 120; the open list narrows with the box ("Show..."). The same with a font of Segoe UI's metrics. **Fix:** `flex: 1 1000 auto; min-width: 32px` on .bar__path (src/ui/renderer.css:88-98). Tried: the box gets its full width at 1024; a min-width of 96px overflows the bar at 720. **Test:** With an 80-character path at 1024 pixels the box is as wide as its widest entry; it is 80 to 84 today. **Files:** `src/ui/renderer.css`, `test/e2e/branches-dropdown.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: 104-character path, branches main and feature/login
1024: wanted 85+44, box 80, path 344
1280: wanted 85+44, box 99.7, path 581
```

**#83 · Checked-out branch not looked at on chaos in Dark**  
*obsolete; measurement; severity none; size XS; run; challenged: upheld. User meets it: no.*  
Only a look was owed, and it was taken here. chaos scrolled to HEAD (wip/current) in Light and Dark at 1280 x 800: one hollow blue mark, bold name on the dark label, legible in both. test/e2e/checked-out-branch.spec.ts:113 already holds HEAD far below the first screen.

```text
$ throwaway playwright spec on the built app under xvfb: scroll chaos to HEAD, screenshot in light and dark, read computed styles
light and dark: mark rgb(61,127,214), weight 700, text rgb(232,232,232) on rgb(60,60,60), wip/current
```

**#86 · Stash placement probe unit-only; merged-and-deleted drawing not looked at**  
*obsolete; measurement; severity none; size XS; run; challenged: amended. User meets it: no.*  
Placement is held by src/core/parse/stash-placement.test.ts:70-103 and, on a real repository, by src/adapters/git-commit-walk.spec.ts:143: mutating src/core/parse/stash-list.ts:220 to parent placement, or dropping the topo branch, turns that spec red. Commit time in place of author time is caught by the unit test alone. The drawing was looked at in Light and Dark and is held by test/e2e/commit-walk.spec.ts:178.

```text
$ throwaway playwright spec on the built app under xvfb: merge a branch and delete it, tick Only Follow First Parent, screenshot
rows: merge kept, trunk two, kept side, merge gone, trunk one, commit 4..1 (the deleted branch's two commits are absent)
```

**#87 · Uncommitted row lacks bold, time and \*; dash test**  
*still real; feature; severity low; size S; run+read. User meets it: yes: the row shows no date, author or commit.*  
Two halves. Test: fixed; with the dash removed (src/ui/graph-canvas.ts:97) test/e2e/uncommitted-and-muted.spec.ts:92 and uncommitted-and-muted-chaos.spec.ts:183 go red. Text: still absent; src/ui/row-model.ts:203-206 leaves date, author and hash empty, and the subject is italic. docs/PLAN.md:47 asks only for a counted row, so this is an owner's choice. **Fix:** Ask the owner. If wanted: bold description, the reading's time in Date, * in Author and Commit. Otherwise close. **Test:** A case reading the row's Date, Author and Commit cells, empty today. **Files:** `src/ui/row-model.ts`, `src/ui/renderer.css`, `test/e2e/uncommitted-and-muted.spec.ts`.

```text
$ setLineDash([]) in strokePath; npx playwright test --project=application test/e2e/uncommitted-and-muted.spec.ts -g drawing
x 92:1 the second drawing: ... Error: some of the band is clear
1 failed, 1 passed
```

**#88 · chaos does not guard rightmostLane's neighbour terms**  
*obsolete; gate-or-test; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
Still true of chaos: returning only the row's own reach leaves the 4 cases of graph-look-labels.spec.ts green. But two unit tests go red (src/contracts/graph-look.test.ts:89, :97) and src/contracts is in the mutation gate (stryker.config.json:5-9), so the terms are guarded. The byte figure is history.

```text
$ rightmostLane -> return own; npx vitest run src/contracts/graph-look.test.ts
2 failed | 25 passed (27)
graph-look-labels.spec.ts: 4 passed
```

**#89 · Tooltip cut without a hint; joining line leaves the box; Load More untested**  
*still real; product; severity low; size S; run+read; challenged: upheld. User meets it: yes: hovering a commit contained in many branches, sooner in a short window.*  
All three hold. At 720 x 420 with 85 chips, 1023 pixels of content sit in 335, Tags and Stashes are hidden and nothing marks the cut (overflow hidden, src/ui/renderer.css:807). At 1280 x 800, 51 chips fit, so the default window needs many more. lineTop is not clamped (src/contracts/vertex-tooltip.ts:264): 162 in a box 157 tall. Swapping drawnWalk at src/ui/renderer.ts:428 stays green. **Fix:** Cap the chips per section with "and N more", so every heading shows; clamp lineTop to the box; add a Load More case after a failed change of walk. **Test:** Unit: tooltipPlace with y in the last 8 pixels gives lineTop <= height. e2e: 85 references, all three headings visible. **Files:** `src/contracts/vertex-tooltip.ts`, `src/contracts/vertex-tooltip.test.ts`, `src/ui/vertex-tooltip.ts`, `src/ui/renderer.css`, `test/e2e/vertex-tooltip.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: 80 branches on HEAD; and a vertex 3 px above the bottom. Probe: session.walk at renderer.ts:428
client 335, scroll 1023, chips 85, visible 25
box height 157, --tooltip-line 161px
vertex-tooltip -g walk 1 passed; commit-walk 7 passed; stale-load-more 2 passed
```

**#90 · Headings truncate in a narrow window; a text column stops at 600**  
*still real; product; severity low; size XS; run+read; challenged: upheld. User meets it: rarely: small window, or a kept wide Graph.*  
The Graph half is fixed: it was kept over 600 (src/contracts/graph-options.ts:163; test/e2e/columns.spec.ts:288). Date, Author and Commit still stop at 600 (graph-options.ts:153), ample. On chaos at 720, Commit is cut (51 of 60 pixels); with a kept wide Graph the headings read "D...", "A...", "C...". No heading has a title. **Fix:** Give each heading its name as title, the cut message still winning on Graph. Leave the 600 and 40 limits. **Test:** The Commit heading at 720 pixels has title Commit; none today. **Files:** `src/ui/column-header.ts`, `test/e2e/columns.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: chaos at 720 x 420, then drags at 1900
720: Date 81 whole, Author 91 whole, Commit 51 of 60 cut
Date dragged 900 px: 600; Graph dragged: 1559
```

**#91 · Column menu and dividers unreachable by keyboard**  
*still real; product; severity low; size L; run+read; challenged: amended. User meets it: yes: keyboard-only users.*  
The head's cells and dividers are plain div elements with no tabindex or role (src/ui/column-header.ts:101-114) and only pointer listeners. Tab cycles five bar controls; Shift+F10 and the Menu key open nothing; the menu is the only place columns are hidden. But no row, details or commit menu is reachable by keyboard either: the first arrow needs open details (src/ui/keys.ts:126). Deliberate in the S09 slice document. **Fix:** First give the list a Tab stop, the wider gap; then make the head one Tab stop that opens its menu on Enter, Shift+F10 or the Menu key, with dividers as separators moved by Left and Right. **Test:** Tab to the list and to the head, Enter, arrows, Enter hides Date with no pointer; impossible today. **Files:** `src/ui/column-header.ts`, `src/ui/keys.ts`, `src/ui/graph-table.ts`, `src/ui/renderer.css`, `test/e2e/columns.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: Tab x 30, then Shift+F10
focusable or role-bearing elements in .graph__head: 0
.graph__menu visible after Shift+F10: false
```

**#92 · No way back to an automatic Graph width**  
*already fixed; product; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
E01-M05 added a double-click on the Graph divider (src/ui/column-header.ts:301-305) and the menu entry Automatic Graph Width (:264-268), held by test/e2e/columns.spec.ts:206, green here.

```text
$ npx playwright test --project=application test/e2e/columns.spec.ts
ok 206:1 the Graph width goes back to automatic by a double-click or by the menu, and a press alone changes nothing
10 passed (19.6s)
```

**#94 · Hovered open row barely differs from an open row in Light**  
*still real; product; severity low; size XS; run+read; challenged: upheld. User meets it: rarely: only on the open row, where the tooltip and larger dot also show.*  
Recomputed from the tokens at src/ui/renderer.css:25-26: hover against open is 1.02 in Light and 1.10 in Dark; against the surface 1.19 and 1.18. The hue does change, blue to grey. test/e2e/vertex-tooltip.spec.ts:72 only compares with a quiet row. **Fix:** Give the hovered open row its own shade, a darker blue at about 1.15 against --open-row, instead of --hover-row. **Test:** Hovering the open row's vertex: contrast with the open colour at least 1.1 in both themes. **Files:** `src/ui/renderer.css`, `test/e2e/vertex-tooltip.spec.ts`.

```text
$ node script: WCAG contrast of the CSS tokens
light hover/open 1.02, hover/surface 1.19
dark hover/open 1.10, hover/surface 1.18
```

**#95 · Hiding a column moves the one to its left, against the task's words**  
*obsolete; prose; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
Description takes the freed width, so whatever stands between moves right with its width unchanged. The slice document says so (docs/plan/E01-commit-graph/M02-graph-fidelity/S09-columns.md:35-38) and test/e2e/columns.spec.ts:145 holds it. The contradicted task file is not in the repository.

```text
$ throwaway playwright spec on the built app under xvfb: hide Commit on chaos at 1280
before: Date left 893, Author left 1033
hidden: Date left 977, Author left 1117 (both +84, widths kept)
```

**#98 · No case holds the .details clause of the tooltip's targetRow**  
*obsolete; gate-or-test; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
Settled: the clause is redundant. The details area is appended to the spacer beside the rows (src/ui/graph-table.ts:238), never inside one, so closest('.row') is null and src/ui/vertex-tooltip.ts:188-190 answers -1 anyway. Without the clause all 10 cases stay green, including :146 for the open area.

```text
$ drop .details from targetRow; npx playwright test --project=application test/e2e/vertex-tooltip.spec.ts
10 passed (22.8s)
```

**#100 · Some column states never looked at**  
*obsolete; measurement; severity none; size XS; run; challenged: upheld. User meets it: no.*  
Looked at on chaos: Light after dragging Graph and Author, Dark by default at 1280, and 720 x 420 with details open, plus Dark at 720. Head, rows, canvas and details line up, nothing overlaps, and the scroll width equals the client width. Cramped only: at 720 with a kept wide Graph the text columns are about 40 pixels. Dates cut in these states are the new finding N2.

```text
$ throwaway playwright spec on the built app under xvfb: screenshots of the four states
720 x 420: Graph 320, Description 162, Date 81, Author 91, Commit 51
```

**#107 · Ctrl+arrows move the details while the graph's menu is open**  
*still real; product; severity low; size XS; run+read; challenged: upheld. User meets it: rarely: a modified arrow with a menu open.*  
src/ui/context-menu.ts:105-108 returns before preventDefault for a modified key, and src/ui/keys.ts:123 asks only about the headings' and files' menus, so the arrow moves the open row. Control+ArrowDown moved the details and the menu stayed; Control+ArrowUp with the headings' menu open moved nothing. **Fix:** While the menu is open, withhold ArrowUp and ArrowDown whatever modifiers are held; only plain ones step. **Test:** Control+ArrowDown with the menu open leaves the open row's subject unchanged. **Files:** `src/ui/context-menu.ts`, `test/e2e/context-menus-closing.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: open details, right-click the row, Control+ArrowDown
open row: "rename, delete, add..." -> "begin the details history"; menu visible: true
headings' menu, Control+ArrowUp: open row unchanged
```

**#108 · Menu entries drawn in 13.33px Arial instead of the app's font**  
*still real; product; severity low; size XS; run+read; challenged: upheld. User meets it: yes: every right-click menu.*  
All three menus: .context-menu__item (src/ui/renderer.css:1328) and .files__menu-item (:1290) have no font rule, so the buttons keep the browser's default. Computed entry: 13.3333px Arial, inside a 12px system-ui menu. Plainly visible in the screenshot beside the rest of the window. **Fix:** Add font: inherit to both rules. **Test:** Computed font family and size of an entry equal its menu's. **Files:** `src/ui/renderer.css`, `test/e2e/context-menus.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: computed font of the graph's and headings' menus
menu 12px system-ui | entry 13.3333px Arial, 21 px tall
headings' menu 12px | entry 13.3333px Arial
```

**#109 · Focus rests on the page body after a menu or dialog closes**  
*still real; product; severity low; size S; run+read; challenged: amended. User meets it: rarely: someone who right-clicks, closes the dialog, then uses Tab.*  
Focus is already on BODY while the menu opens, before any dialog: rows are not focusable and the menu opens only by pointer. After the dialog closes (src/ui/dialog.ts:136-148), after the menu closes with no dialog, or after a plain click on a label, focus is BODY and the next Tab goes to the bar's first button. The dialog itself loses nothing. **Fix:** On closing the menu or the dialog, focus the list (tabindex -1). Remembering the earlier element cannot work: it is always BODY. Do it with #91. **Test:** After Escape on the tag dialog the active element is the list, not BODY. **Files:** `src/ui/dialog.ts`, `src/ui/context-menu.ts`, `src/ui/graph-table.ts`, `test/e2e/tag-details-keys.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: open the tag dialog by mouse and by arrows+Enter, Escape, Tab
after close: BODY (both ways); next Tab: bar__open
```

**#146 · No case tells a graph cut by its lanes from one cut by its labels**  
*still real; gate-or-test; severity low; size XS; run+read. User meets it: no.*  
Reproduced. Comparing with state.wantedGraph, which includes aligned labels, instead of graphColumnWidth(maxLane) at src/ui/column-header.ts:160 leaves the 22 cases of the three columns files green, and the 4 of graph-look-labels.spec.ts too. **Fix:** Add a case: small fixture, aligned labels, drag Graph under the labels but above the lanes; expect no graph--cut and no title. **Test:** That case, under the wantedGraph mutation. **Files:** `test/e2e/columns.spec.ts`.

```text
$ column-header.ts:160 -> state.wantedGraph; npx playwright test --project=application test/e2e/{columns,columns-press,columns-chaos,graph-look-labels}.spec.ts, one at a time
columns 10 passed; columns-press 2 passed; columns-chaos 10 passed; graph-look-labels 4 passed
```

**#147 · No case holds that the diff's encoding select shrinks before the path**  
*still real; gate-or-test; severity low; size XS; run+read. User meets it: no.*  
Reproduced. With flex: 0 0 auto in place of flex: 0 1000000 auto at src/ui/renderer.css:947, the 8 cases of diff-view-beside.spec.ts and the 3 of diff-view-encoding.spec.ts stay green. **Fix:** In the 480-pixel case (diff-view-beside.spec.ts:168) assert that the select is narrower than its natural width, and at its 8em minimum if the title is cut. **Test:** That assertion, under the mutation. **Files:** `test/e2e/diff-view-beside.spec.ts`.

```text
$ renderer.css:947 -> flex: 0 0 auto; npx playwright test --project=application test/e2e/diff-view-beside.spec.ts, then diff-view-encoding.spec.ts
8 passed (9.8s)
3 passed (6.0s)
```

**#148 · The fade of a cut graph doubles graphics CPU time in software drawing**  
*still real; product; severity low; size S; run+read; challenged: amended. User meets it: rarely: a cut graph on a machine without graphics acceleration.*  
Drawing in software, 300 scrolled frames cost the graphics process 1040 to 1090 ms with the mask (src/ui/renderer.css:752), 580 to 590 with none, 590 to 610 with an overlay element and 590 to 730 with the fade erased inside the canvas, which looks like the mask in screenshots. An overlay also fades aligned labels. With graphics hardware: not measured. **Fix:** Erase the last 24 pixels with a destination-out gradient at the end of the paint in src/ui/graph-canvas.ts, and drop the mask rule. **Test:** No budget reads the cost; a case can assert that a cut canvas has no mask-image and that its last pixel column is transparent. **Files:** `src/ui/graph-canvas.ts`, `src/ui/renderer.css`, `src/ui/graph-table.ts`, `test/e2e/columns-chaos.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: /proc CPU time of the GPU process, 4 alternating pairs; then mask against overlay, 3 pairs
mask 2460 2450 2450 2410 | none 1350 1340 1350 1350
mask 2310 2640 2260 | overlay 1340 1370 1250
```

**#149 · A graph a few pixels narrower than its padding says branches are cut**  
*still real; product; severity low; size S; run+read; challenged: upheld. User meets it: rarely: a Graph column dragged to about its lanes' width.*  
src/ui/column-header.ts:160 compares with graphColumnWidth, whose right padding is 12 (src/ui/geometry.ts:85, :252). On remotes (4 lanes, need 66) a 64-pixel column shows every dot whole yet carries graph--cut, the title "Some branches are cut off" and a visibly faded last lane (screenshot). **Fix:** Compare with the last lane's centre plus the hovered dot's radius (54 + 5 here) instead of the full padded width. **Test:** On remotes at 64 pixels: no graph--cut and no title. **Files:** `src/ui/column-header.ts`, `src/ui/geometry.ts`, `src/ui/renderer.css`, `test/e2e/columns.spec.ts`.

```text
$ throwaway playwright spec on the built app under xvfb: remotes fixture, drag Graph to its 64 floor
graph 64, class "graph graph--cut", title "Some branches are cut off. Drag the edge or widen the window to see more."
```

### End-to-end suite

**#23 · Opening-from-path poll read no git.exe: a blocked first PowerShell query (likely)**  
*still real; gate-or-test; severity low; size S; run+read; challenged: upheld. User meets it: no.*  
processesNaming is a synchronous PowerShell call (test/e2e/support/opening-frames.ts:63-73), and test/e2e/opening-from-path.spec.ts:121 is the e2e job's first. Both reds lasted 47.3 and 47.4 s against 32 s green: one query blocked about 45 s outlives the 30 s hook (test/e2e/support/opening-frames.ts:45). Blocking the first call 35 s on Linux gave the runner's text. Why PowerShell stalled is not proved; a fixed Windows timeout is an inference. **Fix:** Make the query asynchronous and timed, warm PowerShell before the launch, discard a sample slower than the poll, print the command lines seen. Also give the hook its executable bit (test/e2e/support/opening-frames.ts:57): without it three cases fail on Linux. **Test:** A case that blocks the first query 35 s fails at line 121 today and passes after; a poll on a name no process has lists what it saw. **Files:** `test/e2e/support/opening-frames.ts`, `test/e2e/opening-from-path.spec.ts`, `test/e2e/opening-late-notice.spec.ts`, `test/e2e/opening-notice.spec.ts`.

```text
$ gh api repos/paulo-raoni/trunks-graph/actions/jobs/145029748026/logs
Expected: > 0  Received:   0
- Timeout 10000ms exceeded while waiting on the predicate
> 121 | await expect.poll(() => processesNaming('git.exe', slow)).toBeGreaterThan(0);
```

**#33 · End-to-end suite times out on a loaded shared machine**  
*obsolete; process; severity none; size XS; read; challenged: upheld. User meets it: no.*  
The premise is gone: since the 2026-12-06 ruling the whole end-to-end suite runs in continuous integration only (AGENTS.md:610-613), and executors run just the files they edit. The wall-clock limits themselves are unchanged (playwright.config.js:53-54, 60 s per case and 10 s per expect), so a loaded local machine can still time out (inference).

**#34 · 'Element is not visible' on the runner: a test race, cause proved**  
*still real; gate-or-test; severity low; size S; run+read; challenged: amended. User meets it: rarely, and only as a related effect: a files list rewritten between press and release opens another file.*  
Choosing a view recomputes the rows at once but repaints the pooled row elements a frame later (src/ui/file-pane.ts:164, :179); Playwright keeps the element it resolved, which is then hidden (:156) or rewritten to another file. A planted 300 ms repaint gave both recorded symptoms. A sampler on the runner saw the name move one row within 5 ms, then 'not visible'. A click inside that frame is dropped (:198). **Fix:** One shared helper: after choosing the list, wait until no `.files__row--folder:not([hidden])` is left, then click; it replaces the copied two-frame waits (test/e2e/diff-view.spec.ts:69-73). diff-view-encoding.spec.ts needs none: its files are flat. **Test:** With the repaint delayed 300 ms, two cases of diff-view.spec.ts go red under the two-frame wait and stay green under the state wait. Tried here. **Files:** `test/e2e/support/diff-view.ts`, `test/e2e/diff-view.spec.ts`, `test/e2e/diff-view-closing.spec.ts`, `test/e2e/diff-view-over.spec.ts`.

```text
$ grep -c 'element is not visible' over the logs of the 15 failed end-to-end jobs after 2026-12-04
0
```

**#35 · Frame reader reads only the third document**  
*still real; measurement; severity low; size M; run+read. User meets it: no.*  
Still true. initScriptFirst reloads once or twice until the reader ran first (test/e2e/support/budgets.ts:147-170). In the end-to-end job of run 51233281428 at ed7e4de all three watchedWindow launches needed both reloads, so each read the third document; the same two reloads happened here. No case reads the cold first document. **Fix:** Install the reader before the window is created, or measure cold launches by another route and record that the first document shows the same frame order. **Test:** A notice shown in the first frame of the first document only must turn the case red. **Files:** `test/e2e/support/opening-frames.ts`, `test/e2e/support/budgets.ts`.

```text
$ end-to-end job log of run 51233281428, grep reloaded
3 x the first document holds the frame reader false: reloaded
3 x the reloaded document holds the frame reader false: ... it is reloaded again
```

**#36 · watchedWindow accepts a reader that ran late**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
After initScriptFirst returns, watchedWindow only waits for a non-null reading (test/e2e/support/opening-frames.ts:312-314). With beforeRenderer planted false at line 238, a scratch case calling watchedWindow got the page back and passed. launchBudgeted does refuse such a launch (its own comment, test/e2e/support/budgets.ts:223-227). **Fix:** Before returning, assert (await reading(page)).beforeRenderer is true, with the reading in the message. **Test:** Plant beforeRenderer false: every case using watchedWindow must go red at that assertion. **Files:** `test/e2e/support/opening-frames.ts`.

```text
$ npx playwright test --project=application <scratch case calling watchedWindow, beforeRenderer planted false>
watchedWindow returned; beforeRenderer = false frames 7
1 passed (1.4s)
```

**#37 · File-notes case stays green with notes hidden**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
wordsOf reads .diff__note by textContent (test/e2e/diff-view.spec.ts:53). With src/ui/diff-body.ts:292 changed to always hide the notes, the case stayed green. The suite as a whole is not blind: diff-view-stack.spec.ts:310 went red under the same mutant, through the notes box's height, so only the named case has the gap. **Fix:** In wordsOf keep only notes whose checkVisibility() is true, or read them with allInnerTexts as diff-view-revision.spec.ts:61 does. **Test:** The binary-file entry of this case goes red when the notes container is always hidden. **Files:** `test/e2e/diff-view.spec.ts`.

```text
$ npx playwright test --project=application test/e2e/diff-view.spec.ts -g 'a click on a changed file'
baseline: 1 passed (2.6s)
mutant (notes always hidden): 1 passed (2.1s)
```

**#38 · Closing cases pass when the diff failed to draw**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
showDiff waits only for the view open and the area docked (test/e2e/diff-view-closing.spec.ts:50-56). With every drawn diff replaced by a failure message (planted in src/ui/diff-body.ts:324-326), all eight cases stayed green. Other files do assert the message is hidden, for example test/e2e/diff-view.spec.ts:78. The line limit counts code lines only (eslint.config.js:33). **Fix:** Add to showDiff: the .diff__message is hidden and a first .diff__row is visible. If the line limit bites, move the shared helpers to a support file. **Test:** With each draw replaced by a failure message, the closing cases that call showDiff go red. **Files:** `test/e2e/diff-view-closing.spec.ts`.

```text
$ npx playwright test --project=application test/e2e/diff-view-closing.spec.ts
baseline: 8 passed (11.5s)
mutant (each draw becomes 'planted failure'): 8 passed (7.7s)
```

**#41 · Exit handler's stopping of processes is untested**  
*still real; gate-or-test; severity low; size S; run. User meets it: no.*  
With launchedOn (test/e2e/support/profile.ts:123-125) made a no-op, profile-cleanup.spec.ts stayed green. It asserts only on directories (lines 73-81), never on processes. Run here with TMPDIR added to the spec's environment, which Linux needs. Playwright may stop the application itself, so the handler's own effect on Windows was not measured. **Fix:** Unit-test the handler in a child node process: register a directory and a sleeping child, exit, then require the child gone. Export or reuse the existing functions. **Test:** With launchedOn a no-op, the sleeping child survives the exit and the check goes red. **Files:** `test/e2e/profile-cleanup.spec.ts`, `test/e2e/support/planted-failure.ts`.

```text
$ npx playwright test --project=application test/e2e/profile-cleanup.spec.ts (TMPDIR added)
baseline: 1 passed (7.9s)
mutant (launchedOn does nothing): 1 passed (7.6s)
```

**#42 · Temp folders of a timed-out case are left behind**  
*still real; gate-or-test; severity low; size S; run; challenged: amended. User meets it: no.*  
A case that never ends in test/e2e/shown-references.spec.ts:186 left its own profile folder, 2.1 MB; test/e2e/budgets-start.spec.ts:198 is unregistered too. Folders removed only in a `finally` share the risk: test/e2e/commit-walk.spec.ts:255, test/e2e/budgets-git.spec.ts:122, test/e2e/keyboard-cost.spec.ts:266, test/e2e/file-diff.spec.ts:153, test/e2e/file-actions.spec.ts:271, test/e2e/file-actions-guards.spec.ts:80, test/e2e/diff-view-closing.spec.ts:308. Cases cleaned in afterEach (theme, columns) left none. The source of the 49 folders remains unknown. **Fix:** One helper that makes a temporary directory and registers it with madeProfile; use it wherever a case calls mkdtempSync, and hand launched processes to launchedOn. **Test:** A planted never-ending case that uses its own profile must leave no folder; today it leaves one. **Files:** `test/e2e/support/fixtures.ts`, `test/e2e/support/profile.ts`, `test/e2e/budgets-start.spec.ts`, `test/e2e/shown-references.spec.ts`, `test/e2e/commit-walk.spec.ts`, `test/e2e/budgets-git.spec.ts`, `test/e2e/keyboard-cost.spec.ts`, `test/e2e/file-diff.spec.ts`, `test/e2e/file-actions.spec.ts`, `test/e2e/file-actions-guards.spec.ts`, `test/e2e/diff-view-closing.spec.ts`.

```text
$ npx playwright test --project=application test/e2e/shown-references.spec.ts -g 'Show Tags is kept for' (planted hang)
Test timeout of 1ms exceeded.
2.1M git-graphical-standalone-s04-profile-oWNxFI
```

**#43 · stopTree runs taskkill by bare name**  
*still real; gate-or-test; severity low; size XS; read. User meets it: no.*  
test/e2e/support/profile.ts:51 still calls execFileSync('taskkill', ...), found by the system's search path. The product resolves the full path with taskkillPath, already exported (src/adapters/git-process.ts:166). Windows-only code, so not run here. **Fix:** Import taskkillPath from the adapter and fall back to child.kill() when it returns null. **Test:** A check that a taskkill placed first on PATH is not the one run (Windows only). **Files:** `test/e2e/support/profile.ts`.

```text
$ sed -n 51p test/e2e/support/profile.ts
execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
```

**#50 · Try end-to-end windows on another virtual desktop**  
*cannot be decided here; feature; severity none; size M; read; challenged: upheld. User meets it: no.*  
Not done: outside docs/PLAN.md:936-940 nothing in the documents, scripts or tests mentions a virtual desktop. It needs a Windows desktop to measure. Its value fell when the whole suite moved to continuous integration (AGENTS.md:610-613): locally only edited end-to-end files still open windows. **Fix:** Ask the owner whether the experiment is still wanted now that lanes no longer run the suite locally; otherwise close it.

```text
$ grep -rniE 'virtual desktop' docs/*.md AGENTS.md scripts test
docs/PLAN.md:940:    that a window on another virtual desktop is painted is not yet measured.
```

**#85 · Shown-references probes go red only by timeout**  
*obsolete; process; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
Nothing is wrong to repair. The cases use Playwright's retrying assertions, so a red comes after the 10 s expect limit (playwright.config.js:54) but names the line, the locator, the expected and the received count. Reproduced here with the tags always read (src/adapters/git-commands.ts:382); probe run 47983591553 on the runner reads the same way.

```text
$ npx playwright test --project=application test/e2e/shown-references.spec.ts -g 'Show Tags removes' (tags always read)
- Expect "toHaveCount" locator('.row:not([hidden]) .ref--tag') with timeout 10000ms
23 x locator resolved to 1 element - unexpected value "1"
1 failed  shown-references.spec.ts:130:1
```

**#111 · Legacy-encoding markup case went red once: a runner stall, which step unknown**  
*still real; gate-or-test; severity low; size S; run+read; challenged: amended. User meets it: no.*  
Attempt 1 of run 49855878926 took 18.8 to 35.6 s for five consecutive cases that take under 2.5 s on attempt 2 (read). Two plants each give the exact record, `Array []` after 10 s: a reply 11 s late (src/app/handlers.ts:332) and row painting stalled 14 s (src/ui/diff-body.ts:250). A failed reply would read the same: the poll at test/e2e/diff-view-encoding.spec.ts:241 never looks at `.diff__message`. **Fix:** Give the row poll itself the file's longer launch bound, and on failure print the view's message and whether the view is open. Waiting only for `.diff__message` to hide is not enough: the painting plant stayed red with it. **Test:** Either plant: today's case is red, the repaired one green; a planted failure reply stays red and names its message. **Files:** `test/e2e/diff-view-encoding.spec.ts`.

```text
$ gh api repos/paulo-raoni/trunks-graph/actions/jobs/153628183607/logs
x 140 diff-view-encoding.spec.ts:236:1 (31.7s)
- Expected - 5  + Received + 1
- Timeout 10000ms exceeded while waiting on the predicate
```

### Budgets and gates

**#24 · Start budget leaves out the compositor's presentation time**  
*still real; gate-or-test; severity medium; size S; run+read. User meets it: rarely: a slower first visible frame could ship unnoticed.*  
test/e2e/budgets-start.spec.ts:192 returns only the time to the main-thread paint mark; presentation is computed at :124 and printed at :169 but compared with nothing. In 14 recent runner jobs (seven runs) it was printed for 263 launches: 7 to 101 ms, median 47. No launch-time verdict of any kind exists on the runner until #26 is repaired. **Fix:** After #26: print the median presentation of the ten launches as its own figure and give it a paired verdict; the owner rules whether the ADR's budget includes it. **Test:** With the first frame's presentation delayed by a planted amount above the paired threshold, the new figure's paired verdict goes red. **Files:** `test/e2e/budgets-start.spec.ts`, `scripts/gates/budgets-paired-cases.js`, `docs/ADR-0002-architecture-and-performance.md`, `perf/baselines.json`.

```text
$ grep of 'presented N ms' in the start-empty and start-open job logs of 7 runs
263 launches: min 7, median 47, max 101 ms
```

**#25 · Absolute wall-clock limits unread on a free or reference machine**  
*cannot be decided here; measurement; severity low; size M; read. User meets it: no.*  
AGENTS.md:721-726 keeps the absolute limits recorded but not deciding, and orders every review to carry this finding until a free or reference machine reads them. Nothing at this commit names a reference machine. It is a standing item needing hardware, not a code change; a shared Linux container cannot settle it. **Fix:** One free-machine run of `npm run gates:budgets` on Windows, readings recorded, or an owner ruling that the paired verdict is enough.

**#26 · Cold-start budgets never produce a verdict on the CI runner**  
*still real; gate-or-test; severity high; size S; run+read; challenged: amended. User meets it: rarely: a slower start could ship with a green pipeline.*  
test/e2e/budgets-start.spec.ts:120 requires the first mark to be no earlier than Chromium's first paint, but the first mark is usually of the still blank document, whose frames paint nothing (test/e2e/support/budgets-page.ts:213-222). On the runner 138 of 140 readings in seven runs end there, 1.2 to 539.5 ms early; :121 never fails. Reproduced here on launches not reloaded. That the runner's first mark is blank is an inference. **Fix:** Delete the assertion at :120 and keep :121: first paint and first contentful paint were one event in every launch read, so a narrowed :120 would only repeat :121. Correct the comments at test/e2e/budgets-start.spec.ts:105-111 and test/e2e/support/budgets-page.ts:61-64. **Test:** On the runner both start cases print a figure in every reading instead of `unmeasured`; then a 200 ms delay planted in the open turns the paired verdict red. **Files:** `test/e2e/budgets-start.spec.ts`, `test/e2e/support/budgets-page.ts`.

```text
$ temporary e2e probe, not committed: 30 application launches on the 10000-commit fixture, comparing marks with performance 'paint' entries
{"launches":30,"notReloaded":1,"line120Fails":15,"ofThoseFirstMarkWithoutBar":15,"line121Fails":0}
```

**#27 · Second series and timeout of cancel-memory untried on a runner**  
*already fixed; measurement; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
The second series has since run on a runner: run 49215049339 (dev, 2026-12-14) read the completed-opens utility figure red in the first series and green in the second; the job passed in 87 minutes. The limit is 150 (.github/workflows/ci.yml:267-268). The timeout itself has not been seen to stop a job, but it no longer lacks a two-series reading.

```text
$ GET actions/jobs/151403922005/logs | grep -E 'case cancel|series:'
case cancel-memory: ... second series read
first series: RED (Base median 22.4, head median 27.4, ...)
second series: GREEN (Base median 23.5, head median 26.3, ...)
```

**#28 · A whole-millisecond figure gives the paired verdict no margin**  
*still real; gate-or-test; severity low; size XS; run+read. User meets it: no.*  
test/e2e/open-repository.spec.ts:184 rounds the worst round trip to a whole millisecond. In seven recent runs 62 of 70 readings print 1 and 8 print 2; with Base all at 1, a head median of 2 is red. The idle counts of `memory` are zero on purpose and need no change. **Fix:** Print the worst round trip with one or two decimals; the figure parser already accepts decimals (scripts/gates/budgets-paired-figures.js:28-29). A minimum absolute margin may still be needed: measure the spread first. **Test:** A verdict test feeding readings of 1.4 and 1.6 ms as the case prints them, expected green; rounding turns it red. **Files:** `test/e2e/open-repository.spec.ts`.

```text
$ node: pairedVerdict([1,1,1,1,1],[2,2,2,1,1]) from scripts/gates/budgets-paired-figures.js
{"verdict":"red","baseMedian":1,"headMedian":2,"spread":0,"margin":0.05}
```

**#29 · Memory verdict sits near the 5 MiB allowance for the opening notice**  
*obsolete; measurement; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
The allowance compared a head with the opening notice against a Base without it. Every Base since v0.5.0 contains the notice, so the paired verdict no longer measures it. In seven recent runs the head-minus-Base median of private memory was between about -3.2 and +3.2 MiB and every verdict was green, against a threshold of 11 MiB or more.

```text
$ GET logs of the budgets (memory) jobs of 7 runs
run 51233281428: GREEN (Base median 140976128, head median 137617408, ...)
run 49823095481: GREEN (Base median 135598080, head median 138948608, ...)
```

**#30 · Idle processor time against Base is inconclusive**  
*obsolete; measurement; severity low; size S; run+read; challenged: amended. User meets it: no.*  
The question was what E04-M02-S05 cost; that slice is inside every Base now. In seven recent runs the head read above Base in five and below in two, all 0.02 to 0.05 per cent of one core. The printed readings step by about 0.0052, single clock ticks, so small differences mean nothing; run 50992134954 read the figure red once, then green, at the cost of a second series (136 minutes).

```text
$ GET logs of the budgets (memory) jobs of 7 runs
run 50992134954 first series: RED (Base median 0.021, head median 0.047, ...)
second series: GREEN (Base median 0.021, head median 0.031, ...)
```

**#31 · The memory case's six planted regressions were only shown together**  
*still real; measurement; severity low; size M; read. User meets it: no.*  
docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S03-carried-suites-gates-sentences.md:154 still says the six plants were read in one arm. Every verdict has been seen red and green; what is missing is only that each plant moves its own verdict. I found no later record of separate plants. Low value: hours of runner time to refine a gate already seen failing. **Fix:** Six single-plant probe branches running only the memory case, or accept the record as it is and close. **Files:** `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S03-carried-suites-gates-sentences.md`.

**#32 · cancel-memory cannot see a leak of one first page per cancel**  
*still real; gate-or-test; severity low; size M; read. User meets it: no.*  
test/e2e/budgets-cancel-memory.spec.ts:20-22 states the limit; the bound is 5 MiB (:58, :226). Reading src/app/repository-host.ts:232-243, a cancel puts back the one state it replaced and keeps no list, so I see no leak today; the gate would simply miss a page-sized one introduced later. **Fix:** Hold a count, not mebibytes: after forced collection, count live repository states in the utility process (weak references) and require at most two. **Test:** Planting an array that keeps each cancelled state: the count reads about ten instead of at most two. **Files:** `test/e2e/budgets-cancel-memory.spec.ts`.

**#46 · The paired budgets output folder is not gitignored**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
scripts/gates/budgets-paired.js:221 writes `budgets-paired/` in the working directory, and .gitignore has no line for it. After a local paired run the worktree is dirty, which the executor's rules forbid, and the tree-walking gates read the logs, since scripts/gates/tree.js:25-35 does not skip the folder either. **Fix:** Add `budgets-paired/` to .gitignore and to `GENERATED` in tree.js. Same task as #93. **Test:** `git check-ignore budgets-paired/x.txt` exits 1 without the line. **Files:** `.gitignore`, `scripts/gates/tree.js`.

```text
$ git check-ignore -v budgets-paired/x.txt; echo $?; mkdir budgets-paired && touch budgets-paired/x; git status --short
1
?? budgets-paired/
```

**#47 · gates:boundaries is red in a worktree whose node_modules is a link**  
*still real; gate-or-test; severity low; size XS; run+read; challenged: amended. User meets it: no.*  
With node_modules a symbolic link the gate reports 75 false violations; plain install, none; with `preserveSymlinks: true` in the options at .dependency-cruiser.cjs:212, none. Planted electron and ui imports in src/core/layout/index.ts give the same four errors linked or plain, with or without the option. That the original lane's install was a link is an inference. **Fix:** One line, `preserveSymlinks: true`. A planted forbidden import was checked and still goes red; only a Windows junction is unchecked. **Test:** A gate test running the boundary check over a copy with linked node_modules expects zero violations; red without the option. **Files:** `.dependency-cruiser.cjs`.

```text
$ npx depcruise src --config .dependency-cruiser.cjs (copy of the tree, node_modules symlinked), before and after the option
before: x 75 dependency violations (75 errors, 0 warnings)
after: no dependency violations found (278 modules, 1309 dependencies cruised)
```

**#77 · gates:quick was not green as one run at several lane heads**  
*obsolete; process; severity none; size XS; read; challenged: amended. User meets it: no.*  
The rule changed on 2026-12-06: AGENTS.md:608-613 has lanes run locally only the gates that need no window, and the runner's jobs at the head decide. Leftovers: TASK_TEMPLATE.md:68 still tells an executor to run exactly the named tier, and .github/CONTRIBUTING.md:35 and :65 ask outside contributors for a whole local gates:quick.

**#78 · Paired series ran beside other gate runs sharing a scratch folder**  
*obsolete; process; severity none; size XS; read; challenged: upheld. User meets it: no.*  
Paired series now run in continuous integration (AGENTS.md:610-613), one job per case, each on its own runner holding both trees (.github/workflows/ci.yml:250-272), so no other gate run or lane shares the machine or a scratch folder. The issue itself says no past reading was shown wrong.

**#84 · Cold-start figures of start-empty and start-open unmeasured on the runner**  
*still real; gate-or-test; severity high; size S; run+read; challenged: upheld. User meets it: rarely: a slower start could ship with a green pipeline.*  
Duplicate of #26: same two cases, same assertion (test/e2e/budgets-start.spec.ts:120), same cause. All 138 failed comparisons in seven runs are at that line, in both cases and both trees; the newest dev run, 51233281428, still reads `unmeasured`. Close together with #26. **Fix:** See #26: delete the assertion at :120, keep :121. **Test:** See #26. **Files:** `test/e2e/budgets-start.spec.ts`, `test/e2e/support/budgets-page.ts`.

```text
$ GET logs of budgets (start-empty) in run 51233281428 | grep unmeasured
carried finding: unmeasured on the runner: cold start to a painted window, empty repository, fastest of ten
```

**#93 · gates:provenance reads git-ignored folders and fails locally**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
Reproduced. .gitignore:38 ignores `.omc/`, but the walk skips only the fixed list at scripts/gates/tree.js:25-35 and reads every other ignored folder (scripts/gates/provenance.js:61). `.worktrees/` is also absent from the list, though another caller adds it by hand (scripts/gates/mutation-remeasure.js:412). A false red teaches people to ignore this gate. **Fix:** Walk what git calls tracked or untracked-but-not-ignored (`git ls-files -co --exclude-standard`), which still sees unstaged files; or add the ignored folders to `GENERATED`. **Test:** New gate test: an ignored folder holding a token gives no finding, and an unstaged, non-ignored file holding it still does. **Files:** `scripts/gates/tree.js`.

```text
$ mkdir .omc; write one listed token into .omc/note.txt; node scripts/gates/provenance.js; echo $?
provenance: 1 finding(s)
.omc/note.txt names the extension's publisher
1
```

**#96 · Scrolled mean frame cost rose 11.7 % over E01-M02**  
*cannot be decided here; measurement; severity low; size M; run+read. User meets it: no.*  
The rise is inside every later Base, so no current gate can show it again. Seven recent runs read head medians of 3.54 to 4.28 ms, level with their Bases (largest rise 0.09 ms) and under the 8 ms ceiling at perf/baselines.json:93. Which slice added it needs a paired Windows series of old commits. **Fix:** Optional: paired frames-scroll series between the slice merges of E01-M02. Suggest closing unless scrolling is felt slow. **Files:** `src/ui/graph-table.ts`, `src/ui/graph-canvas.ts`.

```text
$ GET logs of the budgets (frames-scroll) jobs of 7 runs
run 51233281428: GREEN (Base median 4.142, head median 4.075, ...)
run 49991992527: GREEN (Base median 3.544, head median 3.54, ...)
```

**#97 · Three listed mutation survivors remain**  
*obsolete; measurement; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
Still exactly three, none new, and each carries its reason: scripts/gates/mutation-survivors.json:16 is caught by the contract gate, :24 and :32 are recorded as changing no observable behaviour. The list is the ratchet doing its job; there is nothing to repair.

```text
$ GET log of the mutation job of run 51233281428 | grep '^mutation:'
mutation: 4519 mutants - 4474 killed, 42 timeout, 3 survived ...
mutation: survivor baseline - 3 entries; ... survivors of this run not on the list 0
```

**#101 · Utility process holds 3 to 4 MiB more after ten opens since E01-M02**  
*obsolete; measurement; severity low; size M; run+read; challenged: amended. User meets it: no.*  
The rise is real but not new. Pooled over 107 budget job logs, launches fall into two levels, about 23 and 28 MiB. The share at the high level (26 MiB or more) was 71% for E07-M01, 23% for E04-M02, 44 to 50% for E01-M02 and 74% for E05-M01; the newest Base reads 89%. So the high level is older than E01-M02, and the level itself has not climbed.

```text
$ GET log of budgets (cancel-memory) in run 51233281428 | grep 'ten completed'
utility process, MiB, in order: 27.6 29.4 24.0 29.2 29.5 27.6 28.1 29.2 27.7 27.9
```

**#102 · Reviews of a memory case should print the pooled history**  
*still real; process; severity low; size S; read. User meets it: no.*  
No rule or script asks for it: AGENTS.md has no mention of pooled history. The paired script does print every reading of its own run (scripts/gates/budgets-paired.js:146-152), but nothing from earlier runs, and its artifacts are kept three days (.github/workflows/ci.yml:306-311). Job logs older than that still hold the figures. **Fix:** Either one sentence in the review section, or a small script that prints one figure over the last N runs from their job logs. **Files:** `scripts/gates/budgets-paired.js`, `AGENTS.md`.

```text
$ grep -c pooled AGENTS.md
0
```

**#110 · The renderer.js size budget is 12 bytes looser than its rule**  
*still real; gate-or-test; severity none; size XS; run+read. User meets it: no.*  
Still there, and the same drift happened again: the carried margin went 201, 213, then 229 bytes, by the comments at scripts/gates/size-budget.json:47-52. So 28 bytes, not 12, are inherited. renderer.js measures 91317 against 91428, 111 bytes to spare. **Fix:** Next lane that moves this budget subtracts 28 (91400 today) in the same edit; not worth a task of its own. **Files:** `scripts/gates/size-budget.json`.

```text
$ npm run build && npm run gates:size
size: renderer.js 91317 bytes, 69 modules
size: ok
```

### Release, installer, platforms

**#20 · Web integration: embeddable component and snapshot format**  
*still real; feature; severity none; size L; run+read. User meets it: no.*  
Nothing is built: no `schemaVersion` in src or scripts. E08-M01 (approved, next milestone) covers the snapshot, exporter and Pages demo (docs/plan/E08-web-demo/EPIC.md:20). The `<git-graph>` component is out of E08 (EPIC.md:29) and has no milestone. An umbrella issue, not a finding. **Fix:** Leave it to E08-M01. After that milestone, narrow the issue to the embeddable component, the only part left without an owner-approved epic.

```text
$ grep -rn schemaVersion src scripts | wc -l
0
```

**#21 · Hosted (SaaS) mode**  
*still real; feature; severity none; size L; read. User meets it: no.*  
An open question, deliberately parked: docs/plan/E08-web-demo/EPIC.md:31 puts any live mode out of scope, and docs/INTEGRATION-WEB.md:4-10 records the owner's 2026-11-20 decision for no live mode. INTEGRATION-WEB.md §7.2 is the floor if it is ever built. No code to triage. **Fix:** Owner's decision: keep as parked, or close as not planned citing INTEGRATION-WEB.md §7.2.

**#22 · Run and verify the application on macOS and Linux**  
*still real; measurement; severity medium; size M; run; challenged: amended. User meets it: yes: anyone on Linux or macOS.*  
Linux in part: built and run as an unprivileged user, without --no-sandbox, under xvfb, it opened a two-commit repository and drew its graph and label (screenshot read); 1478 unit tests and 15 e2e cases green. Only root needs --no-sandbox, which is Electron's rule. One test/fixtures/profile.test.ts case is red, as expected (.github/workflows/ci.yml:132). A real Linux desktop and macOS are untested; README.md:126 says Windows only. **Fix:** Record the Linux result and its limits in README.md and docs/SETUP.md; keep the issue open for macOS and a real Linux desktop. #105 need not come first. **Test:** The one profile.test.ts case is the only unit/fixture red seen here; no Linux e2e job exists to hold the rest. **Files:** `README.md`, `docs/SETUP.md`.

```text
$ npx vitest run --coverage; xvfb-run npx playwright test --project=application test/e2e/archives.spec.ts test/e2e/graph-table.spec.ts
Tests  1478 passed (1478)
15 passed (13.0s)
```

**#44 · Installer include check misses comment lines ending in a backslash**  
*still real; gate-or-test; severity low; size XS; run+read. User meets it: no.*  
`isInstruction` drops any line starting with `;` or `#` and never looks at a trailing `\` (scripts/gates/packaging.js:118-120, :134-136). A planted one gives zero findings. Second guard read, not run: the packager passes `-WX` by default and package.json:106 sets no `warningsAsErrors`; CI packages on every branch run (ci.yml:404-405). **Fix:** In characterFindings or includeMacros, report every comment line that ends in a backslash. **Test:** A packaging.test.ts case: a comment ending in `\` before DeleteRegKey must give one finding; today it gives none. **Files:** `scripts/gates/packaging.js`, `test/gates/packaging.test.ts`.

```text
$ plant `; note \` as first line of customUnInstall, call includeFindings()
baseline 0
planted true findings 0
```

**#45 · No gate reads Publisher, FileDescription or OriginalFilename**  
*still real; gate-or-test; severity low; size S; read. User meets it: rarely, only if a packager upgrade changed the names Windows shows.*  
versionFindings checks product, company, copyright and versions only (scripts/gates/packaging.js:321-345); the PowerShell query selects the same five fields (:356). grep of scripts and test/gates for the three names finds nothing. In electron-builder 26.18.0 the uninstall Publisher comes from the company name the gate already holds, so only the other two are unguarded in practice (inference). **Fix:** Add FileDescription (and OriginalFilename if a value is wanted) to the query and to versionFindings. Leave Publisher: it needs a real install to read. **Test:** versionFindings case with a wrong FileDescription expecting a finding. **Files:** `scripts/gates/packaging.js`, `test/gates/packaging.test.ts`.

```text
$ grep -rn 'OriginalFilename\|FileDescription\|Publisher' test/gates scripts
(no match)
```

**#54 · Uninstaller copy Un_A.exe stays in the temp folder**  
*still real; product; severity low; size S; read; challenged: upheld. User meets it: rarely, a 159 kB file in %TEMP% nobody looks at.*  
customUnInstall removes two keys and the updater folder, nothing for `Un_A.exe` (resources/installer.nsh:40-46). It runs inside that very file, which cannot delete itself (E04-M02 S02-carried-builds-and-installer.md:97). Measured by the project on Windows only; not reproducible here. PLAN.md:799 lists the same thing twice with :958. **Fix:** Owner decision asked by the issue. Recommendation: keep the file and close; a helper process that outlives the uninstaller costs more risk (antivirus) than 159 kB. **Files:** `resources/installer.nsh`, `scripts/gates/packaging.js`, `test/gates/packaging.test.ts`.

**#55 · Stale PendingFileRenameOperations entries after uninstall**  
*obsolete; process; severity none; size XS; read; challenged: upheld. User meets it: no.*  
States leftovers on one test machine that name missing files and vanish at restart (docs/PLAN.md:963-964). Nothing in the repository writes the key; NSIS does it for its own copy, which is #54 (resources/installer.nsh:40-46 has no reboot delete). Windows-only, read not run.

```text
$ grep -rn PendingFileRename resources scripts src test
(no match)
```

**#104 · What the save dialog returns under the ZIP Archive type**  
*cannot be decided here; measurement; severity low; size S; run+read. User meets it: rarely, someone who picks ZIP and types no extension.*  
Windows needs Windows. On Linux (GTK, Electron 44.3.0, same options) with ZIP chosen: a bare name returns bare, which the app refuses (src/app/archive-handler.ts:94-96); `new.tar` stays `.tar`, so a tar is written though ZIP was chosen. The proposed name always ends `.tar` (src/contracts/archive.ts:89), so picking ZIP alone does not give a zip there. **Fix:** Measure by hand on Windows (two minutes). Electron does not return the chosen type, so the robust fix is asking the format before the dialog, or appending `.tar` to a bare name. **Test:** e2e with a stubbed dialog returning an extension-less path, expecting an archive instead of a refusal. **Files:** `src/app/archive-handler.ts`, `test/e2e/archives.spec.ts`.

```text
$ <probe: showSaveDialog with the app's options, ZIP Archive selected, Save clicked>
bare+zip {"canceled":false,"filePath":"<dir>/bare"}
tar+zip {"canceled":false,"filePath":"<dir>/new.tar"}
```

**#105 · Save dialog overwrite confirmation on Linux**  
*still real; product; severity low; size S; run; challenged: amended. User meets it: rarely: only a Linux desktop with no file-chooser portal; no Linux build is shipped.*  
Real application and dialog under openbox: accepting `topic.tar` over an existing file replaced it unasked, with or without `showOverwriteConfirmation` (src/app/archive-handler.ts:70). The same run with xdg-desktop-portal and its GTK backend asked before replacing and left the file intact. So it needs a Linux desktop without a file-chooser portal; mainstream desktops normally ship one (inference). **Fix:** Decide with E07-M02. An unconditional message box would ask twice where a portal exists: ask only where none answered, or record the limit in the documents. **Test:** e2e on Linux: stubbed save dialog returns an existing file and the message box answers Cancel; the file's bytes must be unchanged. **Files:** `src/app/archive-handler.ts`, `test/e2e/archives.spec.ts`.

```text
$ <probe: showSaveDialog, properties ['showOverwriteConfirmation'], defaultPath an existing file, Save clicked>
RESULT {"canceled":false,"filePath":"<dir>/exists.tar"}
plain GTK control: "A file named exists.tar already exists. Do you want to replace it?"
```

**#135 · May an executor reword its own unpushed commit without a task section?**  
*still real; process; severity none; size XS; read; challenged: overturned. User meets it: no.*  
The past event needs nothing: the tree was identical. The issue ends with an open question. AGENTS.md:65-66 still allows an executor's rewrite only with a task section, while AGENTS.md:103-104 frees the orchestrator for its unpushed commits. No later ruling answers it; it is the same question as #71. **Fix:** The owner answers once for #71 and #135: yes is one contract sentence, no closes both. **Files:** `AGENTS.md`.

**#136 · Three sentences say the release runs as npm run release**  
*still real; prose; severity low; size XS; read. User meets it: no.*  
All still there, plus a fourth: ci.yml:10, ci.yml:343, scripts/release.js:10, S01-release-on-tag.md:26. The workflow runs `node …/release.js` (ci.yml:380, :398, :407) and an inline `gh release create` (ci.yml:452). **Fix:** Say `node scripts/release.js`, and that `publish` calls `gh` inline. Decide together with #137. **Files:** `.github/workflows/ci.yml`, `scripts/release.js`, `docs/plan/E07-packaging-and-distribution/M03-release-on-tag/S01-release-on-tag.md`.

```text
$ grep -rn 'npm run release' docs scripts .github
S01-release-on-tag.md:26, release.js:10, ci.yml:10, ci.yml:343
```

**#137 · The release entry of package.json has no caller**  
*still real; gate-or-test; severity none; size XS; read. User meets it: no.*  
package.json:20 defines `release`; the only mentions of `npm run release` are four comments/doc lines (#136), no caller. The workflow cannot use it: tags older than the file lack it (ci.yml:352-353). Harmless, and handy for running `plan` or `summary` by hand. **Fix:** Delete the entry (fits #136's rewording), or keep it and say it is for a person at a terminal. **Files:** `package.json`.

```text
$ grep -rn 'npm run release' docs scripts .github package.json AGENTS.md README.md
4 matches, all comments or prose
```

**#138 · gate inlines package outputs into a run script**  
*still real; gate-or-test; severity low; size XS; run+read; challenged: upheld. User meets it: no.*  
ci.yml:482 still runs `echo '${{ toJSON(needs) }}'`, against the file's own rule at :356. Read in the log of run 51233281428: outputs are pasted into the script. Not exploitable on a trusted push: outputs are a validated tag, version, mode and hash; `gate` holds a read-only token (:64) and is skipped when publishing (:467). **Fix:** Give the step `env: NEEDS: ${{ toJSON(needs) }}` and run `printf '%s\n' "$NEEDS"`. **Test:** None automatic today; a small gate test could refuse `${{` inside any `run:` of ci.yml. **Files:** `.github/workflows/ci.yml`.

```text
$ gh api …/actions/jobs/158342154614/logs
##[group]Run echo '{
    "outputs": {
```

**#139 · plan's push guard is not covered by a test**  
*still real; gate-or-test; severity low; size XS; run; challenged: amended. User meets it: no.*  
Deleting `event === 'push' &&` from scripts/release.js:64, or writing `event !== 'pull_request'`, leaves all 30 release tests green, and a dispatch on a tag ref with no input then plans `publish`. The slip would cost little: a pushed tag publishes itself anyway, `on-main` still checks it, and `gh release create` fails when the tag has a release (.github/workflows/ci.yml:434-435). **Fix:** Add `{ event: 'workflow_dispatch', ref: 'refs/tags/v0.7.0' }` with an empty input to the rehearsal list. **Test:** That added case, with the guard removed. **Files:** `test/gates/release.test.ts`.

```text
$ npx vitest run --config vitest.fixtures.config.js test/gates/release.test.ts (guard removed)
Tests  30 passed (30)
mutant: mode=publish tag=v0.7.0
unmutated: mode=dry-run tag=v0.8.0
```

**#140 · summary's gh command can drift from the one publish runs**  
*still real; gate-or-test; severity low; size S; run. User meets it: no.*  
releaseArguments (scripts/release.js:135-148) feeds only the summary and has no `--repo`; publish writes its own command with `--repo` (ci.yml:451-455). So the unit test at test/gates/release.test.ts:191-204 guards text, not the command that publishes. Three publications have succeeded with the workflow's own. **Fix:** Add `--repo` to releaseArguments and a test that reads ci.yml's publish step and compares it word by word. **Test:** The comparing test: change either side and it goes red. **Files:** `scripts/release.js`, `.github/workflows/ci.yml`, `test/gates/release.test.ts`.

```text
$ node scripts/release.js summary --tree <t> --mode publish --tag v0.8.0 --version 0.8.0 --notes <n>
gh release create v0.8.0 --verify-tag --title "Trunks Graph 0.8.0" … (no --repo)
```

**#141 · Publish mode checks the tree out at a bare tag name**  
*still real; gate-or-test; severity low; size XS; run+read; challenged: amended. User meets it: no.*  
`ref: tag` is still bare (scripts/release.js:48) and goes to checkout (.github/workflows/ci.yml:390). actions/checkout v4's public source resolves an unqualified ref as a branch first, so a branch named like the tag would be built and published under the tag; `on-main` would still pass, because it reads refs/tags (scripts/release.js:245). No such branch exists on the remote. **Fix:** Plan `ref` as `refs/tags/<tag>` in `publication`. **Test:** release.test.ts:78 and :88 assert the bare ref; update them to refs/tags/… (both went red with the fix planted). **Files:** `scripts/release.js`, `test/gates/release.test.ts`.

```text
$ git switch -c v1.0.0 (one commit past tag v1.0.0); node scripts/release.js on-main --tag v1.0.0
on-main exit 0
```

**#142 · A dispatch input starting with -- is read as an option**  
*still real; gate-or-test; severity low; size XS; run. User meets it: no.*  
optionsOf treats any value starting `--` as the next option (scripts/release.js:157). Input `--tag` gives plan a silent dry run (exit 0); `--sha` gives a missing-option error; `-x` is refused properly. Nothing is published. The workflow only checks that the input is not empty (ci.yml:89), so by reading that run would skip every gate and end green. **Fix:** Accept `--name=value` in optionsOf and pass `--input-tag="$INPUT_TAG"`, or read the input from the environment. **Test:** A run of `plan` with input `--tag` expecting exit 1 and `is not a version tag`. **Files:** `scripts/release.js`, `test/gates/release.test.ts`.

```text
$ node scripts/release.js plan --event workflow_dispatch --ref refs/heads/main --sha ed7e4de --input-tag (input: --tag)
mode=dry-run
tag=v0.8.0
exit 0
```

**#143 · Release path proven except a dispatch from another ref; its slice paragraph is stale**  
*still real; prose; severity none; size XS; run+read; challenged: overturned. User meets it: no.*  
Three publications succeeded: a dispatch for v0.7.0 (run 50120544670) and the tag pushes v0.8.0 and v0.9.0, each with `package` and `publish` green. A dispatch from a ref other than main was never run; `plan` run locally with refs/heads/dev publishes, and the condition at .github/workflows/ci.yml:467 never reads the ref for a dispatch. docs/plan/E07-packaging-and-distribution/M03-release-on-tag/S01-release-on-tag.md:94-101 still says none of it is shown. **Fix:** In the prose batch rewrite that paragraph with what the three publications showed and what is still unseen; then close. **Files:** `docs/plan/E07-packaging-and-distribution/M03-release-on-tag/S01-release-on-tag.md`.

```text
$ gh api …/actions/runs/51657046858/jobs; gh api …/releases
package success, publish success
Trunks.Graph.Setup.0.9.0.exe
Trunks.Graph.0.9.0.Portable.exe
```

**#144 · summary command and selectFiles are beyond the task's letter**  
*obsolete; process; severity none; size XS; read; challenged: upheld. User meets it: no.*  
An accepted deviation kept as a record. The slice document lists `summary` as not named by the task (S01-release-on-tag.md:38), and the code documents that selectFiles returns a wrongly named file (scripts/release.js:103), held by test/gates/release.test.ts:163-170. Nothing to change.

**#145 · A pull request's dry run has never been seen**  
*cannot be decided here; measurement; severity low; size S; run+read; challenged: amended. User meets it: rarely: an outside contributor, only if it fails.*  
Zero pull_request runs exist. actions/checkout v4 fetches a missing commit by its hash (public source, read), and the same fetch of a pull request's merge commit by hash worked against a public GitHub repository (run). `package` checks out the base repository with full history (.github/workflows/ci.yml:372-375), so the tags should be there (inference). Only the first pull request run is left to read. **Fix:** Open one throwaway pull request against dev and read `package`. If checkout fails, plan `ref` as github.ref (refs/pull/N/merge) for pull requests. **Test:** The first pull request run itself; no local test can hold actions/checkout. **Files:** `.github/workflows/ci.yml`, `scripts/release.js`.

```text
$ gh api '…/actions/runs?event=pull_request' --jq .total_count; plan in a tagless repository
0
release: no v* tag is behind d4c15db…
exit 1
```

### Sentences and process

**#65 · Diff view slice document contradicts its own diff**  
*still real; prose; severity low; size XS; run+read. User meets it: no.*  
All four sentences still wrong. (1) docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S05-diff-view.md:128 puts the list head at 2; `src/ui/renderer.css:492` says 1. (2) Line 55 says the notice and files menu were not run against the view; lines 131-132 of the same file give their probes. (3) Line 141: "a repository the review made"; that the lane made it is the issue's claim, not checkable here. (4) Line 169, "on four heads": in the CI logs three heads (3567df8, d9c5d79, 63755a4) failed diff-view cases; two later heads failed only an `opening-from-path` case. **Fix:** Head at 1; delete the "were not run" sentence; "the lane made"; "three heads". Prose batch. **Files:** `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S05-diff-view.md`.

```text
$ gh api repos/paulo-raoni/trunks-graph/actions/jobs/<end to end job>/logs, for the five red runs of the lane
47024763068, 47042020515, 47045527735: diff-view cases fail
47048212619, 47050824579: 1 failed, opening-from-path.spec.ts:116
```

**#66 · Paired-budgets slice document: second-series cost and an old "defect"**  
*still real; prose; severity low; size XS; run+read. User meets it: no.*  
Both still wrong. docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S09-ci-on-lane-branches.md:204 gives "about 3 min 30 s of a job" for the second series in general; it is one case, `start-load`. The table at line 219 puts `memory` at 1 h 11 min 40 s for one series and 2 h 23 min doubled. Line 148 still says "A defect of the gate, raised and not repaired" about run 46563992830, while lines 192-194 of the same document say the new rule reads that figure as unmeasured. **Fix:** Say the 3 min 30 s is `start-load` only, and that the amended rule of 2026-12-01 repaired the 852 reading. Prose batch. **Files:** `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S09-ci-on-lane-branches.md`.

```text
$ gh api repos/paulo-raoni/trunks-graph/actions/runs/46765015025/jobs --jq <name, started_at, completed_at>
budgets (memory) 22:58:34Z 00:10:14Z
budgets (start-load) 23:00:24Z 23:05:50Z
```

**#67 · Encoding sentences claim more test coverage than exists**  
*still real; prose; severity low; size XS; read. User meets it: no.*  
All three still wrong. docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S07-file-encoding.md:77 credits the byte-order mark to the end-to-end suite; only `src/adapters/git-file-encoding.spec.ts:164` holds it. `src/adapters/text-encoding.spec.ts:11` says the eight encodings' property is held in the utility process by `test/e2e/diff-view-encoding.spec.ts`; that file selects two (`:190` windows-1252, `:240` shift_jis). Its own header, line 22, makes the same unqualified claim. **Fix:** Name the adapter spec for the byte-order mark, and "two of the eight encodings" for the end-to-end file. Alternatively loop the end-to-end case over all eight (S). Comments in test files need the lint and format gates. **Files:** `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S07-file-encoding.md`, `src/adapters/text-encoding.spec.ts`, `test/e2e/diff-view-encoding.spec.ts`.

```text
$ grep -n -i 'bom\|byte-order\|selectOption(' test/e2e/diff-view-encoding.spec.ts src/adapters/git-file-encoding.spec.ts
e2e:190 selectOption('windows-1252'), e2e:240 selectOption('shift_jis'), no byte-order line in the e2e file
git-file-encoding.spec.ts:164 keeps a byte-order mark
```

**#68 · Comments and slice documents made false by later slices**  
*still real; prose; severity low; size S; run+read. User meets it: no.*  
All still wrong: `src/app/repository-protocol.ts:99` "One file's changes"; docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S04-reading-a-files-diff.md:26 "four fields" and docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S06-file-at-revision.md:53 "five fields" (six, `src/contracts/file-diff.ts:42-54`); `src/ui/renderer.ts:57` omits the encoding; docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S06-file-at-revision.md:132-134 omits the third group and places the call in the pane (it is `src/ui/file-context.ts:74`); docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S05-diff-view.md:134-136 and `test/e2e/diff-view-over.spec.ts:16`, "73 pixels", "never reaches". A throwaway case with the panel dragged to its least measured the row menu at 157 px, overlapping the view and drawn above it. **Fix:** Correct each sentence. The row-menu one is now measured false, so extend the options-menu stacking case to the row menu instead of explaining why it is not needed. **Test:** None for prose. A row-menu hit test, optional, goes red if the view rises above z-index 10. **Files:** `src/app/repository-protocol.ts`, `src/ui/renderer.ts`, `test/e2e/diff-view-over.spec.ts`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S04-reading-a-files-diff.md`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S05-diff-view.md`, `docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S06-file-at-revision.md`.

```text
$ flock <lock> xvfb-run -a npx playwright test --project=application --trace off test/e2e/diff-view-over.spec.ts -g 'PROBE row menu'
{"text":"added.txt","n":7,"page":393,"menuTop":232,"menuH":157,"viewFoot":273,"hit":".files__menu"}
{"text":"delete-me.txt","n":4,"menuTop":295,"menuH":94,"viewFoot":273,"hit":".diff"}
```

**#69 · Lines over 120 characters in the reading-a-file's-diff slice document**  
*obsolete; prose; severity none; size XS; run; challenged: amended. User meets it: no.*  
Lines 170, 227 and 228 of docs/plan/E04-commit-details-comparison-and-diff/M02-diff-and-file-viewer/S04-reading-a-files-diff.md are over 120 characters, but no contract, template, .editorconfig or gate names a width; .prettierignore:4 only says prose has a deliberate width. All tracked Markdown holds 826 long non-table lines in 65 files, so wrapping three repairs nothing. The wrong statement was in an audit, which is not committed.

```text
$ awk 'length>120 && !/^\|/' <each tracked docs/*.md>, counted per file
S04-reading-a-files-diff.md:170: 141, :227: 133, :228: 123
759 lines in 30 files (top 30)
```

**#70 · `objectTypeArgs` comment misstates where it is used**  
*still real; prose; severity low; size XS; read. User meets it: no.*  
`src/adapters/git-commands.ts:587-589` still says "Used only where every pathspec is literal". `readMove` (`src/adapters/git-file-diff.ts:192`) calls `holdsFolder`, which calls `objectTypeArgs` at line 134, before looking at `literal`, so it runs for every move. `src/adapters/git-file-diff.ts:313` is a third use, for a path in the index. **Fix:** Rewrite the sentence: also used for a move's old path under every pathspec setting, and for the index entry of a path. Prose batch. **Files:** `src/adapters/git-commands.ts`.

```text
$ grep -rn "objectTypeArgs(\|holdsFolder(" src/adapters/git-file-diff.ts
134: args: objectTypeArgs(top, ...)
192: if (await holdsFolder(executable, place.top, base, query.oldPath))
313: args: objectTypeArgs(place.top, ...)
```

**#71 · Fix lanes replaced their own unpushed commits without permission**  
*still real; process; severity none; size XS; read. User meets it: no.*  
Nothing to repair in history. `AGENTS.md:65-66` already forbids it: a rewrite is allowed "only when its task file has a section that allows it". Whether to make that a standing permission is still recorded as open, owner decision 7, `docs/PLAN.md:1133-1136`, default "no standing allowance". The count since then was not taken. **Fix:** Contract question for the owner: allow an executor to reword its own unpushed, tree-identical commits without a task section, or confirm the default and close decision 7. **Files:** `AGENTS.md`, `docs/PLAN.md`.

**#72 · Probe pushes shared one branch, twice**  
*obsolete; process; severity none; size XS; read; challenged: amended. User meets it: no.*  
The rule is explicit: AGENTS.md:72-73 has each probe pushed as `<its lane branch>--probe-<n>`. The workflow runs show five commits on one S05 `--probe-1` branch, and it recurred on 2026-12-17, when E07-M03-S01 put two commits (4f8b354, acf1b38) on one `--probe-1`. No text or code is wrong.

**#73 · A lane was merged on a rerun of a red end-to-end job**  
*still real; process; severity low; size XS; run+read. User meets it: no.*  
Confirmed: run 47329450332 failed `gates:e2e` at attempt 1, in `opening-from-path.spec.ts:116`, and passed at attempt 2 on the same commit. `AGENTS.md:617` asks for a green run at the head, and says nothing about reruns; "never a reason to re-run until green" (line 675) is about wall-clock readings. It happened again: run 49855878926 on `fix/e05-m01-fix-01` is a green second attempt. **Fix:** Contract question for the owner: may a red job be rerun without a code change, by whom, and what must be recorded? The cure is to repair the flapping end-to-end case. **Files:** `AGENTS.md`.

```text
$ gh api 'repos/paulo-raoni/trunks-graph/actions/runs/47329450332/jobs?filter=all'
end to end 1:failure Run npm run gates:e2e / 2:success
49855878926 fix/e05-m01-fix-01 attempt 2 success
```

**#74 · A slice was merged without the CI evidence its task required**  
*obsolete; process; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
The missing evidence exists and was green. Run 47241264832 has every job at success, and its mutation log reads 99.90 with 3 survivors, all on the list. The rule needs no change: `AGENTS.md:233-234` allows merging only a complete lane, "even on a measurement alone".

```text
$ gh api repos/paulo-raoni/trunks-graph/actions/jobs/144735028844/logs | grep "mutation:"
mutation: 3147 mutants — 3104 killed, 40 timeout, 3 survived
mutation: score 99.90 over 3147 valid mutants
```

**#75 · A slice changed a file outside its boundary**  
*obsolete; process; severity none; size XS; read; challenged: upheld. User meets it: no.*  
The line is now ordinary, used code: `src/ports/index.ts:13` re-exports `DirectoryDiffQuery`, and `src/adapters/git-directory-diff.ts:5` and `src/adapters/git-repository-reader.ts:13` import it. Removing it would break the ring's single import surface. The audit that misreported it is not in the repository.

```text
$ grep -rn DirectoryDiffQuery src/ports/index.ts src/adapters/git-directory-diff.ts
src/ports/index.ts:13:  DirectoryDiffQuery,
src/adapters/git-directory-diff.ts:5:import type { DirectoryDiffQuery } from '../ports/index';
```

**#76 · A task's command line should be run on the runner's git before the task is written**  
*still real; process; severity low; size XS; read. User meets it: no.*  
The product side is settled: `--no-symlinks` is passed (`src/adapters/git-commands.ts:773`) and listed in the git-floor test (`src/adapters/git-floor.spec.ts:93`). The advice was not adopted in words: `AGENTS.md:202-204` has a critic check that claims about outside tools are true, but neither it nor `TASK_TEMPLATE.md` asks to run a git command on the version CI has. **Fix:** Contract question for the owner: add to the critique step that a git command line in a task was run, naming the git version and system. One sentence; otherwise close. **Files:** `AGENTS.md`, `TASK_TEMPLATE.md`.

**#79 · A merged commit body misstates counts, a bound and a moment**  
*obsolete; prose; severity none; size XS; run+read; challenged: upheld. User meets it: no.*  
The body of `bb7ee58` still says "eight of ten completed", "4 MiB" and "cancelled while git reads", and cannot change: it is merged history. The code is right today: `test/e2e/budgets-cancel-memory.spec.ts:58` sets 5 MiB, line 53 says ten completed launches, and line 27 says each cancel comes after the read.

```text
$ git log -1 --format=%b bb7ee58; grep -n "HEADROOM_BYTES =" test/e2e/budgets-cancel-memory.spec.ts
open cancelled while git reads ... at most 4 MiB more
58:const HEADROOM_BYTES = 5 * 1_048_576;
```

**#80 · FIX-06 audit says a commit body was rewrapped, but it was not**  
*obsolete; prose; severity none; size XS; run; challenged: upheld. User meets it: no.*  
The claim is in an audit, which `.gitignore` keeps out of the repository and which is deleted at promotion, and commit `2297e61` is not in the clone. No committed sentence repeats the error; `docs/PLAN.md` only records the finding. Nothing can be corrected.

```text
$ git check-ignore AUDIT-FIX-06.md; git log -1 2297e61
AUDIT-FIX-06.md
fatal: ambiguous argument '2297e61': unknown revision or path not in the working tree
```

**#81 · FIX-11 audit gives the wrong Playwright expect timeout**  
*obsolete; prose; severity none; size XS; run; challenged: upheld. User meets it: no.*  
The configuration is as the issue says: `playwright.config.js:54` sets 10 000 ms. The wrong figure is only in an audit, which is gitignored and never committed. Nothing in the repository to change.

```text
$ grep -n "expect:" playwright.config.js
54:  expect: { timeout: 10_000 },
```

**#82 · E01-M02-S01 boundary count was not recounted**  
*obsolete; process; severity none; size XS; run; challenged: upheld. User meets it: no.*  
Recounted now: the lane's merge `44cf376` changes 30 paths against its merge base, which is the number the audit gave. The audit was right and the doubt is answered.

```text
$ git diff --name-only 44cf376^1...44cf376^2 | wc -l
30
```

**#99 · Reflog is read only when every branch is shown**  
*obsolete; process; severity none; size XS; run+read; challenged: upheld. User meets it: rarely: the reflog checkbox stays usable but has no effect while single branches are chosen, a recorded decision.*  
An observation, not a defect, and it still holds as designed: `src/adapters/git-commands.ts:240` adds `--reflog` only inside the every-branch arm, and the contract says so at `src/contracts/ipc.ts:162`. A selection stored without the walk fields gets defaults (`src/contracts/commit-walk.ts:46-54`), and its 14 unit tests pass.

```text
$ npx vitest run src/contracts/commit-walk.test.ts --coverage.enabled=false
Tests  14 passed (14)
```

**#103 · Slice document misdescribes the dialog's dark Close button**  
*still real; prose; severity low; size XS; read. User meets it: no.*  
docs/plan/E05-git-actions/M01-menus-and-dialogs/S04-archives.md:131 still says the button "took the dialog's own dark button style", and line 132 calls the light one "the browser's plain default button". When written there was no such style: `0a82d22` (2026-12-16) added `.dialog__close` to the bar buttons' rule, `src/ui/renderer.css:100-110`. So the first statement is wrong about its time and the second no longer describes the product. **Fix:** Say both looks were the platform's default button at that date, and that E05-M01-FIX-01 then gave it the bar buttons' style. Prose batch. **Files:** `docs/plan/E05-git-actions/M01-menus-and-dialogs/S04-archives.md`.

```text
$ git log --format='%h %ad %s' --date=short -S'dialog__close,' -- src/ui/renderer.css
0a82d22 2026-12-16 fix(e05-m01-fix-01): draw the dialog close button as the bar buttons are
```

**#150 · Slice document calls a comment stale that was since corrected**  
*still real; prose; severity low; size XS; run+read. User meets it: no.*  
docs/plan/E01-commit-graph/M05-graph-in-view/S01-every-lane-in-reach.md:94-95 still says `src/core/layout/lane-layout.ts` describes a clip at 320 pixels. That comment was rewritten by `b6c8299` and now speaks of 1800 pixels of lanes (`src/core/layout/lane-layout.ts:95-97`); the file no longer contains 320. **Fix:** Delete the item, or add that E01-M05-S02 corrected the comment. Prose batch. **Files:** `docs/plan/E01-commit-graph/M05-graph-in-view/S01-every-lane-in-reach.md`.

```text
$ grep -c 320 src/core/layout/lane-layout.ts; git log -1 --format='%h %s' -S320 -- src/core/layout/lane-layout.ts
0
b6c8299 feat(e01-m05-s02): open a file's diff beside the graph
```
