# E02-M04 · Safe opening

**Epic:** E02 · Repositories and the application shell
**Base tag:** v0.9.0
**State:** delivered as v0.10.0

## Goal

Opening and reading a repository runs no program the repository names and contacts no network. Where git has no switch
for that, the application asks the person once, and a no runs nothing.

Approved by the owner on 2026-12-25: "Aprovo o E02-M04", with the question's text and buttons as they were sketched, and
ahead of E08-M01. Publishing it was authorised the same day: "Autorizo publicar", for this version only.

**E08-M01 is paused**, not dropped: its documents are on `dev`, none of its slices is merged, and it is taken up again
after this milestone's promotion. So `dev` carries one milestone's work (`AGENTS.md` §3).

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | safe opening | 1 | Every git command is given what makes it run nothing a repository names; for what no switch closes, the window asks once before anything is read, and asks again when those settings change. |

**The orchestrator's choices, for the owner to overrule:**

- **One slice, not two.** The switches and the question share five files, so they could only have run one after the
  other (`AGENTS.md` §5).
- **A closed list of settings asks; everything else is quiet.** Tools write sections of their own into a repository's
  configuration, so asking about whatever is unknown would ask in ordinary repositories, and a question seen every day
  is answered without reading.
- **The system's own box asks**, from the main process, so that the page cannot answer for the person. E04-M01-S13 took
  a notice out of such a box because a notice must not block; this question must.
- **On refresh nothing is asked**: the read is refused and the window says to open the repository again, which asks.
- **A partial clone does not fetch what it lacks.** Its page opens; a commit whose objects are absent says so with
  git's message. A second read that would list files without counts helps one kind of partial clone only, and is not
  built until somebody needs it.
- **Edited files inside a submodule do not mark the submodule as changed.** Another commit in it still does.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11. The review
at the end of the milestone is joined by a second context that wrote nothing here and tries to get past the guarantee.

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.9.0 |
| reviewed commit | `00c8b0ab5a0da6c010d35fb52e8f5e9c16971bcb` (review round 01, `FAIL`, repaired by FIX-01 and FIX-02) |
| review rounds | 1, and a second context that tried to get past the guarantee, before the repairs and after them |
| tasks | S01, FIX-01, FIX-02 merged |
| tag created | v0.10.0 |
