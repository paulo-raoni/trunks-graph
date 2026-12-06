# E04-M02 · Diff and file viewer

**Epic:** E04 · Commit details, comparison and diff
**Base tag:** v0.4.0
**State:** delivered

## Goal

Clicking a changed file in the Commit Details View shows what changed in it, one file at a time, in a plain view that
is light to open and to close. From a file, a person can also see it as it was at that revision, compare it with the
file in the working folder, read it in another text encoding, and open the repository's own diff tool. The milestone is
promoted as **v0.5.0**.

Before that, the first wave takes every finding E07-M01's reviews carried to the next milestone (`docs/PLAN.md`,
*Carried past E07-M01 from its reviews*, `AGENTS.md` §7).

Approved by the owner on 2026-11-26, with the repair of an open that a path names (C-19, below) included.

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | carried: opening, refusals and stopping git | 1 | A repository opened from the command line or from Explorer shows the opening notice and can be cancelled; refusals no longer call themselves git failures; the stop of a cancelled run is measured at its edges. |
| S02 | carried: the builds and the installer | 1 | The builds name Trunks Graph as their company and the owner in their copyright; the installer's leftovers, its comment and the packaging gate's blind spot repaired. |
| S03 | carried: suites, gates and sentences | 1 | E07-M01's carried findings in the end-to-end suites, the budgets and mutation gates and the committed sentences repaired or measured. |
| S04 | reading a file's diff | 2 | The application reads from git the changes of one file at a commit, a stash or the uncommitted changes, parsed into a shape the window can draw. |
| S05 | the diff view | 4 | Clicking a changed file shows its diff: added and removed lines coloured, line numbers on both sides, one file at a time, closed with Escape. |
| S06 | the file at a revision and against the working file | 5 | From a file's menu, a person sees the file as it was at that revision, or its diff with the file in the working folder. |
| S08 | test windows off the person's screen | 2 | **Dropped, with the owner's approval on 2026-11-26.** A window the end-to-end suites start opens on a display the person is not typing on, without taking the keyboard's focus, and every suite that reads frames or pixels stays as it reads now. |
| S07 | the file's encoding | 6 | A file's text can be read in another encoding, remembered for the repository. |
| S09 | continuous integration on lane branches | 3 | The workflow runs every gate on a pushed lane or review branch, the wall-clock budgets as a paired comparison with the lane's Base on one runner, so a lane runs at most the quick tier locally (owner's ruling, 2026-11-30). |
| S10 | the branches dropdown in continuous integration | 3 | The Branches dropdown case that fails on every hosted runner, its box held at the bar's 80-pixel floor, is diagnosed there and passes on the runner and on the development machine. |
| S11 | the external diff tool | 7 | A commit's changes open in the user's configured `diff.tool` or `diff.guitool`. |
| S12 | the version 0.5.0 | 8 | The application, its builds and its installer report version 0.5.0, the tag this milestone is promoted under. |

**S12 was added on 2026-12-04, after review round 13 passed the whole sequence:** the orchestrator found, while
preparing the promotion, that `package.json` still read `0.4.0`, which only E07-M01-S04 had set, so the tag `v0.5.0`
would carry builds that call themselves 0.4.0. The owner chose on 2026-12-04 to repair it before promoting.

**S07 was split on 2026-12-04, before its task was dispatched:** its draft held two outcomes that share no code path, the
encoding and the external diff tool, more than one session's work. The diff tool became S11, in a wave after S07.

**S08 was added on 2026-11-26 from the owner's report:** the windows the suites start open on the display the owner
types on and take the focus. A minimised window is not the answer: Chromium stops painting it, and the frame and pixel
cases would read it. S08 runs beside S04 and shares no file with it.
**S08 was dropped the same day, before any task was written.** The owner chose to keep the windows where they open:
moving them off the screen they are drawn on is a risk to the frame and pixel cases, and the owner prefers the
inconvenience to that risk.

Scope and boundary of each slice live **only** in its task file (`AGENTS.md` §3). Waves 2 to 7 share
`src/app/handlers.ts`, the contracts index and the file pane, so they run one after another.

**The orchestrator's choices, for the owner to overrule:**

- E07-M01's dropped slice, branch labels as the reference shows them (C-26), moves to E01-M02, *Graph fidelity*,
  which draws the branch labels anyway. It still needs the reference extension observed first.
- These carried items stay open and are not given to a lane, because no lane can close them:
  - C-07 and C-13 need a free or reference machine to read the absolute limits.
  - C-10, the paired verdict's blind spot under load, is a question about the method, for the owner.
  - C-18, keeping Electron past ADR-0001's trigger, is the owner's decision.
  - C-24 joins owner decision 7 in `docs/PLAN.md` §7.
  - C-17 and C-15 are the owner's look at the Explorer menu and the taskbar button.
- C-35 and C-36 are closed without a lane: they name deviations of E07-M01-FIX-05 that review round 06 covered by
  running every gate, and no file is left to repair.
- The diff view is the application's own. The reference extension shows a diff in the editor that hosts it, so it
  has no view to observe; the behaviour a person meets is the owner's request of 2026-11-17 (`docs/PLAN.md` §5).
- The diff is shown against the commit's first parent, as the changed-files list already is.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11:
`npm run gates:static`, `npm run gates:quick` and `npm run gates`. The wall-clock budgets are a gate of their own,
`npm run gates:budgets`, read as paired series against each lane's Base (`AGENTS.md` §11). Each task names its lane's
tier. The reviewer runs `npm run gates`, `npm run gates:budgets` and `npm run gates:packaging` at every round
(`AGENTS.md` §7, §11).

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.4.0 |
| reviewed commit | `3524c4662d24169bc8d8a5b67daf985037d1b0c6` (review round 14, `PASS`) |
| review rounds | 14 |
| tasks | S01–S07, S09–S12 merged; S08 dropped with the owner's approval (2026-11-26); FIX-01 to FIX-11 merged |
| tag created | v0.5.0 |
