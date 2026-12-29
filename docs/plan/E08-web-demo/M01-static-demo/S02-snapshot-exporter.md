# E08-M01-S02 · The exporter

**Milestone:** E08-M01 · Static demo
**Lane:** `feat/e08-m01-s02-snapshot-exporter`

A command, run from a checkout of this repository, that writes a version 1 snapshot (`docs/INTEGRATION-WEB.md` §2)
of a local clone.

## How to run it

From a checkout, after `npm ci`, with git installed:

```
npm run --silent export -- <path to clone> --out <file.json>
```

| option | what it says | default |
| --- | --- | --- |
| `--max-commits <n>` | the newest commits read, 1 to 100000 | 1000 |
| `--branches <a,b,...>` | branches by short name, `<remote>/<name>` for a remote one | every branch |
| `--name <display name>` | the repository's name in the file | the name of the clone's top folder |
| `--commit-url <template>` | an `http` or `https` address with `{hash}` | none |
| `--pretty` | two spaces of indentation | minified |

A relative path is taken from the folder the command was typed in. It prints the file, the commits, whether older ones
were left out, and the bytes. A failure says why on standard error, exits non-zero and leaves a file already at
`--out` as it was.

## What to expect of a clone

- **A shallow clone is exported as deep as it was fetched, and is not marked truncated.** Whoever wants the history
  checks out all of it: in continuous integration, with `fetch-depth: 0`.
- **A bare clone is refused** with git's message, because the adapter sets `safe.bareRepository=explicit`.
- **A clone whose own settings name programs or files is refused**, and they are listed. A fresh clone of it can be
  exported, because git copies no settings into a clone. There is no option to accept them.
- **A partial clone that lacks what the page needs** ends with git's message. Nothing is fetched.
- **A branch whose name holds a comma cannot be given** to `--branches`.
- A local branch wins over a remote one of the same name. A name that is neither is an error, a tag's included.
- Stashes and the working tree are never in the file.
- The e-mail fields git records for an author and a committer are never written. In an author's name, a word with an
  `@` inside it is cut to the part before the `@`, wherever it stands, and the rest of the name is kept; white space and
  `<>()[]{},;:"` end a word. An address spelled another way (with spaces around the `@`, a quoted part before it or a
  bracketed one after it) is not recognised. Subjects, reference names and the repository's name are written as they
  are, so one that spells an address puts it in the file.

## What was built

| module | holds |
| --- | --- |
| `src/export/main.ts` | the program |
| `src/export/options.ts` | the command line, checked whole before git is started |
| `src/export/read.ts` | the reads through `checkedReader`, the layout, the folder's name |
| `src/export/branches.ts` | `--branches` as full reference names |
| `src/export/snapshot-text.ts` | the text of the file |
| `src/export/write.ts` | the file written beside its place and renamed over it |
| `scripts/export.js` | bundles the program into a temporary folder, runs it and removes the folder |

The checks are in `test/export/`, run by `npm run gates:unit:fixtures`. `.dependency-cruiser.cjs` now holds the rules
for `src/export/` and for `src/web/`.

With `--branches` the page's own listing is checked again after the read, so that a branch deleted between the two
reads is an error. No committed check reaches that case.

## What was measured, and how

This repository, cloned in full from GitHub on 2026-12-26 (every branch and tag it then held), exported with no option
but `--name trunks-graph`, by this slice's executor in a Linux container with git 2.43.0 and Node 24.

| commits in the file | bytes, minified | after `gzip -9` |
| --- | --- | --- |
| 946, all of them: fewer than the default window of 1000 | 191 848 | 54 945 |

With `--commit-url` the file was 191 920 bytes. The target of §2 is about 300 KB. At the same bytes a commit, a full
window of 1000 would be about 203 KB; that is an extrapolation, not a measurement.

The file was read back with `readSnapshot`, and its 946 hashes and subjects were those of
`git log --date-order --branches --tags --remotes HEAD` on the same clone, in order. With `--branches main`, 938
commits, the same held against `git log refs/heads/main`. The clone's addresses are all at one domain, and the file
held no `@` followed by it, nor any other `@` followed by a letter or digit.
