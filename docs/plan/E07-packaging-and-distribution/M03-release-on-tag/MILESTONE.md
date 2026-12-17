# E07-M03 · Release on every tag

**Epic:** E07 · Packaging and distribution
**Base tag:** v0.7.0
**State:** approved, planned

## Goal

Every version tag pushed to the hosted repository becomes a GitHub Release with no step by hand: continuous
integration builds the Windows installer and the portable executable from the tagged commit, checks that both report
the tag's version, and publishes them under the tag. A build from source no longer claims a release's version it was
never given. v0.7.0, tagged before the release job existed, is published through the same job. The milestone is
promoted as **v0.8.0**.

Approved by the owner on 2026-12-16, picked from the choices the orchestrator offered: "Automático a cada tag".

## Why

Measured by the orchestrator on 2026-12-16:

- `gh release list` on the hosted repository printed nothing: no release has ever been published, while the README's
  Install section sends readers to the Releases page.
- `package.json` read `"version": "0.5.0"` while the tags `v0.6.0` and `v0.7.0` existed, so a build of either called
  itself 0.5.0. E04-M02-S12 had repaired the same drift by hand for v0.5.0; it came back at the next two promotions.
- No trigger of `.github/workflows/ci.yml` matches a tag push, so pushing `v0.7.0` ran nothing.

## Slices

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | the release job | 1 | A pushed `v*` tag, or a dispatch naming an existing tag, builds both Windows files from that tag with its version and publishes them as its release; every other push builds them the same way as a dry run that publishes nothing, and a build from source reports 0.0.0. |

Scope and boundary of the slice live **only** in its task file (`AGENTS.md` §3).

**The orchestrator's choices, for the owner to overrule:**

- **The version comes from the tag, at build time, and nowhere else.** The release job sets the version field of the
  tagged tree's `package.json` to the tag's version before it packages, so a release can never call itself anything
  but its tag. `package.json` on `dev` holds `0.0.0` from now on, which is what a build from source reports: it is no
  release. The packaging gate's expected version moves with it. Bumping `package.json` at each promotion was the
  alternative, and it drifted twice.
- **v0.7.0 is published by a manual dispatch** of the workflow naming the tag, because its tag push ran nothing and a
  pushed tag is never moved or deleted (`AGENTS.md` §8). The job checks out the tag's tree and packages it with
  version 0.7.0, whatever that tree's `package.json` says. A dispatch reaches a workflow only once its file is on the
  default branch, `main` (GitHub's workflow syntax documentation, read by the task's critic on 2026-12-16), so this
  waits for the promotion that brings the new workflow to `main`.
- **On a tag, the release job does not wait for the gates.** A tag is created only on a promotion merge into `main`,
  whose tree is that of a `dev` commit already green in every job on its `review/` branch (`AGENTS.md` §8, item 4),
  and the push of `main` runs every gate again. The job refuses a tag whose commit is not on `main`, and runs no
  other job on a tag push.
- **Every other run builds the release as a dry run**, with the version of the newest tag behind the commit, and
  uploads the would-be files and notes as a workflow artifact. It is the only way the job can be watched working and
  failing before a tag exists (an executor never pushes a tag, `AGENTS.md` §2), and it also puts the packaging gate
  in continuous integration, where no run read it until now. Runs cost nothing on this public repository.
- **The release notes are the tag's annotation**, which the owner writes when tagging (`AGENTS.md` §8). The release is
  a normal release, not a pre-release; the version below 1.0.0 already says it is early.
- The builds stay unsigned (E07's epic).

## After the lane is merged: the orchestrator's documents

These are the orchestrator's files (`AGENTS.md` §2), committed to `dev` before the review:

- `docs/ADR-0003-quality-gates-and-ci.md` decision 6: the tag trigger, the dispatch input, and the `package` and
  `publish` jobs in the job graph.
- `AGENTS.md` §2 and §8: pushing a `v*` tag publishes its release, so the tag push stays behind the owner's ask; the
  orchestrator dispatches the release of an existing tag only when the owner asks for it in the current session.
- `docs/PLAN.md` §2, E07: the E07-M03 row.
- `README.md`: the status line stops naming a version, and the Install section says the asset names as the first
  published release shows them.

## After promotion

Only when the owner asks for the pushes, in this order: push `main`; dispatch the workflow on `main` with the tag
`v0.7.0` and read the published release (`gh release view v0.7.0`), its two assets downloaded and their file version
read; then push the tag `v0.8.0`, which publishes itself, and read it the same way.

## Gates

Every gate of `docs/ADR-0003-quality-gates-and-ci.md` §2, run through the tiered scripts of `AGENTS.md` §11; continuous
integration runs every gate on every lane and on the reviewed commit, and from this milestone on, the packaging gate
and the release's dry run too. The milestone is reviewed once, at its end (`AGENTS.md` §7).

Always, for every slice (`TASK_TEMPLATE.md`): the boundary check, the commit check, the placeholder check,
and `git status --short` printing nothing.

## Delivery record

Filled in before promotion (`AGENTS.md` §8.5).

| field | value |
| --- | --- |
| base tag | v0.7.0 |
| reviewed commit | `756695a85950a9aa6a64ba212ae2844289e9f786` (review round 01, `PASS`) |
| review rounds | 1 |
| tasks | S01 merged |
| tag created | v0.8.0 |
