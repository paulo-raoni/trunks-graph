# E04-M02-S01 · Carried: opening, refusals and stopping git

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S01 carried: opening,
refusals and stopping git

Seven findings that E07-M01's reviews carried to this milestone, in the code that opens a repository, answers a
refusal and ends git. None of this is behaviour of Git Graph: the opening notice, its cancel and the failure kinds are
this application's own.

## An open a path names shows its notice (C-19)

A folder named on the command line, which is how the Explorer entry and a shell start the application, now opens the
way Open Repository opens one: the notice names the folder, its ring turns, Cancel and Escape end the open, and a
failure shows the same failure page. It shows **from the window's first frame**. The task asked for that first; its
revision of 2026-11-26 asks only that no frame before the notice show anything but the empty window. The first frame
was already built and is kept: no frame without the notice is stricter than that, and the cost it has, about 250 ms
before the first frame reaches the screen, is measured below (*The opening notice's memory*, *Budgets*).

- **How the page knows the folder before it draws.** The main process puts the folder in the page's address as it
  loads it (`createMainWindow`, `src/app/window.ts`, the parameter `STARTUP_PATH_PARAMETER` of
  `src/contracts/ipc.ts`), and the page reads it as its script starts (`startupPath`, `src/ui/opening.ts`). `begin`
  of `src/ui/renderer.ts` then starts the open in the same task, before it awaits anything, and `connectOpenings`
  shows the notice before its first `await`. No frame can be drawn inside a task, so the first frame that draws the
  bar draws the notice too.
- **Why not the reply of `repository:startup`.** It is a round trip that the first frame does not wait for. Measured
  by the end-to-end case's own probe (below): with the open begun after the stored details options' reply, as the
  startup open was before this slice, the first frame read showing the bar showed no notice.
- **The stored details options** are asked at once beside the open, and the open awaits them before it draws its
  page, so the first area a person opens is still where it was left. Before this slice they were awaited before the
  open was asked.
- **A cancel** leaves the window as it is when started with no folder: the empty screen, *No repository open* in the
  bar, Open Repository at rest, Refresh disabled, and a Load More over the bridge answered with a failure.
- `repository:startup` and its handler are unchanged and still answer the folder; the page no longer asks it. Removing
  them would change `src/contracts/bridge.ts`, which this slice may not touch.
- There is no single-instance lock and no handler for a second folder while running (read from `src/app/main.ts`), and
  none was built.

**Looked at**, 2026-11-26: the built application started from source with the 50 000-commit fixture on its command
line, driven by a Playwright script that captured the window. The first capture showed the bar with *Opening…*
disabled and *No repository open*, and over the empty area the card: the ring, *Opening repository*, the folder's name
`huge-184a3192` in bold, its whole path in the monospace face, and Cancel. The live region read *Opening
huge-184a3192,* followed by the path. Cancel was pressed: the second capture showed the empty screen (*Trunks Graph*,
*No repository is open.*), *No repository open* in the bar and Open Repository enabled. Both captures were viewed and
are not committed.

## Refusals are not git's failures (C-03)

Every `FailureKind.GitFailed` in `src/` was read, and each is classed by what produced it.

| where | produced by | kind now |
| --- | --- | --- |
| `refused()`, `src/app/handlers.ts` | the file action's own checks: no such action, no absolute path, leads out of the working tree, not in the working tree | `BadRequest` |
| `finishCommitDetails`, `src/core/parse/commit-details.ts` | git answered without failing, and the header is not the commit asked for | `BadRequest` |
| `readGitFilePlace`, `src/adapters/git-file-place.ts`, `NOT_A_TARGET` | the request names no target; no git process starts | `BadRequest` |
| `readTopLevel`, the same file, *Git printed no top level* | git exited with success and printed nothing | `GitFailed`, kept: git's own answer is unusable |
| `failedWith`, `src/adapters/git-process.ts` | git's non-zero exit; git could not be started; its output could not be read | `GitFailed`, kept |
| `stopped()`, `src/app/repository-client.ts` | the process that reads repositories could not start, ended or was stopped: not git's failure | `GitFailed`, kept and raised |
| the catch in `handle`, `src/app/repository-host.ts` | a throw inside that process, never git's exit: `runGit` answers every outcome as a value | `GitFailed`, kept and raised |
| `run`, `src/ui/renderer.ts` | a rejected call over the bridge: not git's failure | `GitFailed`, kept and raised |

**Why `BadRequest` for the refusals**: its meaning is a request the application does not answer, refused by the
application itself. Its comment said *before anything ran*, which `finishCommitDetails` and the working-tree checks
are not, so the comment now says *before git ran, or after git answered without failing*. Its headline, *That request
is not one this window answers.*, does not name git. The details panel and the files pane show only the message, so
neither headline reaches a person there; the headline is shown on the failure page.

**The last three are raised, not repaired.** None of them is git's failure, and no kind of `FailureKind` says
"the application itself failed"; a kind for that is open for the owner (`docs/PLAN.md` §3, *Raised during E01-M01*), and
the task leaves it there. This slice's first version added one, `application-failed`, and the task's revision of
2026-11-26 took it out of scope, so it was removed again before the slice was finished: the contract's `FailureKind` is
Base's, and only `BadRequest`'s comment changed.

## Ending git's tree (C-31)

- **`taskkill` is the system's.** `taskkillPath` (`src/adapters/git-process.ts`) is `System32\taskkill.exe` under the
  Windows directory the environment names (`SystemRoot`, else `windir`), never a name looked up on `PATH`. With
  neither set, the child alone is killed.
- **The fallback** — the child alone killed when `taskkill` cannot be run or exits with a failure — has two cases in
  `src/adapters/git-process-ending.spec.ts`, each with `spawn` wrapped so that the case puts a missing program, or a
  program that exits 1, in `taskkill`'s place, and a child that sleeps 120 s must have settled within 15 s.
- **A process id is not reused for a kill.** It was not guarded: the end listener was removed on `close`, which comes
  after `exit` whenever a program git started still holds its output, so an end in between ran `taskkill` on an id the
  system was free to give another process. Now nothing is killed once the child has an exit code or signal. The case
  starts a child that exits after 100 ms while a detached second process holds its output for 3 s, ends the run on the
  child's `exit`, and requires that no `taskkill` was started and that the run settled only when the output was
  released. Between `taskkill` being started and running, the child can still exit; that window is not closed.

## A hook holding git's pipe (C-30)

**The window answers at once; nothing was changed.** Measured on 2026-11-26 with the built application at this slice's
head (a copy of the head commit's files, built), driven by a Playwright script. Each round started the application on
a three-commit repository and timed a Refresh, a Load More and an open of a third repository with nothing held; then
opened, through Open Repository, a five-commit repository whose `core.fsmonitor` hook runs `sleep 30`, pressed
Escape 1.5 s after a `git.exe` naming that folder first appeared (inside `git status`, held by the hook), and timed
what the person meets. Every `git.exe` count is a process-table query that itself took 1 to 2 s under this load.

**With the load sampled** (`AGENTS.md` §11: the processor share of everything outside the script's own process tree,
every 2 to 3 s), three rounds:

| round | load of everything else | notice gone after Escape | while held: Refresh, Load More, an open of a third repository | the same three, nothing held | `git.exe` naming the folder first seen gone | the cancelled open answered |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 89 % average, 98 % highest, 28 samples | 121 ms | 3385, 3558, 5127 ms | 4400, 3716, 3290 ms | 3348 ms | 27 399 ms |
| 2 | 92 % average, 100 % highest, 40 samples | 35 ms | 2500, 2659, 2460 ms | 2797, 3453, 5735 ms | 4194 ms | 28 435 ms |
| 3 | 89 % average, 100 % highest, 22 samples | 117 ms | 2534, 2031, 2723 ms | 2591, 3650, 2717 ms | 3671 ms | 28 614 ms |

The machine was never free by §11's measure, so these are readings under that load, not the free machine's. An earlier
run of the same script, three rounds, with the load not sampled, read 203 to 582 ms for the notice, 2232 to 4536 ms
for the held requests against 1805 to 4275 ms unheld, `git.exe` gone 6069 to 8215 ms after Escape, and the cancelled
open's answer 24 184 to 25 252 ms after Escape.

- The cancelled open's run answered the main process 24 to 29 s after Escape, when the hook's `sleep.exe` exited: one
  was running when `git.exe` was gone, and none was left when the answer came. That is the stop E07-M01's review read
  at about 35 s; here the hook had already slept some seconds before Escape.
- Every request made during that hold was answered, in the range of the same request made with nothing held. The
  utility process answers each request as it arrives (`src/app/repository-host.ts`, *What can be in flight at once*),
  so a run waiting on a held pipe holds nothing else.

## Ten cancelled opens (C-20)

Measured on 2026-11-26 with `test/e2e/budgets-cancel-memory.spec.ts`, run in a copy of the head commit's files,
built, and once by the paired budgets series at the head (its last reading). Each launch started with the 50 000-commit repository on its command line and waited for its first page. Then
it opened the same repository again ten times through Open Repository. For a cancelled open, the open's handler in the
main process held its reply once the utility process had answered it, so the read had finished and put its state in
place; Escape was pressed, the window showed the first repository again, and the reply was released and dropped. For
a completed open, nothing was held. Then the utility process's private bytes were read once the sum over every process
had stopped falling (the rule of `test/e2e/budgets-memory.spec.ts`: a 40 s window, falls under 1 MB, 2 s pauses, a
180 s cap). Memory is not a wall-clock reading; the load was not sampled.

| ten opens | the utility process, each launch | every process |
| --- | --- | --- |
| cancelled after their read | 23.7, 24.8, 23.5, 22.6, 23.8, 26.0, 22.3, 25.4 MiB | 151.9 to 164.1 MiB |
| completed | 23.5, 23.8, 26.1, 24.7, 23.1, 24.3, 26.7, 23.3, 23.2, 23.2 MiB | 152.0 to 167.9 MiB |

Ten cancelled opens left the utility process holding what ten completed ones did, within the spread of either.

**The case held**: ten cancelled opens leave it at most 5 MiB over ten completed ones, the highest cancelled reading
being 2.9 MiB over the lowest completed. Planted in `cancelOpen` of `src/app/repository-host.ts`, one mebibyte kept for
each cancel read 36.2 MiB against 23.3 and turned the case red; removed, it read 22.3 against 23.2 and passed. A
plant that kept, for each cancel, the state the cancel dropped read 24.4 against 24.3 and stayed green: ten first pages
of this repository are below what the reading can tell from one launch to the next. So the case holds what a cancel
keeps in mebibytes, not in pages; a leak of one state per cancel is not caught by any reading of this kind.

This slice's first version measured another sequence (opens from the empty window, each cancelled 200 or 300 ms after
it started, while git still read): six launches of ten cancelled opens left the utility process 21.1 to 23.9 MiB, ten
of ten completed ones 22.7 to 27.3. The task's revision named the sequence above, and the case was rewritten to it.

## The empty-repository cold start (C-33)

**Not resolvable at this machine's noise; neither suspect shows a cost near 0.1 s, and the cause was not found.** Each
suspect was measured on its own on 2026-11-26, with the load of everything outside the measuring script's process tree
sampled every 2 to 3 s (`AGENTS.md` §11). The machine was never free: the average load through each reading was 64 to 97 %.

- **The per-run `AsyncLocalStorage` scope** of `src/adapters/git-process.ts`, on and off over the same runs. A script
  timed 2 000 opens of five awaited runs, each run settling after twenty turns of the event loop, with the scope and
  its abort listener and without, alternating within each of seven rounds. Under Node v24.18.0, milliseconds an open
  without and with the scope: 0.6422 and 1.2035, 1.0022 and 1.0379, 0.9394 and 0.7606, 0.6719 and 0.6526, 0.5827 and
  0.7692, 0.6443 and 0.5497, 0.5052 and 0.6241 (load 64 to 86 %); medians 0.6443 and 0.7606, 0.116 ms apart. Under
  Electron's own Node (`ELECTRON_RUN_AS_NODE`, v24.20.0): 0.6121 and 1.0733, 0.9754 and 0.6365, 0.5321 and 0.4542,
  0.7402 and 0.6395, 0.5687 and 0.5962, 0.5563 and 0.6367, 0.5321 and 0.6613 (load 73 to 97 %); medians 0.5687 and
  0.6367, 0.068 ms apart. An open runs five git commands, so the scope's cost is three orders of magnitude under 0.1 s,
  and inside the rounds' own spread.
- **The renderer's growth since `v0.3.0`.** The development build's `renderer.js` is 94 335 bytes in the `v0.3.0` tree
  and 99 655 at Base. Each tree's built application was started on an empty repository six times, twice, alternating,
  and the page's own timings read: how long the deferred script ran (`domContentLoadedEventStart - domInteractive`)
  and when the first paint came, from the navigation's start. `v0.3.0`: script 111.2, 19.8, 36.5, 31.5, 27.2, 17.3 ms
  and 65.3, 26.5, 28.1, 19.3, 24.2, 23.5 ms; first paint 988, 648, 1104, 528, 848, 808 ms and 1720, 1468, 780, 2260,
  984, 636 ms. Base (an export of the Base commit, built): script 41.8, 19.3, 21.5, 29.9, 23.9, 60.9 ms and 33.4,
  39.3, 34.9, 22.9, 35.6, 28.9 ms; first paint 1512, 648, 552, 448, 996, 812 ms and 804, 524, 1028, 644, 988, 608 ms.
  Load 77 to 96 % on average through each launch. The script's medians, 31.5 and 26.5 ms against 29.9 and 34.9, differ
  by less than either tag's own spread, so 5 320 more bytes of renderer cost nothing this measurement can see.
- **The whole cold start** was timed too, ten launches a tree, from the main process's creation to the painted empty
  repository, with the load not sampled: 5.2 to 14.3 s a launch at `v0.3.0`, at Base and at Base without the scope. A
  difference of 0.1 to 0.2 s cannot be read in that spread.
- Earlier runs of the same two scripts, with the load not sampled, read the same: the scope 0.033 and 0.113 ms an open,
  and the script medians 44.2 and 30.9 ms at `v0.3.0` against 24.7 and 30.0 at Base (those used an export of the
  `v0.3.0` tag, built, before the orchestrator's tree existed).

## The opening notice's memory

The notice drawn at a command-line open, which C-19 now requires, leaves the graphics process holding about 3 MiB
more. Measured on 2026-11-26 by a script that started the built application with the 50 000-commit repository on its
command line and read every process's private bytes 30 s after the first page, Base and head alternating, five each:

| process | Base | head |
| --- | --- | --- |
| graphics | 37.8 to 38.8 MiB | 40.9 to 41.5 MiB |
| main | 34.5 to 40.8 | 35.0 to 37.4 |
| utility | 24.1 to 28.9 | 23.6 to 26.5 |
| every process | 143.9 to 150.8 | 145.2 to 149.0 |

In a copy of the head, the graphics process held 38.1 to 38.8 MiB with the notice never shown, 38.3 to 38.9 with the
veil drawn and the card hidden, 41.1 to 41.3 with the card's three lines of text hidden, 40.5 to 41.9 with the ring not
turning, 39.4 to 40.2 with the ring hidden, 39.9 to 40.8 without the card's shadow, 41.6 to 41.7 with the folder's name
in the label's size, 41.4 to 41.7 with Cancel hidden, and 41.3 to 51.6 with the card on a layer of its own; three
readings each. So no single part of the card holds it: what is painted on the card costs, the ring and the shadow most,
and text and animation are not the cause. Why the graphics process keeps it once the card is gone was not found, as
E07-M01-S06 did not find it. The sum over every process did not move beyond the spread of the other processes in
these readings; what the paired memory budget reads is under *Budgets*, below.

**The first frame reaches the screen later.** The same parts cost time as well as memory. The page's own entry for
the first contentful paint, which is the first frame that draws the bar and, at the head, the card, says when that
frame was painted and when it was presented. Read on 2026-11-26 from starts on an empty repository named on the command
line, six launches a tree, twice, Base and head alternating, with the machine in use by other runs (the load was not
sampled): the frame was presented a median of 160 and 194 ms after its paint at Base, and 428 and 423 ms at the head.
In the copy of the head, six launches each: 169 ms with the notice never shown, 148 with the card hidden, 418 with the
ring not turning, 345 with the ring hidden, 324 without the card's shadow, 429 with the card's text hidden, 396 with
the folder's name in the label's size, 417 with Cancel hidden. So the card drawn in the first frame delays that frame
by about 250 ms, and no single part of it is the cause, as with the memory. `budgets-start.spec.ts` times the frame
from the page's side and does not see it; it prints the presentation of each launch, which is where these were first
noticed.

## Budgets

`npm run gates:budgets` was read as a paired series (`AGENTS.md` §11) on 2026-11-26 from 16:25 to 20:43, Base and head
alternating, Base first, five readings each, by a script that ran the whole gate in each tree and sampled the load of
everything outside its own process tree every 2 to 3 s. The head was this lane's branch before the task's revision
removed the failure kind of item 2: its product code was that of `331124c` (`de6764d` before the commits were replaced
with tree-identical ones whose only change is one subject) in every head reading, and the case of
item 5 was rewritten before the fifth. What that undo changes is the kind of three failures no budget case meets. The
machine was never free: the load averaged 68 to 89 % through each reading, and this lane's own gate and measurement runs were among it during
most of the series.

| verdict | Base, five readings | head, five readings | paired |
| --- | --- | --- | --- |
| private memory, every process, 50 000 commits | 155.8, 161.3, 155.0, 152.7, 156.9 MB | 156.3, 159.8, 157.7, 159.1, 157.6 MB | green: the head's median 1.9 MB over Base's, inside Base's spread of 8.6 |
| resident memory after five idle minutes over before | 1.04, 0.748, 0.199, 0.269, 0.836 | 0.838, 0.712, 0.246, 0.811, 0.875 | green |
| processor time while idle | 0.719, 0.948, 0.25, 0.13, 0.271 % | 0.281, 0.151, 0.302, 0.411, 0.068 % | green |
| page callbacks, canvas redraws, main-process callbacks while idle | 0 in every reading | 0 in every reading | green |
| resident memory after closing | 0, 14.7, 4.3, 15.1, 0 MB | 0, 169.7, 27.8, 0, 0 MB | green: the head's median 0 |
| parse, microseconds a commit | 22.6, 24.8, 27.7, 17.8, 25.4 | 27.0, 27.3, 23.2, 24.6, 22.8 | green |
| layout, microseconds a commit | 2.07, 1.67, 1.80, 1.73, 1.47 | 1.63, 1.65, 2.46, 1.52, 1.87 | green |
| cold start, empty repository, fastest launch read | 3789, 5422, 5913, 5279, 3473 ms | 3789, 5824, 5060, 2909, 1908 ms | green |
| cold start, 10 000 commits on the command line, fastest launch read | 5612, 6298, 7989, 15099, 3307 ms | 3800, 6427, 5906, 2771, 3172 ms | green |
| ten thousand commits, one load, to rows painted | 2278, 2614, 3700, 6126, 1465 ms | 683, 2995, 2306, 1745, 1098 ms | green |
| scrolling, 1200 px a frame: median of the run's means, worsts and fifth-slowest | 15.1, 14.2, 14.3, 13.9, 13.8 ms; 90.1, 33.0, 49.9, 29.2, 31.9; 39.3, 22.5, 23.0, 19.6, 25.1 | 14.1, 13.5, 12.3, 13.6, 14.7 ms; 42.5, 36.7, 24.3, 30.6, 26.1; 21.4, 20.2, 18.2, 21.5, 21.6 | green |

- The cold-start cases ran out of their 5-minute limit in some readings and printed no verdict; the fastest launch each
  of those read is compared, so a reading of fewer than ten launches stands beside readings of ten (4 to 10 launches).
- The scrolled case discarded every one of its readings against its own reference bound (95th percentiles 7.6 to
  11.2 ms, against 4) and printed no verdict; its printed timings are compared, as the paired rule keeps every reading.
- The main process keeps answering through the large load: passed in all five head readings and four of five Base
  readings.
- **Every absolute limit was red in some reading of both trees** under this load, as `AGENTS.md` §11 expects of a
  machine that is not free; they stay a carried finding for the reviewer.
- **The first frame's presentation**, which no verdict holds but `budgets-start.spec.ts` prints for each launch: the
  median a reading, of the delay from the first contentful paint to its presentation, was 139.5 to 174 ms at Base and
  391.5 to 453.5 ms at the head in the empty-repository case, and 134.5 to 249 ms against 394.5 to 440 ms with 10 000
  commits. That is the cost under *The opening notice's memory* above, read again by the gate's own cases.
- The memory verdict was green, so the transient probe of item 1, the same series with the notice not shown, was not
  needed and was not run.

## The `main.cjs` budget (C-08)

E07-M01-S04's comment in `scripts/gates/size-budget.json` said the main.cjs budget was the measured size plus one
kibibyte rounded up, but 13 312 is 12 570 rounded up without that kibibyte (12 570 + 1 024 = 13 594 rounds up to
14 336). The comment now says so, names who measured 12 570 (S04 at its head, and E07-M01-S06 at its base), and
records this slice's readings: `npm run gates:size` on 2026-11-26 measured main.cjs at 13 203 bytes at Base `d38c3c7`
and 13 263 at this slice's head. The budget stays 13 312.

`repository.cjs` moved outward, 40 960 to 41 135, by the 175 bytes this slice adds, argued in the file's
`comment-e04-m02-s01` and the commit body: 40 924 bytes at Base and 41 099 at the head, of which `git-process.ts` is
2 207 to 2 380, each module's bytes in the production build's metafile. (Before the task's revision took out the
failure kind of item 2, the head measured 41 117 and the budget had been moved to 41 153; both are superseded.)

## Tests

- `test/e2e/opening-from-path.spec.ts`: the notice from the first frame to the first page, read frame by frame by an
  init script; a cancel to the empty window with git ended; the failure page; a folder whose name holds `&`, `#`,
  `%` and `+` named and opened whole. `test/e2e/opening-notice.spec.ts` loses its case for the old behaviour.
- `src/adapters/git-process-ending.spec.ts`: the system `taskkill`, both fallbacks, and no kill after exit.
- `src/ui/status-text.test.ts`: git's own failure has a headline that names git, and a refusal's does not.
- The failure kinds asserted in `src/core/parse/commit-details.test.ts`, `src/adapters/git-details.spec.ts`,
  `src/adapters/git-file-place.spec.ts`, `test/e2e/commit-details.spec.ts`, `test/e2e/file-actions.spec.ts` and
  `test/e2e/file-actions-guards.spec.ts`.
- `test/e2e/budgets-cancel-memory.spec.ts` (`@budgets`): ten opens cancelled after their read against ten completed (*Ten
  cancelled opens*).
- `scripts/gates/mutation-survivors.json`: the name of the startup parameter, `STARTUP_PATH_PARAMETER`, survives as the
  empty string and is listed as not behavioural: its writer and its reader take it from the one constant, and the eight
  opening cases passed with it planted.
