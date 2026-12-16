# E05 · Git actions from the graph

What a person does to a repository from the graph: every action reached from a right-click menu on a commit, a
branch, a remote branch, a tag, a stash or the uncommitted changes row, or from the control bar, with the dialogs
that ask for what an action needs.

## Goal

A person reading the graph acts on what they see without leaving it: copies a hash or a name, reads an annotated
tag, saves an archive, and later creates, checks out, merges, rebases, pushes and deletes branches, tags and
stashes, each from the menu of the thing it acts on, as the reference extension allows.

## In scope

The behaviour inventory of E05 in `docs/PLAN.md` §2: the framework of context menus and dialogs and the read-only
actions (M01), every branch and remote-branch action (M02), and the commit, tag, stash and working-tree actions with
signing (M03).

## Out of scope

- The terminal that interactive rebase and the working tree's substitute for a source control view run in: E02-M02
  builds it, and E05 only starts it.
- How a pull request's provider is configured (E06-M02); E05-M02 only offers the action.
- Remotes and fetching from the control bar (E06-M01), and a repository's settings.
- The settings window that takes over every option a control in the window sets (E02-M03).
- Actions on a file in the Commit Details View (E04).

## Milestones

| ID | title | state |
| --- | --- | --- |
| E05-M01 | Menus, dialogs and read-only actions | delivered, `v0.7.0` (2026-12-16) |
| E05-M02 | Branch actions | planned |
| E05-M03 | Commit, tag, stash and working-tree actions | planned |

Outcomes are in `docs/PLAN.md` §2. The epic was in the plan approved on 2026-09-11. The owner approved this epic
and its first milestone, E05-M01, on 2026-12-14: "sim, aprovo o épico e o milestone". E05-M02 and E05-M03 need the
owner's approval before their first task file, as every milestone outside the MVP does (`AGENTS.md` §2).

E05-M01 writes nothing to a repository. The first action that does is E05-M02's.
