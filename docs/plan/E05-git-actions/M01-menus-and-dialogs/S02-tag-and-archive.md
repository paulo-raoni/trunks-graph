# E05-M01-S02 · Reading a tag and writing an archive

**Milestone:** E05-M01 · Menus, dialogs and read-only actions
**Lane:** `feat/e05-m01-s02-tag-and-archive`

The next slices show an annotated tag's details in a dialog (S03) and save a tar or a zip of a branch or a tag (S04).
Both need git, and git runs only in the utility process, through the git adapter. This slice gives the adapter the two
operations, with their parsing and their checks, so that S03 and S04 only wire them to a question of the utility
process, a channel and the window. **Nothing a person sees changes when it lands**, and nothing of it enters a bundle:
no module of the slice is imported by one that ships yet (the *What a green build would not catch* section says how
that was measured).

## Reference behaviour, and what is this project's own

**Read from the reference extension's Marketplace page** (by the orchestrator on 2026-12-14, Git Graph 1.30.0 listing,
recorded in `docs/PLAN.md` §2): an annotated tag's details show its name, the tagger's email, the date and the message,
with the tag object's and the commit's hashes; an archive is a tar or a zip of a branch or a tag.

**Not observed; this project's choice.** The running extension was not observed (its right-click menus could not be
reached), so all of the following is this project's own:

- The details answer the tagger's name beside the email, and keep the message's line breaks.
- A lightweight tag has no details: asking for one is refused, as is a name that is no tag.
- An annotated tag of another tag has no details: it is refused, naming that it points at a tag. A tag of a tree or of a
  blob is refused the same way, naming what it points at.
- The archive holds the reference's tree as `git archive` writes it, with no folder prefix, in the format asked for
  whatever the file's name says, at the absolute path asked for.
- A tag object with no tagger line has `tagger: null`, which git allows and old repositories hold.

## What was built

| piece | where |
| --- | --- |
| the reply's shape, `TagDetails` | `src/contracts/tag-details.ts` (not exported by `src/contracts/index.ts`; the wiring slice exports it with its channel) |
| the two queries and the archive's reply | `src/ports/repository-reader.ts`, `src/ports/index.ts` (`RepositoryReader` is unchanged) |
| the format asked of git, and the parser that decides | `src/core/parse/tag-details.ts`, `src/core/parse/index.ts` |
| the two argument lists | `tagDetailsArgs` and `archiveArgs` in `src/adapters/git-commands.ts` |
| the two operations | `readGitTagDetails` in `src/adapters/git-tag-details.ts`, `writeGitArchive` in `src/adapters/git-archive.ts` |

### The parser decides, the adapter runs git

`src/core/parse/tag-details.ts` holds every decision that can be wrong about what git's bytes mean: which record counts,
what is refused, how the message and the tagger are cut. It is held at 100 % coverage by `tag-details.test.ts` and by the
mutation gate. The adapter checks the name before anything reaches a command line, runs one git process and streams the
output to the parser.

**The format.** `git for-each-ref --format=<TAG_DETAILS_FORMAT> <name>`. Every field ends with a NUL (`%00`), which no
tag message, reference name or object name holds, so unlike the unit separator `src/core/parse/records.ts` cuts on it
cannot be written into the message, and the message is read whole (a case of `tag-details.test.ts` holds a message with
0x1e and 0x1f bytes in it). Measured with `od -c` on git 2.56.0.windows.4, one scratch repository: `for-each-ref` writes
a line feed after the last field of each record, so every record but the first starts with one, and the output ends
with one. The parser counts ten fields to a record and ignores the first line feed of a record, so no field is searched
for. The message is not the last field: it is the ninth, followed by the signature block, and being cut on NUL it
needs no position of its own.

**Only the record of the name asked for counts.** `for-each-ref` takes a pattern and matches a reference by a prefix up
to a slash: `refs/tags/a` lists `refs/tags/a/b` too. `git-tag-details.spec.ts` holds the case (`a` is refused while
`a/b` exists), and `tag-details.test.ts` holds it on both orders of the two records.

