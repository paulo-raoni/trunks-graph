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
| C-21 | the first-page waits of `refresh-control.spec.ts`'s cases at lines 297 and 324 have no limit of their own | timings and probes below |
| C-01 | the comment of `LOW_MEMORY_MIB` in `scripts/gates/mutation-remeasure.js` names E07-M01-S03 | the tests repeat no slice name |
| C-34 | `docs/SETUP.md`: what `install.js` repairs after `npm ci`, measured, and that the cause is not known | that document |
| C-11 | `budgets-memory.spec.ts` holds the idle growth on private bytes, and its entry in `perf/baselines.json` says so: on working sets it could not go red on this machine | two paired series against six planted regressions, below |
| C-09 | closed by the task's author, not this lane's: no record names the case left out, and E07-M01's review round 06 read every budgets case as a paired series against `v0.3.0` | |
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

## C-21, the refresh cases at lines 297 and 324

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
The case at line 297 waited for its first page the same way (`loadMoreThenRefresh`, line 243), and now waits with no
limit of its own too. **Probe**, with the first open of each launch made 12 s late in the built `dist/repository.cjs`:
with the old wait it went red at that line; with the new one it went red once at line 251, a different wait of 10 s
(the two replies of the race settling), then passed twice (29.9 s, 1.1 min); unplanted it passed (30.2 s). That
later wait was not changed: the task names the first-page waits.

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

**The idle growth verdict could not be made to go red on working sets, and why.** It was held on them, the memory
Windows keeps resident, and with 0.78 and 1.09 GB free in the two samples taken by hand during the series, Windows
trimmed them: the summed working set read 10.9 to 356.1 MiB at Base before the idle window and 9.5 to 269.4 after, so
Base's ratio spread over 0.479 to 0.998. The planted arm's private bytes grew by 48 to 70 MiB over the five minutes, and
its ratio still fell inside that spread. The private bytes of the same readings, which Windows does not trim, read 144.7
to 149.3 MiB before and 144.9 to 149.6 after at Base (ratios 0.991 to 1.002), and 195.8 to 217.3 before and 251.9 to
276.4 after in the planted arm (ratios 1.22 to 1.34): held on private bytes, the verdict would have read the planted
growth red in every reading.

**The repair** (`5ef22f8`): the idle growth verdict is now held on private bytes, their sum after the five minutes over
their sum before, and its entry in `perf/baselines.json` says so (its key keeps the name `idleResidentRatio`; baseline
0.996, the median of the head's five readings below; the ceiling 1.02, the strict limit, unchanged; no other entry
moved). Base's private ratios, from the sums the case prints to 0.1 MiB, were 0.991 to 1.003 in fifteen readings over
three series, where its working-set ratios spread over 0.238 to 5.355 and went over 1.02 once. The commit body has
every reading.

**Read again with the repair**, a second paired series of the same design, Base against a copy of the head carrying the
same six plants: load 60 to 87 % on average per reading, 95 to 100 % at the highest sample.

| verdict | Base | planted | paired |
| --- | --- | --- | --- |
| private memory, 50 000 commits (bytes) | 150 835 200, 159 391 744, 152 240 128, 154 001 408, 153 763 840 | 217 137 152, 221 384 704, 196 804 608, 203 440 128, 211 382 272 | red (57 618 432 worse, spread 8 556 544) |
| idle growth, private ratio | 0.998, 0.991, 1.003, 0.992, 0.997 (from the printed sums) | 1.296, 1.292, 1.314, 1.336, 1.33 | red (0.317 worse, spread 0.012) |
| processor time while idle (%) | 0.458, 0.411, 0.099, 0.349, 0.125 | 5.672, 5.813, 5.698, 5.844, 5.818 | red |
| page callbacks while idle | 0 in each | 452, 451, 453, 452, 459 | red |
| canvas redraws while idle | 0 in each | 60, 60, 60, 60, 61 | red |
| main-process callbacks while idle | 0 in each | 296, 296, 298, 295, 296 | red |
| memory after closing (bytes) | 0, 0, 0, 0, 6 275 072 | 226 615 296, 319 762 432, 68 624 384, 39 788 544, 43 270 144 | red |

In this series the Base arm ran Base's case file, which still read working sets (0.803, 0.702, 0.851, 0.242, 0.238),
so Base's private ratios are derived from the sums it prints. Both arms ran the same built product: the lane changes no
shipped file, and the Base worktree's and the head copy's `main.cjs`, `renderer.js`, `repository.cjs`, `preload.cjs`,
`renderer.css`, `index.html` and `icon.png` compared byte for byte equal.

**The four steps, per verdict.** Planted: each of the seven verdicts red in both planted series. Removed: the head
without the plants, in this lane's own series below, read each of them green against Base, the idle growth verdict at
0.996, 1.001, 0.994, 0.993 and 0.997. The six plants were read together in one arm, not one series each, and a plant
can move more than its own verdict (the 50 ms timer adds main-process callbacks as well as processor time): what is
shown is that every verdict goes red on a regression it should catch, not that each is the only one to.

## This lane's paired budgets series

