# E08-M01 · Static demo

**Epic:** E08 · Web demo
**Base tag:** v0.10.0
**State:** delivered as v0.11.0; it was paused from 2026-12-25 to 2026-12-26 for E02-M04

## Goal

The project's GitHub Pages address shows the commit graph of this repository in a browser, drawn by the desktop
application's own renderer from a snapshot file. A visitor scrolls it, opens a commit's details as far as the snapshot
holds them, and can switch between the snapshots the build ships. The page fetches nothing but its own files. The
snapshot format, version 1, and the exporter that writes it are delivered with it.

Approved by the owner on 2026-12-21: "aprova os dois, E01-M05 primeiro".

## Why

The owner chose "a demo estática" on 2026-12-20 among the web options of `docs/INTEGRATION-WEB.md`: a page that shows
the application working and points to this repository for the download, with no load on any server
(`docs/INTEGRATION-WEB.md` §7.1).

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | snapshot schema version 1 | 1 | One module in `src/contracts/` writes a page as a schema-version-1 snapshot and reads a snapshot back as the page the renderer draws; a page read back is identical to the page written, and the bytes are the same for the same input. |
| S02 | the exporter | 2 | A command run from a checkout writes a snapshot of a local clone: the newest 1000 commits by default, laid out by the desktop application's layout engine, deterministic, without git's e-mail fields, within the limits of `docs/INTEGRATION-WEB.md` §2; its size for the default window is measured against the consumer's target of about 300 KB. |
| S03 | the browser build | 2 | The renderer built for a browser over a snapshot-backed bridge: it opens a snapshot named in its address or chosen from a list, draws it, opens a commit's details, and offers no write action and no view the snapshot cannot answer. |
| S04 | the published demo | 3 | Continuous integration builds the demo with a snapshot of this repository and deploys it to GitHub Pages from `main`; an end-to-end case loads the built folder in a browser with every other host refused. |
| S05 | the demo on a phone | 4 | On a page narrower than the desktop window can be, the demo starts without the Author and Commit columns and with the date alone, so that Description and Date can be read, and the options panel stays inside a page 320 pixels wide; the desktop application does not change. |

Scope and boundary of each slice live **only** in its task file (`AGENTS.md` §3). S02 and S03 run in one wave only if
their task files come out file-disjoint, `package.json` and the build script included (`AGENTS.md` §5); otherwise S03
runs after S02.

S05 was added on 2026-12-27, after review round 01, whose finding C-04 it takes. It runs beside the fix lane of that
round, with which it shares no path, and a second review round reads both (`AGENTS.md` §5 and §7).

**The orchestrator's choices, for the owner to overrule:**

- **The snapshot carries the layout as the renderer already reads it.** `LayoutRows` in `src/contracts/layout.ts`
  draws each row from its own segments (a lane at the row's top to a lane at its foot), read by the orchestrator on
  2026-12-21. `docs/INTEGRATION-WEB.md` §2 sketched `edges` as whole lines from commit to commit with their columns
  between; it leaves the exact encoding to this milestone. S01 encodes the rows' segments, so that reading a snapshot
  back gives the renderer the same `LayoutRows` it would get from the desktop application, and the round trip is
  what its tests assert. A whole-line form would need the renderer, or the reader, to lay lines out again. The size
  this costs is measured by S02 against the 300 KB target, and S01's encoding is revised before the freeze if it
  misses.
- **The encoding, chosen by a measurement of 2026-12-24.** The orchestrator wrote this repository's 783 commits and the
  first 1000 of the `chaos` fixture, minified, with a throwaway script over the real reader and layout. The form now in
  `docs/INTEGRATION-WEB.md` §2 took 155 KB here (5 as the widest lane, about 200 bytes a commit) and 741 KB on `chaos`
  (82 as the widest lane). Leaving out each row whose lines only pass straight on took 141 KB and 405 KB, and after gzip the two
  forms differ by under a tenth (44.6 against 44.1 KB, and 55.2 against 50.9). The simpler form is kept: it is
  inside the target on a history like this one, and a very wide history misses the target in either form.
- **The format is frozen at promotion**, when schema version 1 is released, not when S01 merges.
- **The commit's details in the demo show what the snapshot holds**: hash, parents, author name, date and subject.
  Files, diffs, the full message body and the working tree are not in a snapshot (`docs/INTEGRATION-WEB.md` §2), so
  the controls that need them are absent from the browser build, not shown and refused.
- **The sample snapshot is generated when the demo is built**, from the checkout continuous integration already has,
  and is not committed: a committed snapshot of this repository would be stale at the next commit and would sit in
  every diff a reviewer reads. A small snapshot of a generated fixture repository is committed only if S03's tests
  need one.
- **Offline means no host but its own.** The build is a folder of static files with relative paths; it loads no font,
  script or style from anywhere else and sends nothing. A service worker for use with no network at all is not built.
- **The deploy job lives in `.github/workflows/ci.yml`**, the one workflow (`AGENTS.md` §11), and runs on a push of
  `main` only, after the gates. Every other run builds the demo as a dry run and uploads it as a workflow artifact, as
  E07-M03's release job does, so the job is seen working before anything is deployed.

## Before the first task

- The orchestrator amends `docs/ADR-0002-architecture-and-performance.md` decision 1 for the browser build's
  composition root and the exporter's entry point, and the amendment is approved with this milestone (E08's epic).
- **Enabling GitHub Pages is a change to the hosted repository's settings**, which the orchestrator makes only when
  the owner asks for it in the current session (`AGENTS.md` §2). S04's deploy step cannot be watched working until it
  is enabled; its dry run can.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11. S01's
module is under the mutation gate. The browser build gets a size budget of its own, set from its first measurement and
held by the ratchet (`AGENTS.md` §11). Continuous integration runs every gate on every lane and on the reviewed
commit. The milestone is reviewed once, at its end (`AGENTS.md` §7).

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.10.0 |
| reviewed commit | `bfbae7096c60dab7ca03d1ae25069550fe822bc2` (review round 02, `PASS`); round 01 read `046136514213bb2868188e3b773abc0afb503b78` and said `FAIL`, repaired by FIX-01 |
| review rounds | 2; the second read FIX-01, S05 and the documents changed between the two |
| tasks | S01, S02, S03, S04, S05, FIX-01 merged |
| tag created | v0.11.0 |
