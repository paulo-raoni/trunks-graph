# E04-M02-S09 · Continuous integration on lane branches

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S09 continuous
integration on lane branches

The workflow `.github/workflows/ci.yml` now runs every job on a pushed lane, probe or review branch, and its wall-clock
budgets are a paired comparison with the lane's Base on one runner. No file of `src/` changed. Nothing here is
behaviour of Git Graph.

Figures below were taken by this slice's executor on 2026-11-30 and 2026-12-01, on the development machine (Windows 11)
and on GitHub's `windows-latest` runners, unless they name someone else. Run ids are those of
`paulo-raoni/trunks-graph`, read with `gh`.

## What runs on each kind of ref

| ref | runs | Base of the budgets comparison |
| --- | --- | --- |
| `dev`, `main` | every job | the previous promotion tag |
| `<type>/e<ee>-m<mm>-(s<ss>\|fix-<nn>)[-<slug>]`, `<type>` one of `feat fix refactor perf test docs build ci chore` | every job | the first commit of the lane's first-parent history whose scope is not the lane's |
| `<lane branch>--probe-<n>` | every job (the same globs match it) | as the lane branch |
| `review/**` | every job | the previous promotion tag |
| a pull request, `workflow_dispatch` | every job | the previous promotion tag on a pull request; by the ref's own kind on a dispatch |

`gate` needs every other job, `base` and the matrix of `budgets` among them, and fails on `failure`, `cancelled` or
`skipped`, as before. There is one workflow file.

**The concurrency group** is `ci-<workflow>-<ref>` with `cancel-in-progress: true`, unchanged. Each branch is its own
group, so a new push to a lane cancels that lane's running run, which `gate` reads as failed. A lane's evidence is the
run of its head, and a probe branch's run must have concluded before the next push to it.

**The `unit` job moved to `windows-latest`**, the verified platform (ADR-0001). On `ubuntu-latest`
`test/fixtures/profile.test.ts:86` fails on every run, relying on a Windows-only lock (its header), and `mutation`,
which needs `unit`, was skipped: run 45823589494 on `dev`, 2026-11-26, read by the task's critic. The job on Windows took
3 min 26 s and `mutation` then ran (below). `mutation` stays one job on `ubuntu-latest`;
sharding it by file would apply the gate's five clauses and Stryker's `break` of 85 to each share instead of to the whole
run, which changes what the gate decides (`scripts/gates/mutation.js` header; Stryker 10.0.0 takes `--mutate`).

## How the Base is chosen, and why not `origin/dev`

`scripts/gates/budgets-paired-base.js`, run by the `base` job as `npm run gates:budgets:paired -- --print-base --ref
$GITHUB_REF`. For a lane branch the lane scope is read from the name with the task's expression, and the Base is the
first commit of `git log --first-parent HEAD` whose Conventional Commits scope is not the lane scope, printed with its
subject and the lane commits walked. A name with no lane scope, and a walk that finds no lane commit before it stops, fail
the job. For `dev`, `main`, `review/**` and a pull request the Base is the tag of `defaultRange` from `commits.js`, which
is not edited.

`origin/dev` is not used: `dev` is pushed only when the owner asks, so it lags the commit a lane was cut from. Measured by
the task's author on 2026-11-30 in the primary checkout, without a fetch: `git rev-list --count origin/dev..dev` printed
70 (not repeated here).