The lane changes `support/budgets.ts`, `support/fixtures.ts` and `support/profile.ts`, which every budgets case and
benchmark loads, and the memory case itself, so every case of `gates:budgets` was read as paired series against Base
(`AGENTS.md` §11), five readings of each arm, Base first, alternated, the number fixed before each series began. Both
arms ran the same product (the built files compared equal, C-11 above); what the series compare is the harness. The load
of everything outside the series' own process tree was sampled every two seconds as in C-11.

**Series A**, the whole of `gates:budgets` without its build (`gates:budgets:benchmarks` then `gates:budgets:e2e`), each
tree running its own case files, while this lane's own `npm run gates` ran beside it for most of the series: load 60 to
87 % on average per reading, 94 to 100 % at the highest sample, readings of 14 to 34 minutes.

| verdict | Base | head | paired |
| --- | --- | --- | --- |
| build ten thousand commits (ms) | 195.37, 118.711, 237.586, 617.666, 538.303 | 153.733, 137.271, 304.276, 554.623, 245.227 | green (7.6 worse, spread 499.0) |
| parse one commit (µs) | 23.859, 21.486, 20.761, 27.829, 24.803 | 23.16, 14.76, 28.021, 24.093, 28.957 | green (0.234, spread 7.068) |
| lay out one commit (µs) | 1.506, 1.463, 1.279, 2.144, 1.78 | 1.243, 0.69, 2.061, 1.757, 2.229 | green (0.251, spread 0.865) |
| private memory, 50 000 commits (bytes) | 155 594 752, 155 099 136, 156 590 080, 154 144 768, 160 096 256 | 156 409 856, 152 657 920, 155 119 616, 159 092 736, 154 218 496 | green (better) |
| idle growth | working sets at Base: 0.842, 0.874, 0.376, 0.644, 5.355; private, from its sums: 1.003, 0.997, 0.998, 0.998, 0.999 | private: 0.996, 1.001, 0.994, 0.993, 0.997 | green against the private ratios (0.002 better, spread 0.006) |
| processor time while idle (%) | 0.495, 0.135, 0.193, 0.37, 0.38 | 0.292, 0.182, 0.208, 0.271, 0.068 | green |
| page callbacks, canvas redraws, main-process callbacks while idle | 0 in every reading | 0 in every reading | green |
| memory after closing (bytes) | 88 535 040, 0, 7 487 488, 0, 6 672 384 | 0, 0, 16 719 872, 0, 0 | green |

The other cases did not read in every reading of series A: the three start cases printed their figures in two of Base's
readings and three of the head's, running out of their 5-minute limit in the rest, the main-process case printed its
figure in four of Base's and three of the head's, and the scrolled case discarded every reading against its own
reference bound (95th percentiles of 7.7 to 14.4 ms against 4), so it printed no verdict. They were read again in series
B.

**Series B**, `budgets-start.spec.ts`, `budgets-frames.spec.ts` and the `@budgets` case of `open-repository.spec.ts`,
with no gate run of this lane beside it, in copies of Base and of the head whose scrolled case's reference bound was
raised from 4 to 1 000 ms, the same in both, so that every reading is held, as the paired rule asks (it discards no
reading for that bound); the copies were not committed. Load 66 to 80 % on average per reading, 92 to 100 % at the
highest sample. The reference percentiles read 9.3, 9.5, 9.3, 9.6 and 10.1 ms at Base and 9.7, 9.1, 9.2, 11.3 and
9.6 ms at the head.

| verdict | Base | head | paired |
| --- | --- | --- | --- |
| cold start, empty repository (ms) | 3432, 2699, 3031, 3546, 3364 | 3332, 2817, 3458, 4346, 3694 | green (94 worse, spread 847) |
| cold start, first page of 300 (ms) | 4400, 2908, 3114, 4842, 4223 | 4232, 3364, 2945, 3800, 4309 | green (better) |
| ten thousand commits read and painted (ms) | 1455.4, 972.4, 1048.6, 1827.4, 1057.4 | 1074.9, 875.8, 1099.5, 1275.4, 1256.6 | green (42.1 worse, spread 855) |
| scrolled, mean work a frame (ms) | 4.91, 4.981, 5.038, 4.892, 4.999 | 4.897, 5.009, 5.011, 4.863, 4.92 | green (better) |
| scrolled, worst frame, four set aside (ms) | 6.956, 6.862, 7.199, 7.089, 7.223 | 6.759, 7.331, 7.173, 7.35, 6.955 | green (0.084 worse, spread 0.361) |
| scrolled, longest frame (ms) | 19.9, 17.8, 16.3, 20.7, 21.4 | 20.2, 20.5, 20.4, 25.7, 21.5 | green (0.6 worse, spread 5.1) |
| main-process round trip while a load runs, worst (ms) | 6, 7, 9, 14, 5 | 8, 10, 5, 15, 25 | green (3 worse, spread 9) |

Every reading of both series failed some absolute limit, in both arms, as on this machine for months (C-07 and C-13,
held open); no reading was free by `AGENTS.md` §11's measure.
