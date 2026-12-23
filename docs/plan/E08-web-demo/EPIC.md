# E08 · Web demo

A static web build of the viewer, published from this repository on GitHub Pages, so that a person can see Trunks
Graph working in a browser before downloading it.

**State: approved by the owner on 2026-12-21**, with its first milestone and with E01-M05, which runs
first: "aprova os dois, E01-M05 primeiro", confirmed in the orchestrator's session the same day. The owner chose "a demo estática" on 2026-12-20.

## Goal

A visitor opens the project's GitHub Pages address and reads the commit graph of this repository, drawn by the same
renderer the desktop application uses, from a snapshot file and not from git. The page fetches nothing but its own
static files.

## In scope

`docs/INTEGRATION-WEB.md` §2, §3, §5 and §7.1:

- **Snapshot schema version 1**: the JSON a snapshot is, written and read by one module, deterministic, with no e-mail
  address, no file content and nothing from the working tree or the stash. The lane layout in it is the one the
  desktop application's layout engine computes, and the encoding of `edges` is frozen when schema version 1 is.
- **The exporter**: a command-line tool that writes a snapshot from a local clone, reading it through the git command
  line and touching no network.
- **The demo app**: the renderer built for a browser, read-only, over one or more snapshots, shipped with a snapshot of
  this repository as its sample, and deployed to GitHub Pages by continuous integration.

## Out of scope

- The `<git-graph>` embeddable component of `docs/INTEGRATION-WEB.md` §4. It is a second consumer of the same
  snapshot, and an epic or milestone of its own when the owner asks for it.
- Any live mode, in which a server reads a repository a visitor names (issue #21, `docs/INTEGRATION-WEB.md` §7.2).
- Any deploy to the owner's own server. Serving the same files there is the owner's step (`docs/INTEGRATION-WEB.md`
  §5).
- Publishing the exporter to the npm registry. `docs/INTEGRATION-WEB.md` §3 shows it run through `npx`, which needs a
  published package; `package.json` reads `"private": true` today. Until the owner decides to publish, the exporter
  runs from a checkout of this repository.
- Every write action, and every view the snapshot holds no data for: the changed files of a commit, a file's diff,
  the working tree and the stashes.

## Milestones

| ID | title | state |
| --- | --- | --- |
| E08-M01 | Static demo | approved, planned after E01-M05 |

Outcomes are in `docs/PLAN.md` §2.

## What the owner's approval also settles

The orchestrator's reading, put to the owner with the proposal and approved with it:

- `docs/INTEGRATION-WEB.md` asks for two approvals: the owner's, of the epic, and the first consumer's, the owner's
  website, of the contract. This epic builds the snapshot and the demo, which the website does not consume, so the
  website's confirmation is needed only before the component. Freezing `edges` in schema version 1 does bind the
  component later, which is why the owner is told here.
- The renderer reaches the rest of the application only through the preload bridge, `GitGraphicalBridge` in
  `src/contracts/bridge.ts` (read by the orchestrator, 2026-12-21). The demo gives the renderer a second
  implementation of that bridge, backed by snapshots, and the browser build is a second composition root beside
  `src/app/`. That is a new folder under `src/`, so `docs/ADR-0002-architecture-and-performance.md` decision 1 is
  amended by the orchestrator, with its reason, before the first task, and the amendment is approved with this epic.