**What the tag points at is read from the tag's own header.** `%(object)` and `%(type)` are the header's fields. An
asterisk field, `%(*objectname)`, peels one level at git 2.25 and the whole chain at 2.56 (the task's statement from git's
documentation, which this slice did not measure), so a tag of a tag would answer differently on the two gits.

**The message.** `%(contents)` is the tag's whole message with its signature block at the end, and
`%(contents:signature)` is that block. The parser cuts the second off the end of the first when the first ends with the
second, and drops the message's own final line feed, one only. `git-tag-details.spec.ts` signs a tag with an SSH key it
makes (`gpg.format=ssh`, `ssh-keygen -t ed25519`, git 2.56.0.windows.4) and reads it without the block, `git cat-file -p`
showing the block in the object. SSH signing is git 2.34 and later, so the case is run on git 2.56 and not on the floor; on
2.25 a signature is a PGP block, and the shape of that block in `tag-details.test.ts` is written from the PGP armour git
documents, not measured.

**The email** has its angle brackets removed by the parser, not by `%(taggeremail:trim)`: `git-for-each-ref.txt` at v2.25.0
has no `trim` in it, and `git-for-each-ref.adoc` at v2.56.0 names `:trim` for `taggeremail` (read with `gh api` on
2026-12-14), so the modifier is not documented at the floor.

