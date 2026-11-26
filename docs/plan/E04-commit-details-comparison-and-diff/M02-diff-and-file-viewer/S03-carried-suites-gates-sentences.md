# E04-M02-S03 · Carried: suites, gates and sentences

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S03 carried: suites,
gates and sentences

This slice takes the findings E07-M01's review rounds carried in the end-to-end suites, the budgets and mutation gates
and the committed sentences of E07-M01's slice documents (`docs/PLAN.md`, *Carried past E07-M01 from its reviews*). No
file of `src/` changed, and none of it is behaviour of Git Graph.

Every figure below was taken by this slice's executor on 2026-11-26 on the development machine (Windows 11, 8 logical
processors), unless it names someone else. Other projects' agents held the machine throughout: every processor-load
sample this lane took by hand read 100 per cent, and the series below give the load of everything outside their own
process tree for every reading. None of it was free by `AGENTS.md` §11's measure.

## What changed, by finding

| finding | what changed | how it is held |
| --- | --- | --- |
| C-04 | a case in `details-docked-guarantees.spec.ts`: one drag that crosses the docked room from above | below |
| C-23 | `support/profile.ts` removes a launch's user-data directory when the worker exits, `support/fixtures.ts` and `support/budgets.ts` register theirs | `profile-cleanup.spec.ts`, counts below |
| C-21 | the first-page wait of `refresh-control.spec.ts`'s case at line 324 has no limit of its own | timings and probe below |
| C-01 | the comment of `LOW_MEMORY_MIB` in `scripts/gates/mutation-remeasure.js` names E07-M01-S03 | the tests repeat no slice name |
| C-34 | `docs/SETUP.md`: what `install.js` repairs after `npm ci`, measured, and that the cause is not known | that document |
| C-11 | nothing changed: five of the memory case's six unproven verdicts went red in a paired series against planted regressions; the sixth cannot on this machine, and its repair is raised | below |
| C-09 | not read yet | *What is not done yet*, below |
| C-02, C-16, C-32, C-37, C-05, C-06 | sentences of E07-M01's S02, S03, S04, S05 and S06 documents | each says what was measured and by whom |

## C-04, a drag that crosses the docked room from above

The case grows the details area inline to its room, which leaves the kept height above the docked room, docks it, and
then makes one drag: the pointer up 40 and 20 pixels, back, down by 40 a move until 80 pixels under the room's edge, and
up 40 again. After every move the kept height (`--details-height` on the view) and the panel's shown height may only
have gone the pointer's way, and at the release the kept height is the press's less the pointer's distance, within a
pixel. In the run below the kept height was 645 at the press and the room 597.

**Green on the unchanged product**, so the rule holds for this drag and no product defect was found: 1.2 min and
28.1 s in two runs. **Probe:** `heightAt` in the built `dist/renderer.js` (not `src/`) was made to hand back the
press's height whenever a docked drag is under the room; the case went red at the first move under the room
(`from {"offset":40,"kept":597,...} to {"offset":80,"kept":645,...}`), and green again with the probe removed.

## C-23, a failed case's profile

**What leaves a folder, measured.** Three cases were planted in a spec of this lane's (not committed): one that waits
for ever inside `withOwnProfile`, one after `launchBudgeted`, each with a 20 s limit, and one that throws inside
`withOwnProfile`. With the support files as at Base, the `git-graphical-standalone-profile-` and `-budgets-` folders in
`%TEMP%` counted 9 before the run and 11 after: the two cases that ran out each left their folder, with 16 entries, the
application's whole profile. The case that threw left nothing, and neither did an assertion failing inside
`withBudgeted` (the C-04 probe above: none of the folders of that prefix was new after it). A case that runs out never
reaches the `finally` that removes its folder, because Playwright fails it and stops its worker with the body still
waiting. That a case running out while its application is still starting leaves the folder empty, as C-23 saw, is an
inference from the order: the folder is made before the launch.

**What changed.** `madeProfile` and `launchedOn` (`support/profile.ts`) remember each folder a launch makes and the
process launched on it, until `removeProfile` removes it; `withOwnProfile`, `launchBudgeted` and `trackedDirectory`
register theirs. An `exit` handler of the worker's process stops every remembered process still running, with its tree,
and removes every folder still remembered, trying again while a handle is held, as `removeProfile` does but without
returning to the event loop. Every existing caller is unchanged. With it, the same three planted cases counted 11
folders before the run and 11 after.

**Held by** `test/e2e/profile-cleanup.spec.ts`, which runs three planted failures (`support/planted-failure.ts`, a
name `playwright.config.js` does not match) in a Playwright run of their own, with `TEMP` pointed at a fresh folder of
its own: the run must fail all three, every user-data folder they print must be gone, and that folder must hold no
profile or budgets folder. Green in 28.3 s, 41.3 s and 1.2 min. **Probe:** the `exit` handler's registration commented
out: red, the first planted case's folder still there; restored: green.

## C-21, the refresh case at line 324

No wait in the case waits on time alone: each waits for a state, under a limit. Which limit ran out in E07-M01's round
03 is not recoverable, so each wait was timed: the case was run three times beside a busy thread on every processor
(sampled load 100 %), with a mark printed after each wait from a copy of the case that was not committed. The window
took 2.6 to 2.7 s, then the first page's path 6.4, 8.5 and 6.1 s against `expect`'s default limit of 10 s; Refresh's
enabled state 16 to 63 ms more; the Refresh reply 3.2 to 5.3 s, the Load More reply 3.2 to 3.5 s and the Open reply 3.2
to 4.1 s, each against 60 s. All three passed. The first-page wait came within 1.5 s of its limit and no other within 54
s of its own, so it is taken as the wait that ran out, an inference.

