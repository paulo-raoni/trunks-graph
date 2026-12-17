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

**Read in the `package` job of the run of the lane branch's first push (run 49962169531, commit `e62b4a6`), on
2026-12-16 and 2026-12-17:**

- It ran in dry-run mode at the tag `v0.7.0` (the newest `v*` tag behind the commit), every step green:
  `gates:packaging` (so electron-builder 26.18.0 builds and the gate reads files at version 0.0.0, which nobody had
  read from its source), then `prepare`, `npm run dist`, `verify`, `notes`, `summary` and the upload. `on-main`
  was skipped, as it is outside publish mode, and the `publish` job was skipped.
- The artifact `release-0.7.0` held `Trunks Graph Setup 0.7.0.exe` (120 279 665 bytes), `Trunks Graph 0.7.0 Portable.exe`
  (109 360 565 bytes) and `release-notes.md`, whose text is the annotation of `v0.7.0`, `E05-M01 Menus, dialogs and
  read-only actions`. Downloaded and read on Windows with `FileVersionInfo`: both executables report product name and
  company `Trunks Graph`, product version `0.7.0` and file version `0.7.0`. `verify`, run on the downloaded files,
  printed that both files carry version 0.7.0.
- The Markdown of `summary`, run on those downloaded files, names the mode, the tag, the version, the two sizes, the
  notes and the `gh release create` arguments of the publish job. The job summary page itself was not opened: the
  step was green and that is all that was read from the run.

**Seen red.** The `package` job with the `prepare` step removed failed at `verify`, which printed the installer's
and the portable's names at version 0.0.0 where 0.7.0 was expected. The `package` job with `RELEASE.version` set to
`0.0.1` failed at `gates:packaging`, whose findings named version 0.0.0 against 0.0.1. Each probe was a commit
pushed to a `--probe-<n>` branch of the lane, and its branch was deleted once read.

**Only the first real publication can show**, and none of it is shown here: the `publish` job's own run; that a tag
push and a dispatch with a tag select `build`-less runs by the conditions written; `on-main` against a real tag
checkout; `notes` on a tag-push checkout (that the explicit `ref:` keeps the annotation there, which is an
inference from `actions/checkout`'s behaviour as the critic of this task traced it, not a reading); the dispatch
input on a ref other than the default branch; the asset names as GitHub stores them (the label after `#` is what the
release page shows); and a pull request's dry run, whose commit is a merge commit that `actions/checkout` may not
find by its hash. The guarantee that a published file reports its tag's version rests on `prepare` running before
`npm run dist` in every mode, which the first probe above watches.

