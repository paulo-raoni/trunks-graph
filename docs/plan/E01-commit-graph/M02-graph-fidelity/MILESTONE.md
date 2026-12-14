# E01-M02 · Graph fidelity

**Epic:** E01 · The commit graph
**Base tag:** v0.5.0
**State:** delivered

## Goal

The graph shows what a person reading it needs to know at a glance, as the reference extension does: which branch is
checked out and where HEAD is, a local branch and its remote as one label, and every drawing, label, column and
ordering option that `docs/PLAN.md` §2 assigns to E01-M02, each with its alternative values and a control in the
window to choose them. The milestone is promoted as **v0.6.0**.

Approved by the owner on 2026-12-06.

It answers the owner's notes of 2026-11-17 (`docs/PLAN.md` §5): the checked-out branch cannot be seen, and a local
branch cannot be told from one with a remote.

## Before the first task

The labels, HEAD, the hover text, the muted rows, the angular graph style, the uncommitted row's two drawings, the date
formats and the column header's menu are **observed in the running reference extension first** (`AGENTS.md` §1, §7
*Open the actual thing*), by an observer context following a brief, as E03-M01 and E04-M01 did. Each slice's task is
written from those observations, in this project's own words.

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | the graph options | 1 | A control in the bar opens the graph's options; each is remembered, per person or per repository as the reference allowed. Its first options are the date column's type and format. |
| S02 | the checked-out branch and HEAD | 2 | The checked-out branch's name is shown in bold, and a small hollow circle beside its label marks HEAD, as in the reference; the ring drawn around HEAD's vertex goes. |
| S03 | combined branch labels | 3 | A local branch and its remote on one commit, with one name, show as one label of two sections, and a pointer over a label behaves as the reference's does (E07-M01's C-26). |
| S04 | which references are shown | 4 | Remote branches, tags, remote HEADs and stashes can each be hidden, and commits reachable only from tags can be included. |
| S05 | ordering and following | 5 | Commits are ordered by date, author date or topology, per repository from the graph options; only first parents can be followed; reflog commits and `.mailmap` can be used. |
| S06 | the uncommitted row and muted commits | 8 | The uncommitted row has both of the reference's drawings to choose from; merge commits and commits that are not ancestors of HEAD can be muted. |
| S07 | the graph's look | 6 | The graph's colours and its style (rounded or angular) can be chosen, and the reference labels' alignment. |
| S08 | the vertex tooltip | 7 | Hovering a commit's vertex says whether it is in HEAD and which branches, tags and stashes contain it; the pointer over a vertex is not a hand, as the owner observed in the reference on 2026-12-07. |
| S09 | the columns | 9 | Columns are resized by dragging their dividers; Date, Author and Commit are shown or hidden from the header's menu, with defaults, and the menu also chooses the commit order S05 added; narrow windows get sensible widths. |
| S10 | the chaos repository | 1 | A generated repository named `chaos` holds the histories that break graph drawings: dozens of branches alive for weeks and crossing, merges in both directions and criss-cross, octopus merges, squash merges, rebased and cherry-picked work whose originals stay reachable, branches merged and deleted, several roots, dates out of order, tags, stashes and remotes. It opens in the application and in the reference extension alike, and the graph's layout is checked against its invariants over it and over many seeded variations of it. |

**S10 was added on 2026-12-06 at the owner's request:** the graph had never been read on a chaotic history, where most of
its defects are likely to be. It runs in the first wave, beside S01, and shares no file with it; every later slice is
checked on `chaos` too.

**S02's outcome was changed on 2026-12-07 by the owner:** it read "HEAD's commit is drawn hollow, with a tooltip saying
so", written before the reference was observed. The reference, observed on 2026-12-06, keeps the vertex filled, marks
HEAD with a hollow circle beside the checked-out label and shows the name in bold, and has no tooltip of its own for
HEAD; the owner chose the reference's behaviour and the removal of the ring this project drew around HEAD's vertex.
S03 shares label files with S02, so it runs in its own wave after it, and the later waves move one down.

