# E07-M03-S01 · The release job

**Parent:** E07 Packaging and distribution > E07-M03 Release on every tag > E07-M03-S01 the release job

Continuous integration builds the installer and the portable executable for a version tag and publishes them as a
GitHub Release, and every build says which version it is. None of this is behaviour of Git Graph: E07 is
standalone-only.

Every number below was taken by this slice's executor on 2026-12-16 unless it names someone else. What a run of the
hosted workflow showed is under *What the dry run proves*, with the run it was read from.

## Where the version comes from

- `package.json` and the two root `version` fields of `package-lock.json` read `0.0.0`. A build from source is no
  release and reports 0.0.0 (`app.getVersion()` is read from `package.json`; the end-to-end case in
  `test/e2e/name-icon-settings.spec.ts` reads it and passed locally on 2026-12-16).
- A released build carries its tag's version. The release job sets `version` in the `package.json` of the tree it
  builds, from the tag, **before** `npm run dist`. Nothing else in the repository holds the release's version.
- `RELEASE.version` in `scripts/gates/packaging.js` stays a literal, `'0.0.0'`, for the reason S12 of E04-M02 gave
  (an expectation read from the input that made the files would agree with a wrong version planted there).
  `versionFindings` takes the expected release as an optional third argument, defaulting to `RELEASE`, and
  `versionInformation` is exported, so `verify` reuses both.

## `scripts/release.js`

Run as `npm run release -- <command> …`. It imports Node's own modules and `scripts/gates/packaging.js` (which imports
only Node and `scripts/gates/tree.js`) and nothing from `scripts/dist.js`, which loads the packager at its top, so it
runs in a checkout where `npm ci` was not run. Its decisions are exported pure functions, held by
`test/gates/release.test.ts`.

| command | what it does |
| --- | --- |
| `plan` | from the event, the ref, the commit and the tag input: `mode`, `tag`, `version` and the `ref` to build at |
| `prepare` | sets the top-level `version` of `<tree>/package.json`, in place, line for line; it refuses a file where that cannot be done without moving anything else |
| `verify` | among the `.exe` files of `<tree>/release/`, exactly one installer (` Setup `) and one portable (` Portable.exe`), named for the version, each read with `versionInformation` against `versionFindings`; every finding is printed and the exit code is 1 |
| `notes` | writes the annotation of an annotated tag, refuses a lightweight tag and an empty message |
| `on-main` | exit 1 unless the tag's commit is an ancestor of `origin/main` |
| `summary` | the Markdown the `package` job writes to the job summary (not named by the task; see the audit) |

### What a run does for each event

| event | mode | tag | the tree is built at |
| --- | --- | --- | --- |
| `push` of `refs/tags/v<x>.<y>.<z>` | `publish` | that tag | that tag |
| `workflow_dispatch` with a tag input | `publish` | the input | that tag |
| any other push, a pull request, a dispatch with no input | `dry-run` | the newest `v*` tag behind the commit | the commit |

A tag that is not exactly `v<x>.<y>.<z>` in decimal digits is refused with exit 1: `v0.7`, `v0.7.0-rc.1`, `0.7.0`
and `refs/heads/v0.7.0` are cases of the test, each seen red with the guard neutered (see the audit).

## The workflow

One file, as ever (`AGENTS.md` §11). `push` gains `tags: ['v*']`, `workflow_dispatch` gains the optional `tag` input,
and the concurrency group gains `inputs.tag`. On a tag push or a dispatch with a tag, `build` and `base` are skipped by
condition, every job that needs them is skipped with them, and only `package` and `publish` run; on every other event
every existing job runs as before and `package` runs beside them.

- **`package`** (Windows, read-only token): checks out its own commit into `tools/` and runs `plan` there; checks out
  `tree/` at the plan's `ref` with an explicit `ref:` and the whole history (so a tag's annotation and `origin/main`
  are there); in publish mode runs `on-main`; `npm ci`; in dry-run mode only `npm run gates:packaging`; then
  `prepare`, `npm run dist`, `verify`, `notes` and `summary`; and uploads the two files and the notes as the artifact
  `release-<version>`. The scripts run from `tools/`, not `tree/`, because the tree of `v0.7.0` has no `release`
  script; `notes` and `on-main` run inside `tree/`, whose git they read.
- **`publish`** (Ubuntu, `contents: write` on this job only): runs only when the plan said `publish`, downloads the
  artifact and runs `gh release create` with `--verify-tag`, the notes file and the two files, each given as one word
  `<path>#<label>`. No draft, no pre-release flag, no generated notes. A tag that already has a release makes it fail,
  which is wanted.
- **`gate`** needs `package` and not `publish`, so every branch's required check includes the dry run.
- No `${{ }}` of an input, a ref or an output sits in a `run:` script: each reaches its step through `env:`.

## What the dry run proves, and what only the first publication can

Filled in from the lane's runs; see the audit for the run names.