**The archive is written beside the output, and renamed over it.** Measured here (git 2.56.0.windows.4, one scratch
repository, and by the task's critic before): `git archive --output=<file> <unknown reference>` creates the file at 0
bytes, and over a file that held five bytes it left 0 bytes. So `writeGitArchive` gives git a new file in the output's
own folder (`.<name>.<uuid>.part`), renames it over the output only once git has succeeded, and removes it in a
`finally`, whatever happened, a cancel included. A failed archive leaves the output path as it was: absent, or the file
that was there, byte for byte.

**Two failures that are not git's.** If git succeeded and the rename did not (an output that is a folder), the reply is a
`BadRequest` that carries the file system's message, since git has no message to give. This is this project's choice;
`FailureKind` has no kind for a file system, and the reply is a refusal after git answered without failing, which is how
`BadRequest` is documented. A folder that does not exist is git's own failure, with git's message, because git is the
one that tries to create the file there.

**The format asked for is written whatever the output's name says.** Measured: `git archive --format=zip
--output=m3.tar` wrote a file that begins with `PK`. The spec reads the format from the archive's own first bytes.

### How an archive's files are read in the spec

`git-archive.spec.ts` reads the archive in code, not with a program: a tar is cut into its 512-byte blocks, and a zip is
read from its central directory. This is on purpose. `tar -tf old.zip` on this machine, where `tar` is GNU tar 1.35 from
Git for Windows, answered "This does not look like a tar archive", so a `tar` on `PATH` reads a zip on some machines
and not others, and the `unit` job runs on a Windows runner as well. The comparison with `git ls-tree -r --name-only
<reference>` leaves two things out, and says so: directory entries (a tar entry of type `5`, a zip name ending in `/`) and
the tar's `pax_global_header`, which is git's record of the commit the archive is of, in a header of its own and not a
file. Every other name of the archive is compared as it is, sorted, with the sorted listing.

The repository is built so that no archive asked for is HEAD's: `main` is checked out, `other` is a branch that is not and
whose tree differs from `main`'s in both directions (it lacks a file `main` has and has two files `main` lacks), and
`old` is a tag on a commit older than `main`'s. A first case holds that the three trees differ.

## Interfaces

For S03 and S04, `readGitTagDetails(executable: string, query: TagDetailsQuery): Promise<Result<TagDetails>>` and
`writeGitArchive(executable: string, query: ArchiveQuery): Promise<Result<ArchiveWritten>>`. A wiring lane adds
`readTagDetails` and `writeArchive` to `RepositoryReader` as `withGit((git) => readGitTagDetails(git, query))` and its
archive twin, with a question of the utility process and a channel each, and exports `TagDetails` from
`src/contracts/index.ts`. That is the slice that moves `repository.cjs` and the size budgets.

## The floor: git 2.25

Only a newer git is installed on this machine (2.56.0.windows.4), so no run here shows git 2.25 refusing anything.
`git-floor.spec.ts` holds that every **option** the two lists pass is in its table at a version at or below 2.25, and the
table below is what that holds: each first version was read by this slice on 2026-12-14 from `Documentation/` of git/git
at the `vX.Y.0` tags with `gh api`, as `git-floor.spec.ts`'s comment says. "Present at" is the first tag read whose file names
the thing, and "absent at" is the tag read before it; a tag not listed was not read.

| what | passed by | file read | first documented | absent at |
| --- | --- | --- | --- | --- |
| `--format=<fmt>` | `archiveArgs` | `git-archive.txt` | v1.6.0 (the oldest tag read) | none read |
| `--output=<file>` | `archiveArgs` | `git-archive.txt` | v1.6.3 | v1.6.2 |
| `--format=<format>` | `tagDetailsArgs` | `git-for-each-ref.txt` | v1.6.0 (the oldest tag read) | none read |
| `%(refname)` | the format | `git-for-each-ref.txt` | v1.6.0 | none read |
| `%(objecttype)`, `%(objectname)` | the format | `git-for-each-ref.txt` | v1.6.0 | none read |
| `%(object)`, `%(type)` (header fields of a tag) | the format | `git-for-each-ref.txt` | v1.6.0 | none read |
| `%(taggername)`, `%(taggeremail)`, `%(taggerdate)` (`name`, `email` and `date` suffixes of `tagger`) | the format | `git-for-each-ref.txt` | v1.6.0 | none read |
| `%(taggerdate:raw)` (the `:raw` date format) | the format | `git-for-each-ref.txt` | v1.8.2 | v1.8.1 |
| `%(contents)` | the format | `git-for-each-ref.txt` | v1.6.0 | none read |
| `%(contents:signature)` | the format | `git-for-each-ref.txt` | v1.7.8 | v1.7.7 |
| `%00` (`%xx`, a byte by its hex digits) | the format | `git-for-each-ref.txt` | v1.6.0 | none read |

`--format`'s key in `git-floor.spec.ts` is shared with `git log`'s (v1.7), which is later than both rows here, so the
shared key is the stricter. `--output` has its own key, and `optionsOf` reads `--output=<path>` as it. The spec reads
options only; the atoms of the format are in this table and in no test, so a format atom added to `TAG_DETAILS_FORMAT`
is not held by a gate.

**What was not read:** that `%00` writes a NUL was measured on git 2.56.0.windows.4 only, with `od -c`; the documentation
says `%xx` interpolates the character with that hex code, from v1.6.0. How a signed tag is cut at 2.25 was not measured at
all.

## Evidence

The audit has the probes, each planted, watched red, removed and watched green. What the archive holds is read from the
spec: `old`, a tag older than HEAD, lacks `main-only.txt`, which HEAD's tree has, and `other` lacks `a.txt` and has two
files HEAD lacks, so a list that archived HEAD would fail every case of `refs/heads/other` and `refs/tags/old`.

Opened with system tools, on a scratch repository made for the purpose (git 2.56.0.windows.4, Windows 11): the tar
written for `refs/tags/old` listed `a.txt`, `dir/` and `dir/b.txt` with `tar -tf` (GNU tar 1.35), and the zip written for
it listed the same three with .NET's `System.IO.Compression.ZipFile` from PowerShell 5.1, while `git ls-tree -r
--name-only old` listed `a.txt` and `dir/b.txt`.
