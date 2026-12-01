# E04-M02-S09 · Continuous integration on lane branches

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S09 continuous
integration on lane branches

The workflow `.github/workflows/ci.yml` now runs every job on a pushed lane, probe or review branch, and its wall-clock
budgets are a paired comparison with the lane's Base on one runner. No file of `src/` changed. Nothing here is
behaviour of Git Graph.

Figures below were taken by this slice's executor on 2026-11-30 on the development machine (Windows 11), unless they
name someone else. **The runs of continuous integration are not in this document yet**: the executor's push of the
lane branch was refused by the permission system of its session, so no job duration, no run id and none of the three
probes' red runs of the task's item 6 exist. The sections that need them say so in place.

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
which needs `unit`, was skipped: run 45823589494 on `dev`, 2026-11-26, read by the task's critic. The duration of the
job on Windows and whether `mutation` then runs: not measured, see above. `mutation` stays one job on `ubuntu-latest`;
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
head's median is worse than the Base's median by more than the Base's spread; a figure missing from some readings, or from
the head's only, is red; a figure missing from every reading of both trees is printed as unmeasured on the runner and holds
nothing. Every reading runs under `CI=true`, whose wide limits are each reading's absolute verdict.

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
| `frames-scroll` (30) | main-thread work per frame while scrolling | three `holdToBaseline` lines; each reading's reference percentile from the `kept reading` or `DISCARDED reading` line is recorded beside it |
| `cancel-memory` (120) | ten cancelled opens against ten completed | the utility process and every process, in MiB, of each, from the case's own line at `budgets-cancel-memory.spec.ts:221` |
| `memory` (120) | fifty thousand commits | seven `holdToBaseline` lines |
| `open-answering` (30) | the main process keeps answering | round trips answered and the worst round trip, from the case's own line; the load's milliseconds are printed and not read, since the case asserts neither |
| `benchmarks` (30) | layout, parse, store | `compareInRegime` lines of `layout.timed` and `parse.timed`, the `report` line of `store.timed` (no regime prefix) |

**The one exception to "worse is larger"**: the round trips a load answered, which the case asserts to be more than ten.
For it fewer is worse, by the same spread (`SMALLER_IS_WORSE`).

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

Not yet taken, see the opening of this document: the duration of each job and of each matrix job, the queue behind the
Free plan's 20 concurrent jobs (a lane starts 16 jobs: build, base, static, unit, mutation, e2e, perf, size, and the eight
matrix jobs, 8 + 8; two lanes of a wave compete for them, an inference from the count), and the red and green runs of the
three probes. GitHub's documented limit on a job is 6 hours and the Free plan's is 20 concurrent jobs (docs.github.com,
*Actions limits*, read by this executor on 2026-11-30). The `memory` job's ten readings each sit five idle minutes; 120
minutes is the task's starting figure and is not measured.

What was proved here, locally and watched failing (`AGENTS.md` §7): in `pairedVerdict`, `worse > spread` made `>=` turned
three of the paired-verdict cases red, restored, green; in `laneBase`, the scope comparison made `=== undefined` turned five
Base cases red, restored, green.