**S05's control moved on 2026-12-08, by the orchestrator:** the column header's menu was not yet observed in the
reference (the observations of 2026-12-06 record it as owed), and S09 is the slice that builds that menu. S05 puts the
commit order in the graph options, per repository, and S09 adds it to the header's menu once the menu is observed.

**The owner ruled on 2026-12-08 that S05's first-parent view draws as the reference's does:** with only first parents
followed, a merge still draws its line to a later parent when that parent is listed in the view, as the reference did
on 2026-12-06 for a merged branch that kept its ref. Because the graph is read in pages and its rows are never redrawn,
the commits the view will list are read in full before the first page, when the option is on; the owner accepted that
cost to opening a repository over drawing no such line, as git's own `--first-parent` graph does.

**S06 and S07 were put in separate waves on 2026-12-08, by the orchestrator:** S07's task, written first because its
reference behaviour is observed and S06's muting of commits that are not ancestors of HEAD is not, needs the graph
options' contract and panel, the canvas, the row element and the stylesheet, and S06 needs six of those files too
(the task author's comparison of the two boundaries). S07 runs in wave 6 alone, S06 in wave 7, and S08 and S09 move
one down.

**S08 was put ahead of S06 on 2026-12-09, by the orchestrator:** S06's muting of commits that are not ancestors of HEAD
still waits for the owner to observe it in the reference, and S08's reference behaviour was observed on 2026-12-06.
The two share files, so S08 runs in wave 7 and S06 in wave 8.

Scope and boundary of each slice live **only** in its task file (`AGENTS.md` §3). S01 holds the store and the control
every later slice adds its options to, so the waves after it share that file and mostly run one after another; the
waves are revised when the tasks are written.

**The orchestrator's choices, for the owner to overrule:**

- Each option gets a control in the window, not only a stored value, as the owner ruled for E04-M01 on 2026-11-02
  (`docs/PLAN.md` §2, E04); E02-M03's settings window takes them over later.
- E07-M01's dropped slice, branch labels as the reference shows them (C-26), is part of S03, as E04-M02's
  `MILESTONE.md` said it would be.
- The findings E04-M02 carried are issues on the hosted repository (`AGENTS.md` §7, owner's ruling of 2026-12-04),
  and no slice of this milestone takes them unless the owner adds one.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11; continuous
integration runs every gate on every lane and on the reviewed commit. The milestone is reviewed once, at its end
(`AGENTS.md` §7).

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.5.0 |
| reviewed commit | `fdb743c` |
| review rounds | 2: round 01 `PASS` (19 carried findings, issues #82 to #100); round 02 `FAIL` on the final run |
| tasks | S01 to S10; FIX-01 written and dropped by the owner's decision of 2026-12-12 (below) |

**The final run and the owner's decision.** The final run of `1504de6`, which differs from the reviewed commit only in
this file, read red in one paired memory verdict: the utility process after ten completed opens, against `v0.5.0`.
Review round 02 classed it as a flapping gate and wrote FIX-01 to replace the figure. FIX-01's executor then resampled
146 earlier readings and found the unchanged gate reads red on two identical trees in 0.02 to 0.43 % of jobs (its
measurement, not repeated by the orchestrator), so the red more likely reflects the milestone's product, whose utility
process settles about 3 to 4 MiB higher (issue #101). Told that the repair would take about fifteen hours of
continuous integration, the owner chose on 2026-12-12 to drop FIX-01, carry the rise as issue #101, run the final
check again unchanged, and promote if it reads green. This departs from `AGENTS.md` §8 item 4 for this milestone only.
| tag created | v0.6.0 |

**Two notes on the reference behaviour, for a reader of the slices:** S06's muting of commits that are not ancestors
of HEAD was observed in the reference by the orchestrator on 2026-12-09, after the paragraph above was written. S09's
column header menu, divider drag and narrow-window behaviour were not observed: they need a right-click and a drag the
orchestrator's screen tool cannot make, and the orchestrator chose on 2026-12-10 to build them from the Marketplace
page's description and this project's own choices, which S09's slice document labels as such.