Measured by this executor in the lane's worktree, with one lane commit on it: `--print-base --ref
refs/heads/ci/e04-m02-s09-ci-on-lane-branches` printed `1b731ad580fb3e244cdaf5756893a9215acf95c9`, the task's Base, with
one lane commit walked; `--ref refs/heads/dev` printed `9695510f2a33091047e8a82bcec89ea2531bd3ff`, the commit tagged
`v0.4.0`; `--ref refs/heads/wip/x` exited 1 with the no-lane-scope sentence. `test/gates/budgets-paired.test.ts` holds
the walk on a scratch repository: a lane cut from a `--no-ff` merge, a lane rebased onto a later commit, a branch with
no lane commit, a history of nothing but the lane, and a history with and without a promotion tag.

## The paired comparison

One job per case id of `scripts/gates/budgets-paired-cases.js`, each on one `windows-latest` runner holding the head in
`head/` and the Base in `base/`, so that both trees of a verdict meet the same machine. `--copy-cases` copies
`test/e2e`, `test/fixtures`, `perf`, `playwright.config.js` and `vitest.perf.config.js` of the head into `base/` before it
is built, printing each path with the number of its files and how many differ from the Base's. The series is five readings
of each tree, Base first and alternating, the number fixed in the script; no reading is discarded. A verdict is red when the
head's median is worse than the Base's median by more than the Base's spread plus 5 % of the Base's median (`AGENTS.md`
§11, amended 2026-12-01); the table prints the margin beside the spread. A case whose first series reads any verdict red is
read in a second series of five readings of each tree, Base first, in the same job, and a verdict is red only when it is red
in both; nothing further is read, and the table prints both series' verdicts. A case green in its first series runs no second
one. A figure missing from any Base reading is printed as unmeasured on the runner, with the assertion that ended the case,
and holds nothing; a figure every Base reading printed and some head reading did not is red. Every reading runs under
`CI=true`, whose wide limits are each reading's absolute verdict.

### The cases

The task named the cases by the budgets file. Playwright's own listing of the `budgets` project (read by
`test/gates/budgets-paired.test.ts`, which holds that the ids select every one of them and no other) holds **seven**
cases, not six: `open-repository.spec.ts` carries one, `@budgets`-tagged, beside the five suites the task named. It is the
`open-answering` job. The timed benchmarks of `perf/` are one job, `benchmarks`, three short files.

| job (`timeout-minutes`) | case | figures read, and the line they come from |
| --- | --- | --- |
| `start-empty` (30) | cold start to a painted window | `holdToBaseline` line, `... fastest of ten` |
| `start-open` (30) | cold start to a painted first page | `holdToBaseline` line |
| `start-load` (30) | ten thousand commits, one load | `holdToBaseline` line |
| `frames-scroll` (45) | main-thread work per frame while scrolling | three `holdToBaseline` lines; each reading's reference percentile from the `kept reading` or `DISCARDED reading` line is recorded beside it |
| `cancel-memory` (150) | ten cancelled opens against ten completed | the utility process and every process, in MiB, of each, from the case's own line at `budgets-cancel-memory.spec.ts:221` |
| `memory` (180) | fifty thousand commits | seven `holdToBaseline` lines |
| `open-answering` (30) | the main process keeps answering | round trips answered and the worst round trip, from the case's own line; the load's milliseconds are printed and not read, since the case asserts neither |
| `benchmarks` (30) | layout, parse, store | `compareInRegime` lines of `layout.timed` and `parse.timed`, the `report` line of `store.timed` (no regime prefix) |

**The one exception to "worse is larger"**: the round trips a load answered, which the case asserts to be more than ten.
For it fewer is worse, by the same spread and margin (`SMALLER_IS_WORSE`).

**Which figures print before the case's first assertion** was read from the case files, not measured on a runner: in every
case `holdToBaseline`, `held`, `compareInRegime` followed by a write, `report` and the case's own lines print and do not
throw, and each case's asserting `expect` on the verdicts comes after them (`budgets-frames.spec.ts`, `budgets-memory.spec.ts`
and the benchmarks assert at the end); the earlier assertions are `budgets-memory.spec.ts`'s `loaded.commits` and
`loaded.length`, and the cold-start cases' `checkedAgainstChromium`, which stops those two cases before any figure prints
(the task's runs 43760852330, 43974475841 and 45823589494, read by the critic, not repeated here). So the two cold-start
cases are expected to read `unmeasured on the runner`, and are listed as a carried finding with the assertion that ended
them. That a runner prints the others is an inference until the first run shows it.

### What the script was measured to do

On the development machine, with the head and the Base the same directory, `--case benchmarks` ran its ten readings in
4 min 3 s (19 to 30 s a reading) and exited 1: the layout figure read red with the Base's readings 0.584, 0.598, 0.82,
0.847, 0.596 (spread 0.263) against the head's 0.624, 0.902, 0.929, 1.31, 0.606 (median 0.902 against 0.598), the other two
green, while other projects' agents held the machine. That is the task's rule reading identical trees red once in three
figures on a busy machine, a measurement of the rule's false-red rate on this machine from one series, not a claim about
a runner. Whether runners are calmer is what the first runs show.

## Measured durations, and the proofs that each gate can fail

**Durations**, from run 46548599279 (head `76ad4b1`, 2026-12-01), each job's `startedAt` to `completedAt` as `gh run view
--json jobs` printed them. The jobs of one run started within seconds of each other, so no job queued behind the Free
plan's 20 concurrent jobs in that run; a lane starts 16 jobs, an inference from the count is that two lanes of a wave
compete for the 20, and that was not measured.

| job | duration | job | duration |
| --- | --- | --- | --- |
| `base` | 15 s | `budgets (start-empty)` | 2 min 46 s |
| `build` | 1 min 14 s | `budgets (start-open)` | 2 min 17 s |
| `static` | 1 min 32 s | `budgets (start-load)` | 5 min 28 s |
| `unit` (now `windows-latest`) | 3 min 26 s | `budgets (frames-scroll)` | 13 min 22 s |
| `size` | 1 min 3 s | `budgets (cancel-memory)` | 42 min 5 s |
| `performance` | 1 min 18 s | `budgets (memory)` | 1 h 12 min 25 s |
| `end to end` | 8 min 18 s | `budgets (open-answering)` | 1 min 56 s |
| `mutation` | 1 h 51 min 12 s | `budgets (benchmarks)` | 4 min 38 s |

Run 46544008777 (head `ce9f9ba`) cancelled `cancel-memory` at its first limit, 30 minutes, which is why that job now has
120 (`timeout-minutes` of every other case, 30, held: the slowest, `frames-scroll`, read 13 min 22 s). `memory` kept 120
and read 1 h 12 min, `mutation` is not limited by this slice. GitHub's documented limit on a job is 6 hours (docs.github.com,
*Actions limits*, read by this executor on 2026-11-30), so every job fits under it. The whole run takes the length of
`mutation` and of `memory`, about two hours.

**The unit job.** On `windows-latest`, run 46544008777's `unit` failed at one case of `test/gates/commits.test.ts` ("is
read in a repository of its own"), which asserts that a scratch repository in the temporary folder is outside the
workspace through a relative path. Inferred, not measured on a runner: the default temporary folder (the runner's own
log shows paths under `C:\Users\RUNNER~1\AppData\Local\Temp` for Playwright) is on another drive than the workspace
(`D:\a\...`), where a relative path comes back absolute. The step now sets `TEMP` and `TMP` to `runner.temp`, and
the next run's `unit` job passed (run 46548599279). `mutation` then ran, which it had not on Linux.

**What the first runs showed of the cases** (runs 46544008777 and 46548599279):

- `start-empty` and `start-open`, the two cold-start cases, still end at `checkedAgainstChromium` on most readings and
  print `unmeasured on the runner`, as the task expected. Reading 3 of the head in run 46563992830's `start-open`
  passed that assertion and printed 852, while the Base's five did not: the rule "missing from some readings only is
  red" read the job red on a noise the case cannot control. **A defect of the gate, raised and not repaired** (the
  ratchet, §11): the same case on the same product reads green in other runs.
- `cancel-memory` read RED in run 46548599279 on identical products: the utility process of ten cancelled opens, Base
  median 23.5 MiB against the head's 27.8 (spread 3.5), and every process 128 against 132 (spread 3.1), the head's last
  reading also exited 1. S09 changes no shipped file, so this is a false red of the rule on a runner, raised in the audit.
- `benchmarks` read RED on the layout figure in run 46567930164 (probe 3), Base median 0.569 µs, head 0.587, Base
  spread 0.009, with the layout code unchanged by that probe, and GREEN in runs 46544008777 and 46548599279.
- `end to end`: `branches-dropdown.spec.ts:320` failed in both runs, read 80 against a limit under 80 in the task's own
  evidence on `dev` run 45823589494.
- `static`: `gates:commits` reads from `v0.4.0` and reports 37 and 46 findings, all in commits already on `dev`
  before this lane (a 74-character subject of Base itself, a body line, and the rest) and in this lane's own
  `76ad4b1` (subject of 75 characters, see the audit).

**The proofs** (§7), one probe commit each, pushed only as `ci/e04-m02-s09-ci-on-lane-branches--probe-<n>`, the branch
deleted once read, the lane head never moved. The jobs not named were not read for the probe, because the run was cancelled
after the jobs named concluded.

| probe | planted | prediction written before the push | run | result |
| --- | --- | --- | --- | --- |
| 1, `e767852` | 200 ms wait at the start of the function `connectOpenings` returns, `src/ui/opening.ts` | `budgets (start-load)` RED | 46563992830 | **missed**: start-load GREEN (Base median 239.1, head 236.8). That case times a Refresh after the open, not the open. |
| 2, `ec5c6b4` | 200 ms wait after the Refresh reply, in the Refresh click handler of `src/ui/renderer.ts` | `budgets (start-load)` RED, the other budgets jobs as without the probe | 46566005403 | `start-load` RED: Base median 245.1, head 443.6, Base spread 9.4. `open-answering`, `frames-scroll`, `benchmarks`, `start-open`, `unit` green. |
| 3, `94bac87` | 5 ms busy wait in the frame callback of `src/ui/graph-table.ts` | the three verdicts of `budgets (frames-scroll)` RED | 46567930164 | all three RED: mean work a frame 3.724 to 8.562, worst frame 5.038 to 10.58, longest 4.8 to 9.7. `benchmarks` also read red on the layout figure (see above). |
| 4, `b0df08d` | `expect(currentPathOf(changes, 'a.txt')).toBe('b.txt');` removed from `src/core/parse/current-path.test.ts` | `mutation` RED on a survivor of `current-path.ts` | 46569934389 | **missed**: `mutation` green, `current-path.ts` at 100 % (the other assertions kill every mutant). |
| 5, `b5d8fe6` | the assertion of `keeps fractional values exact` removed from `src/core/store/growth.test.ts` | `mutation` RED on `src/core/store/growth.ts:59:3` CallExpression, `target.set(source.subarray(0, used));` | 46583663151 | `mutation` RED (score 99.87 over 2981 mutants, 1 finding): the predicted survivor, `src/core/store/growth.ts:59:3`, not on the list. Every budgets job green, `cancel-memory` and `benchmarks` among them (red on the unchanged product in the runs above). |

Probe 5's line was found by one local run of `node scripts/gates/mutation.js --mutate src/core/store/growth.ts` with the
assertion removed (3 min 4 s, 16 mutants, one survivor not on the list, exit 1), taken to choose the line, not as the
lane's evidence. Probes 1 and 4 are recorded because they did not fail the gate they were aimed at.

What was proved here locally and watched failing (`AGENTS.md` §7): in `pairedVerdict`, `worse > spread` made `>=` turned
three of the paired-verdict cases red, restored, green; in `laneBase`, the scope comparison made `=== undefined` turned five
Base cases red, restored, green.

## The margin and the second series (session 3, 2026-12-02)

`AGENTS.md` §11 was amended on 2026-12-01 (`9e2fd1c`) after run 46599487467 read `start-load` red on an unchanged product,
Base median 292.5 against the head's 295, Base spread 2.3 (the owner's ruling quotes it). The script now does what the
amendment says, in `budgets-paired-figures.js` and `budgets-paired.js`:

- A verdict is red when the head's median is worse than the Base's median by more than the Base's spread plus 5 % of the
  Base's median (`marginOf`, the median divided by 20, so that a figure exactly at the limit is exactly green). The table
  prints the margin beside the spread.
- A case whose first series reads any verdict red runs a second series of five readings of each tree, Base first, in the
  same job, and a verdict is red only when red in both. A case green in its first series runs none. Nothing further is read.
- A figure missing from any Base reading is `unmeasured on the runner` (green, carried, with the assertion that ended the
  case): this covers the two cold-start cases and the one head reading of `start-open` that passed the check that ended all of
  Base's (run 46563992830). A figure every Base reading printed and some head reading did not is red.

The unit tests are in `test/gates/budgets-paired-verdict.test.ts` (new): the margin's limit exactly green and just above red,
the missing-figure cases, red then green is green, red in both is red, and no second series when the first has no red. They are
a second file because `max-lines` (300, blanks and comments skipped) refuses `budgets-paired.test.ts` at 329 lines with them;
the file is outside the task's **May touch** list and raised in the audit. Probes of the new lines, each watched failing on
2026-12-01 and restored: dropping the margin (3 cases red); ignoring the second series (1 red); ignoring the first
(1 red); `some` made `every` on the Base's missing readings (1 red); the head-missing rule removed (1 red); `anyRed` made
always false (2 red).

**The second series costs about 3 min 30 s of a job, not a doubling of it**: run 46765022361's `budgets (start-load)`, the
probe below, took 8 min 57 s with a second series and the head's own run 46765015025 took 5 min 26 s without one (each job's
`startedAt` to `completedAt`; the setup of both trees is the same and is paid once). The `timeout-minutes` are re-derived
from run 46765015025's durations on the assumption, labelled an inference, that a second series doubles the reading time of
a case, which over-counts it:

| job | first series, run 46765015025 | doubled | `timeout-minutes` |
| --- | --- | --- | --- |
| `start-empty` | 3 min 29 s | 7 min | 30 |
| `start-open` | 3 min 15 s | 6 min 30 s | 30 |
| `start-load` | 5 min 26 s | 10 min 52 s | 30 |
| `open-answering` | 2 min 5 s | 4 min 10 s | 30 |
| `benchmarks` | 3 min 56 s | 7 min 52 s | 30 |
| `frames-scroll` | 12 min 48 s | 25 min 36 s | 45 |
| `cancel-memory` | 41 min 6 s | 1 h 22 min | 150 |
| `memory` | 1 h 11 min 40 s | 2 h 23 min | 180 |

`mutation` took 1 h 44 min 4 s in the same run, `end to end` 11 min 4 s (the other jobs: `base` 9 s, `build` 52 s, `static`
1 min 13 s, `unit` 2 min 15 s, `size` 1 min 4 s, `performance` 1 min 48 s). GitHub's documented job limit is 6 hours, so
every job fits. The hashes in the session 2 sections above are those the commits had before the rebase onto `9e2fd1c`.

**The probe of session 3** (`AGENTS.md` §7: a real regression still reads red through the margin and the confirmation). Probe
2 again: the 200 ms wait after the Refresh reply in `src/ui/renderer.ts`, commit `5ade97e` on top of the lane head `ccd2c32`,
pushed only as `ci/e04-m02-s09-ci-on-lane-branches--probe-2`, run 46765022361. Written prediction: `budgets (start-load)` RED
in both series and the other budgets jobs green. Result: `budgets (start-load)` RED in both series, the first with Base
median 307.1 against 506.6 (spread 2.7, margin 15.355) and the second with 306.4 against 507.6 (spread 5.1, margin 15.32);
the other seven budgets jobs, `unit`, `static`, `build`, `size` and `performance` green. `end to end` also read a second
failure, `branches-dropdown.spec.ts:343` (Refresh and Load More keep the selection), beside the `:320` that fails on `dev`: a
second case the probe's wait broke, not read further. The verdict table was read against the raw output of the first series'
ten readings for the case's one figure (Base 307.4, 307.1, 306.1, 305, 307.7; head 504.3, 513, 505.3, 514.6, 506.6): they
agree. The lane head's own run, 46765015025 (head `ccd2c32`), read the same case green with no second series, and every
budgets job green.