It now waits for the first page with no limit of its own, the case's 240 s being the bound; no verdict's limit moved.
**Probe:** the utility process's `openRepository` in the built `dist/repository.cjs` made to wait 12 s: with the old
wait the case went red at line 328, with the new one it passed (48.0 s), and with the delay removed it passed (21.6 s).
The case at line 297 waits for its first page the same way (`loadMoreThenRefresh`, line 243) and was not changed; the
task named the case at line 324.

## C-01 and C-34

`LOW_MEMORY_MIB`'s comment now names E07-M01-S03, whose document records the reading (2 230 MiB free, 666 MiB at
21.3 s, 2026-11-17). No test text of `test/gates/mutation-remeasure.test.ts` names a slice there, so it did not
change.

C-34's measurements, the repair and why the cause is not known are in `docs/SETUP.md`, *Traps met while building*.

## C-11, the memory case's paired verdicts

**Method.** One paired series (`AGENTS.md` §11) of `budgets-memory.spec.ts`, five readings of each arm alternated,
Base first, the number fixed before it started. Base is the Base worktree. The planted arm is a copy of this lane's
head whose built `dist/` (not `src/`) carries six regressions at once: in the main process, a timer every second that
works 50 ms, and `app.quit` held 60 s; in the page, a timer every second doing nothing, a timer every 5 s that scrolls
the list by one pixel, and a timer every 10 s that fills and keeps 2 MiB. The load of everything outside the series'
own process tree was sampled every two seconds from `Win32_Process`, each process told by its id and its creation time:
78 to 86 % on average per reading, 97 to 100 % at the highest sample. Each reading ran
`playwright test --project=budgets test/e2e/budgets-memory.spec.ts` in its tree.

| verdict | Base | planted | planted median less Base median | Base spread | paired |
| --- | --- | --- | --- | --- | --- |
| private memory, 50 000 commits (bytes) | 151 740 416, 156 536 832, 156 057 600, 154 439 680, 151 699 456 | 214 249 472, 218 464 256, 227 889 152, 205 340 672, 224 915 456 | 64 024 576 | 4 837 376 | red |
| resident memory after five idle minutes over before | 0.717, 0.869, 0.998, 0.479, 0.757 | 2.755, 0.938, 1.29, 0.784, 0.883 | 0.181 | 0.519 | **green** |
| processor time while idle (% of a core) | 0.427, 0.938, 0.505, 0.359, 0.172 | 8.292, 6.297, 5.573, 5.526, 5.62 | 5.193 | 0.766 | red |
| page callbacks while idle | 0, 0, 0, 0, 0 | 451, 465, 455, 457, 458 | 457 | 0 | red |
| canvas redraws while idle | 0, 0, 0, 0, 0 | 61, 62, 61, 61, 61 | 61 | 0 | red |
| main-process callbacks while idle | 0, 0, 0, 0, 0 | 295, 305, 297, 295, 301 | 297 | 0 | red |
| resident memory after closing (bytes) | 729 088, 843 776, 0, 30 777 344, 0 | 13 479 936, 19 189 760, 78 835 712, 166 531 072, 182 673 408 | 78 106 624 | 30 777 344 | red |

Five of the six unproven verdicts went red. The planted arm's absolute verdicts were red in all five readings; Base's
were red in four of five: three on the memory left after closing (a process of the application still running 30 s
after the window closed) and two on the processor time while idle (0.938 and 0.505 % against 0.5).

**The idle growth verdict cannot be made to go red on this machine, and why.** It is held on working sets, the memory
Windows keeps resident, and with 0.78 and 1.09 GB free in the two samples taken by hand during the series, Windows
trimmed them: the summed working set read 10.9 to 356.1 MiB at Base before the idle window and 9.5 to 269.4 after, so
Base's ratio spread over 0.479 to 0.998. The planted arm's private bytes grew by 48 to 70 MiB over the five minutes, and
its ratio still fell inside that spread. The private bytes of the same readings, which Windows does not trim, read 144.7
to 149.3 MiB before and 144.9 to 149.6 after at Base (ratios 0.991 to 1.002), and 195.8 to 217.3 before and 251.9 to
276.4 after in the planted arm (ratios 1.22 to 1.34): held on private bytes, the verdict would have read the planted
growth red in every reading.

The repair is to hold the idle growth on private bytes. That changes what the budget `idleResidentRatio` measures, and
its entry in `perf/baselines.json` says it is resident memory; that file is outside this lane's boundary, and a verdict
printed under a unit that misstates it would be a committed sentence that measurement contradicts. **It is raised, not
built** (the audit says how).

## What is not done yet

- **C-09.** E07-M01-S04's slice document names none of the paired series it ran, so the case left out cannot be read
  from it, and S04's audit, which listed them, was deleted at the promotion of v0.4.0. The series between `v0.3.0` and
  `v0.4.0` is therefore to be read for every case of `--project=budgets`, with `v0.4.0`'s case files run against both
  builds; it was not run in this session.
- **This lane's own paired series** against Base, for every budgets case: this lane changed `support/budgets.ts`,
  `support/fixtures.ts` and `support/profile.ts`, which every budgets case and benchmark loads. It waits for the idle
  growth repair above, which would change the memory case again.
