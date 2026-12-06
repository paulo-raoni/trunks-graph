# E04-M02-S04 · Reading a file's diff

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S04 reading a file's
diff

The application reads from git the changes of one file listed in the Commit Details View, at a commit, a stash or the
uncommitted changes, and hands them to the window as lines grouped in hunks. Nothing is drawn yet: S05 draws it. None
of this is behaviour of Git Graph, whose diff is the editor's that hosts it; everything here is this application's own.

Every measurement below was taken by this slice on 2026-11-28 with git 2.56.0.windows.4 on the development machine,
on scratch repositories its suites or its scripts built and removed, unless it names another author.

## The interface

`src/contracts/file-diff.ts`, exported from `src/contracts/index.ts`: `FileDiffRequest`, `DiffLineKind`, `DiffLine`,
`DiffHunk`, `FileDiff`, `FileDiffResponse`, `fileDiffRequestOf`, `FILE_DIFF_LINE_LIMIT` (5 000) and
`FILE_DIFF_BYTE_LIMIT` (1 048 576), as the task wrote them, with three comments changed to say what the reply holds:

- `DiffLine.text`: a carriage return is kept as it was read. An untracked file is read from the disk, returns and all;
  a tracked working file's lines are git's, and git reads it through its clean filter, so under `core.autocrlf=true`
  a file whose blob has line feeds alone loses its returns (*Carriage returns*, below).
- `FileDiff.binary`: git called the file, or one of its sections, binary. There is then no hunk at all.
- `FileDiff.truncated`: the bound was reached, and what followed the last line held was not read.

`CHANNELS.fileDiff` is `'repository:file-diff'`, `GitGraphicalBridge.fileDiff` takes a `FileDiffRequest`, and
`RepositoryReader.readFileDiff` takes a `FileDiffQuery`: the request's four fields and `repositoryPath`.

## How git is asked

The main process checks the request with `fileDiffRequestOf` and answers `FailureKind.BadRequest` for one that is not,
asking the utility process nothing (`src/app/handlers.ts`). The utility process reads it from the repository it has
open, and drops the reply when another repository was opened meanwhile, as it does a commit's details
(`readOpen`, `src/app/repository-host.ts`). The adapter, `src/adapters/git-file-diff.ts`, checks the target again,
then:

1. `git rev-parse --show-toplevel <hash>^@` for a commit, which prints the top level and then every parent, none for
   a root commit; or `git rev-parse --show-toplevel --revs-only HEAD` for the uncommitted changes, which prints the top
   level and HEAD's commit, or the top level alone when HEAD has no commit yet (`diffPlaceArgs`). A tree's or a blob's
   name, or one the repository does not hold, fails there with git's own message, exit 128.
2. The pair (`diffPairOf`, `src/core/parse/file-diff.ts`): a commit's first parent and the commit, or the empty tree
   and a root commit; for an untracked file of a commit, the empty tree and its third parent, and none without one
   (`BadRequest`); for the uncommitted changes, HEAD's commit, or the empty tree, and the working tree.
3. `git diff <base> [<revision>] -- <pathspecs>`, run with `-C` on the top level (`fileDiffArgs`). The pathspecs are
   the request's old path, when there is one, and its path, each read literally, and what is below a path taken out
   (`fileDiffPathspecs`). For a pair one of whose paths lies below the other, a file moved into a folder of its own
   name or out of it, no pathspec is given: the two files are named as blobs (`fileMoveDiffArgs`). See *Paths* and
   *A file and a folder of one name*, below. A rename is then read as one section with `rename from` and `rename to`
   and only its changed lines, which the task's author measured; reading the two paths of the `details` fixture's
   rename gives that section (`git-file-diff.spec.ts`).
4. An untracked file of the working tree is read from the disk instead (*An untracked file*, below).

The diff names two revisions, so no path on a command line chooses which commit is shown: the trap the task's author
measured, `git log -1 -p <hash> -- <path>` printing an older commit's patch, cannot happen. `git-file-diff.spec.ts`
asks for `added.txt` at the merge `main` and for `renamed.txt` at `main~2`, neither of which changed them, and holds
that each is refused with no lines. With `git log -1 -p --format= <hash> -- <paths>` planted in place of the diff, the
first came back as `main^1`'s patch of `added.txt`, the context line `added` and the added line `moved on`, and the
case went red.

### Git processes per request

Counted from the `start` events of `GIT_TRACE2_EVENT`, as `git-details.spec.ts` counts them, and held by cases:

| request | processes |
| --- | --- |
| a file of a commit or a stash, tracked | 2: `rev-parse`, `diff` (`git-file-diff.spec.ts`) |
| the same with `GIT_LITERAL_PATHSPECS` set, no path a folder | 2 and one `git cat-file -t` for each path and side: 4 for one path (`git-file-diff-nesting.spec.ts`); 6 for a rename's two paths, neither below the other (`git-file-diff-moves.spec.ts`) |
| a pair one of whose paths lies below the other (a file into a folder of its name, or out of it), a commit's | 3, under every setting: `rev-parse`, one `cat-file` for the old path at the old side, `diff` (`git-file-diff-moves.spec.ts`, `git-file-diff-siblings.spec.ts`) |
| the same, the uncommitted changes' | 4: `rev-parse`, `cat-file`, `diff --quiet` of the new file against the index, `diff` (`git-file-diff-moves.spec.ts`) |
| the same, a path that is a folder on one side | `rev-parse` and the `cat-file`s, no `diff`: 3 for one path (`git-file-diff-nesting.spec.ts`), then `BadRequest` |
| a stash's untracked file | 2: `rev-parse`, `diff` (`git-file-diff-cases.spec.ts`) |
| an untracked file of a commit with no third parent | 1: `rev-parse`, then `BadRequest` |
| a tracked file of the uncommitted changes | 2: `rev-parse`, `diff` |
| an untracked file of the working tree | 1: `rev-parse`; the file is read from the disk |
| a target `detailsTargetOf` refuses | 0 |
| a request `fileDiffRequestOf` refuses | 0, and no question to the utility process (`test/e2e/file-diff.spec.ts`) |

### Paths

`ChangedFile.path` is relative to the top level, and the repository may have been opened by a folder inside it, so the
diff runs in the top level that `rev-parse` printed, and every pathspec is a path from there.

**Literal, whatever characters the path holds.** By default git reads a pathspec as a pattern: `br[x].txt` matched
`brx.txt` too. The `literal` magic word (`:(literal)br[x].txt`) matched it alone, under `GIT_GLOB_PATHSPECS=1`,
`GIT_NOGLOB_PATHSPECS=1` and `GIT_ICASE_PATHSPECS=1` as well, and matched nothing under `GIT_LITERAL_PATHSPECS=1`, which
turns every magic word off. `git --no-literal-pathspecs` restores the magic (the task's critic measured it), but
`Documentation/git.txt` does not name that option at v2.25.0, nor at v1.8.5, v1.9.0, v2.0.0, v2.10.0 or v2.40.0, the
other tags read, so it is not used; and
`--literal-pathspecs` on the command line made git fail with *global 'literal' pathspec setting is incompatible with all
other global pathspec settings* under `GIT_GLOB_PATHSPECS=1` and `GIT_ICASE_PATHSPECS=1`. So the adapter asks how git
reads `GIT_LITERAL_PATHSPECS` in the environment it passes git (`literalPathspecsOn`), and gives the path as it is when
every pathspec is literal already, and with the magic word otherwise (`fileDiffPathspecs`). The rule is git's Boolean
one, measured value by value with git 2.56.0: true for `1`, `true`, `TRUE`, `TrUe`, `yes`, `On`, `2`, `-1`, `0x1`,
` 1` and `+1`; false for `0`, `false`, `no`, `off` and the empty value; and `literalPathspecsOn` answers each of them
as git did. Git refused `1e3`, `Infinity`, ` yes`, `yes ` and `1 ` with *bad boolean environment value*, so for those
it fails whatever the pathspec.

**Where `literalPathspecsOn` disagrees with git.** The reviewer of round 04 measured on 2026-11-28 (git
2.56.0.windows.4, `git diff --stat` of a file named `f[x].txt` beside `fx.txt`, one run each, repeated by a second
context on 2026-11-29 with the same results) that git read `GIT_LITERAL_PATHSPECS` set to `1k`, `1K` and `2m` as true,
the plain path matching `f[x].txt` alone and `:(literal)f[x].txt` nothing, and `0k` as false. `literalPathspecsOn`
answers false for all four, because `Number('1k')` is `NaN`. Under those four values the pathspecs carry `:(literal)`,
which git does not read while it holds every pathspec literal, and every tracked read is refused as *no change*. That is
carried (REVIEW-04, C-30).

A path that would be an option or a magic pathspec on a command line, `--output=x` or `:(top)renamed.txt`, is a name a
repository can hold, so `fileDiffRequestOf` accepts it, as `isRelativeFilePath` does; it reaches git after `--` as a
literal pathspec, and `git-file-diff.spec.ts` holds that each is answered *no change* and that no file `x` was written.

From the `details` fixture opened by `deep/er`, `deep/er/still/leaf.txt`, `renamed.txt` with its old path, and the
uncommitted changes' tracked and untracked files each read the same reply as from the top level.

### A file and a folder of one name

A literal pathspec matches the path and every path below it. So when a commit replaces the file `x` by a folder `x`, or
the folder by the file, the reply for `x` held the lines of the folder's files too. Measured by the reviewer of round 04
on 2026-11-28 and again by a second context on 2026-11-29 (git 2.56.0.windows.4, scratch repositories, one run each):
for the commit that removes the file `x` (`was a file`) and adds `x/a.txt` (`inside`), `git log -1 -m --first-parent
--raw -z -M --format=` lists `D x` and `A x/a.txt`, and the adapter of `528eb71` answered `x` with two hunks, `-was a
file` and `+inside`. It answered the commit that replaces `x/a.txt` by the file `x` again with `+a file again` then
`-inside`, and the uncommitted changes with HEAD's file `x` removed and `x/a.txt` staged with `-was a file` then
`+inside`.

**The design: exclude what is below each path.** `fileDiffPathspecs` of `src/core/parse/file-diff.ts` adds, for each
path asked for, `:(exclude,glob)<path>/**`, with each `*`, `?` and `[` of the path written as a class of its own (`[*]`,
`[?]`, `[[]`). It is the one builder of a file diff's pathspecs: the adapter, `git-floor.spec.ts` and
`git-colour.spec.ts` all call it, so the floor and colour cases read what the adapter sends.

Measured by this lane on 2026-11-29 with git 2.56.0.windows.4, one run each, `git diff --stat` of commits that change
the submodule `module` and replace files by folders, unless it says another run:

- `:(literal)x` with `:(exclude,literal)x/` printed `x` alone, as the task's lead said. It is not used, because with
  `:(literal)module` it printed nothing: git matches the pathspec `module/` against the submodule `module` itself. With
  it in place all 16 cases of `git-file-diff-configuration.spec.ts` that hold a reply, each of which reads `module`,
  went red.
- `:(literal)module` with `:(exclude,glob)module/**` printed the submodule's change, and `:(literal)x` with
  `:(exclude,glob)x/**` printed `x` alone, under no setting, `GIT_GLOB_PATHSPECS=1`, `GIT_NOGLOB_PATHSPECS=1` and
  `GIT_ICASE_PATHSPECS=1`.
- For a folder `br[x].txt/d/n.txt` the unescaped `:(exclude,glob)br[x].txt/**` printed `br[x].txt/d/n.txt` and the
  escaped `br[[]x].txt/**` did not. At depth one, `br[x].txt/n.txt`, the unescaped form did exclude it, which is why
  `git-file-diff-nesting.spec.ts` holds a folder two deep. A backslash escape, `br\[x].txt/**`, did not exclude at depth
  two. A repository's path can hold a backslash: the reviewer of round 05 built a tree holding `a\b` with git 2.53.0
  on Linux on 2026-11-29. It is the request's path that `isRelativeFilePath` refuses, so the builder never gets one.
- Names holding `*` or `?` could not be built on this machine: git refused them as invalid paths. Their escape is held
  by a case of the builder alone (`file-diff.test.ts`). The reviewer of round 05 ran them on 2026-11-29 with git 2.53.0
  on Linux (WSL), one run each, not this lane: for a commit replacing the files `a*b`, `a?b` and `a[b]c` by folders
  holding `d/n.txt`, `git diff --stat HEAD~1 HEAD -- ':(literal)<p>' '<exclusion>'` with the builder's exclusions
  `:(exclude,glob)a[*]b/**`, `a[?]b/**` and `a[[]b]c/**` printed the file alone each time. This lane did not repeat it.

**A path another path of the request lies below is not excluded as a folder.** A commit that moves `x` to `x/a.txt` is
listed `R100 x x/a.txt`, and the reverse `R100 x/a.txt x`. The task's critic measured on 2026-11-29, one run each, that
with the exclusion of `x/` beside both paths the first reply became the deletion of `x` and the second a new file `x`.
So the exclusion of a path is left out when another path of the request lies below it, and both replies are the
renames `528eb71` answered.

**What else the commit changed below `x` is measured, and read apart.** `:(literal)x` matches every path below
`x`, so at `7fa9f5d` the other files read as part of the rename. The reviewer of round 05 measured it on 2026-11-29
with git 2.56.0.windows.4, one run each, through the adapter: a commit moving the file `x` to `x/a.txt` and adding
`x/b.txt` answered `x/a.txt` with one hunk, `+another file`, the line of `x/b.txt`, where a rename with no line
changed has no hunk; the reverse, a folder `x` holding `a.txt` and `b.txt` and a commit moving `x/a.txt` to `x` and
removing `x/b.txt`, answered `x` with one hunk, `-deleted sibling`; each also under `GIT_LITERAL_PATHSPECS=1`. The
task's critic measured, also with that git, that no pathspec alone separates them (`:(glob)x` still matched `x/b.txt`,
and `:(exclude,glob)x/*` beat the positive `:(literal)x/a.txt` and turned the rename into `D x`), that `git diff`
takes no pathspec from a file or from standard input, and that git prints sections in path order, so another file's
section can come before the rename's.

The design (E04-M02-FIX-08), for a request one of whose paths lies below the other: no pathspec is given at all, and the
two files are named as two blobs (`fileMoveDiffArgs`, `readMove` in `src/adapters/git-file-diff.ts`). For a commit, `git
diff <base>:<old path> <revision>:<path> --`; for the uncommitted changes, `<base>:<old path>` against `:0:<path>`, the
file the index holds at stage 0 (E04-M02-FIX-10, below). Git pairs renames only among the paths it is given, and here
it is given two blobs, so no other file below the folder can be paired with either. The reviewer of round 06 measured on 2026-12-02, with git
2.56.0.windows.4, one run each, on scratch repositories, that the earlier design (FIX-07's: both paths read literally,
the section that says `rename from` kept) answered another file's diff: where `x` moved to `x/a.txt` with its lines 13
to 20 changed and `w`, which shares its lines 1 to 16 with `x`, moved unchanged to `x/b.txt`, git listed `R059 x
x/a.txt` and `R100 w x/b.txt` for the whole commit and, over the request's pathspecs, `A x/a.txt` and `R079 x x/b.txt`,
and the request `x/a.txt` (old path `x`) was answered with the lines `w own line 17` to `20`; the reverse shape answered
`x` (old path `x/a.txt`) with the lines of `x/b.txt`. The inference of FIX-07, that the section with `rename from` is
the request's rename, is therefore false, and the narrowed diff's rename is not the list's by construction. The
sentences that said so are gone. `git-file-diff-moves.spec.ts` builds both shapes and holds, under each of the five
settings, the reply line by line: three context lines, the eight removed lines and the eight added ones, and nothing of
`x/b.txt`.

Where git prints nothing, because the two files are equal, the move changed no line: the parser is given a section of
its own first (`diff `, as FIX-07's feed gave it), so the reply is a success with no hunk. A side that is missing, a
side that is not a file, and a new file of the uncommitted changes that does not match the index end git with its exit
status, and the reply is a refusal naming the paths (`BadRequest`), never `GitFailed`. The old path is asked what it is
at the old side (`git cat-file -t`, one process, the same for every setting): `tree` is refused, because two trees given
to `git diff` print a folder's diff. A new side that is a folder against an old side that is a blob made git print its
usage and exit (the executor of FIX-08, 2026-12-02, one run), so it is refused too.

The uncommitted changes are read from the index because no form git documents at 2.25 compares a blob with a file of the
working tree (`git diff <blob> -- <file>` does it, and git 2.56.0.windows.4 aborted it with `BUG: ... unsupported magic`
under `GIT_ICASE_PATHSPECS=1` and `GIT_GLOB_PATHSPECS=1` for a plain path, the executor's measurement of 2026-12-02; it
is not used). So `git diff --quiet -- <path>` (`fileUnstagedArgs`) is asked first, and a new file that differs from the
index is refused: *`<path>` has changes that are not staged, which a move is not read with*. That is a loss against
`35b396e` for a moved file edited after it was staged, which it read from the working tree and could answer with another
file's lines. The pathspec of the check is `:(literal)<path>`, or the path as it is under `GIT_LITERAL_PATHSPECS`. Under
`GIT_ICASE_PATHSPECS` it also matches a file named like the new one in another case, which can only refuse more.

**The index's file is named with its stage** (E04-M02-FIX-10, REVIEW-07 B-08). Git reads `:<n>:<path>`, for `n` from 0
to 3, as the file at stage `n` of the index, so the bare `:<path>` of the first design read a path that starts with a
digit from 0 to 3 and a colon as another path. The reviewer of round 07 measured on 2026-12-02, one run, with git
2.53.0 in WSL Ubuntu on a scratch repository: with the file `0:x` and `x/a.txt` committed, then `0:x` moved to
`0:x/a.txt` with a line added, `git diff <HEAD>:0:x :0:x/a.txt --` printed the diff of `0:x` against `x/a.txt`, another
file, and `git diff <HEAD>:0:x :0:0:x/a.txt --` printed the move's own added line alone. The executor of FIX-10
repeated it on 2026-12-02, one run, with git 2.53.0 in WSL Ubuntu and the lists the builders make now: the same two
outputs; and, for `holdsFolder`, with the file `x` in the index and a folder `0:x` on the disk only, `git cat-file -t
:0:x` printed `blob` (the index's `x`), and `git cat-file -t :0:0:x` failed with *path '0:x' exists on disk, but not in
the index*, which is the answer `holdsFolder` reads as a folder after `lstat`. Both sites, `fileMoveDiffArgs` and
`holdsFolder`, now give `:0:<path>`; the commit side, `<hash>:<path>`, is unchanged, because an object name ends at its
first colon (the reviewer's reading, one run). A name with a colon cannot be built on Windows, where the suites run, so
the cases are two assertions on what is asked: the argument list of `fileMoveDiffArgs` (`git-floor.spec.ts`) and the
names `git cat-file` is started with, read from `GIT_TRACE2_EVENT`, for the pair `w`, `x/b.txt` under
`GIT_LITERAL_PATHSPECS` (`git-file-diff-moves.spec.ts`). The WSL runs are evidence, not committed cases.

No name is read from git's output: not a listing, not a header. The pair is the list's because the list's pair is the
old path at the old side and the new path at the new side, and the diff reads exactly those. Where git's own pairing of
the whole commit would differ from the narrowed one (`diff.renameLimit`, the similarity threshold, a second file as like
the old path as the first), the reply is not affected, because nothing is paired. A request that no list would produce,
for two files that are not a rename, is answered with the diff of those two files; that was not measured against a list.

**Under `GIT_LITERAL_PATHSPECS`** git reads no magic word, so no exclusion exists. A request whose path, or old path, is
a folder on either side of the diff is refused (`FailureKind.BadRequest`: *`<path>` is a folder on one side of the diff,
and GIT_LITERAL_PATHSPECS leaves no way to read the file apart from it.*), so a reply never holds another file's lines.
A path another path of the request lies below is not counted, as above. Which side holds a folder is read by `git
cat-file -t <side>:<path>`, which printed `tree` or `blob` under that variable (the task's critic, 2026-11-29); for the
working tree, where git names no object, by `git cat-file -t :0:<path>` failing and `lstat` finding a folder
(`holdsFolder`, `src/adapters/git-file-diff.ts`; the stage is named as above). A submodule is a `commit` there and is no folder. This
costs `git cat-file` processes only where the variable is set (*Git processes per request*). A pair one of whose paths lies
below the other is not read by pathspecs, so this setting changes nothing for it: it is read as two blobs under every
setting (above), asks the kind of its old path once whatever the setting, and is answered as under none. At `35b396e`
it asked the kind of each path on each side under this setting (6 processes); it now starts 3 for a commit's pair.

`git-file-diff-nesting.spec.ts` builds one scratch repository and holds, under no setting, `GIT_GLOB_PATHSPECS=1`,
`GIT_NOGLOB_PATHSPECS=1` and `GIT_ICASE_PATHSPECS=1`: the file replaced by a folder answered with its removed line
alone, the folder replaced by the file with its added line alone, the uncommitted changes of a file replaced by a staged
folder with the removed line alone, a file named `br[x].txt` replaced by a folder two deep with its removed line alone,
and the two renames as renames. Under `GIT_LITERAL_PATHSPECS=1` it holds the three replies for `x` and the one for
`br[x].txt` refused with the path named, and the two renames still as renames.

`git-file-diff-siblings.spec.ts` builds its own scratch repository and holds the renames beside other files. Under no
setting, `GIT_GLOB_PATHSPECS=1`, `GIT_NOGLOB_PATHSPECS=1`, `GIT_ICASE_PATHSPECS=1` and `GIT_LITERAL_PATHSPECS=1`: the
move of `x` to `x/a.txt` with `x/0.txt` (a name sorting before `a.txt`) and `x/b.txt` added, the move of `x/a.txt`
to `x` with the two removed, the uncommitted move with `x/b.txt` staged, and the two moves with nothing beside them,
each answered as the rename with no hunk. Under no setting: the move beside 600 files whose names fit no command line,
beside two files each over the byte bound (one of them of one line of no end) and beside `x/A.txt`; and the count of
git processes, 3, and 3 under `GIT_LITERAL_PATHSPECS=1` (FIX-07's counts were 2 and 6). The two cases that fed
`renameSectionFeed` a patch in chunks are gone with the feed.

`git-file-diff-moves.spec.ts` builds five scratch repositories and holds the two shapes of B-06 (the move of `x` to
`x/a.txt` beside `w` moved to `x/b.txt`, and the move of `x/a.txt` to `x` beside `x/b.txt` moved to `y`) as commits and
as staged uncommitted changes, each under no setting, `GIT_GLOB_PATHSPECS=1`, `GIT_NOGLOB_PATHSPECS=1`,
`GIT_ICASE_PATHSPECS=1` and `GIT_LITERAL_PATHSPECS=1`, the hunk asserted line by line; a moved file edited after it was
staged, refused under the five; a new file missing from the index, refused; an old path that is a folder, refused; and
the git processes: 3 for a commit's pair and 4 for the uncommitted changes', and, for the neighbouring rename of
`x/b.txt` to `y`, which no path lies below, 2, and 6 under `GIT_LITERAL_PATHSPECS=1`.

### The user's configuration

`git-file-diff-configuration.spec.ts` builds a repository with a blank context line, two hunks eight lines apart, a
pattern-like name, a `textconv` driver in `.gitattributes`, a submodule and a rename, opens it by its folder `sub`, and
holds, for each setting below, that it changes what a plain `git diff` prints and that every reply of the adapter is
the same with it as without it. The settings are given as a user's own (`GIT_CONFIG_COUNT` and its pairs), with the
system file off and an empty global file:

`diff.external`, `diff.noprefix`, `diff.mnemonicPrefix`, `diff.srcPrefix` with `diff.dstPrefix`, `diff.relative=true`,
`diff.suppressBlankEmpty=true`, `diff.context=0`, `diff.interHunkContext=10`, a `diff.<driver>.textconv`,
`diff.submodule=log`, `color.diff=always`, `color.ui=always`, `diff.renames=false`, and the environment variables
`GIT_LITERAL_PATHSPECS=1`, `GIT_GLOB_PATHSPECS=1` and `GIT_ICASE_PATHSPECS=1`.

What answers each:

- the options of `fileDiffArgs`: `--no-ext-diff` (`diff.external` printed that program's output and no patch),
  `--no-textconv`, `--submodule=short` (with `diff.submodule=log` git printed a `Submodule …` line and no section),
  `-M`, `-U3` and `--inter-hunk-context=0` (with `diff.interHunkContext=10` the two hunks were printed as one);
- the configuration every list carries, `color.diff=never` (`PARSING_CONFIGURATION`) and `diff.relative=false`
  (`CHANGED_FILE_CONFIGURATION`);
- the parser, which reads no path from git's output, so the prefixes do not matter, and reads an empty line inside a
  hunk as an empty context line, which is how `diff.suppressBlankEmpty` prints one;
- the literal pathspecs above, and the folders left out of them.

**Not answered: `GIT_DIFF_OPTS`.** With `GIT_DIFF_OPTS=--unified=10` git printed ten lines of context with `-U3` given
as well, and nothing on the command line was found that it does not outrank; the case holding it reads the two hunks of
eight lines as one of 27. It changes how much context a reply holds, not its shape.

Not measured: `diff.algorithm` and `diff.indentHeuristic`, which choose among equally valid patches, and
`diff.ignoreSubmodules`, which could hide a submodule's section, then answered *no change*.

### First documented releases

Each option and path-magic word passed, read from `Documentation/` of git/git at the `vX.Y.0` tags, raw, as
E04-M01-S16 read the details' (present at the version given and absent at the one before it, or present at the oldest
tag read, v1.6.0). `git-floor.spec.ts` holds each at or below 2.25.

| what | word | first documented | file |
| --- | --- | --- | --- |
| the top level | `--show-toplevel` | v1.7.0 (v1.6.6 absent) | `git-rev-parse.txt` |
| revisions only | `--revs-only` | v1.6.0, earlier not searched | `git-rev-parse.txt` |
| every parent | `<rev>^@` | v1.7.2 (v1.7.1 absent) | `revisions.txt` |
| no external diff | `--no-ext-diff` | v1.6.0, earlier not searched | `diff-options.txt` |
| no textconv | `--no-textconv` | v1.7.7 (v1.7.6 absent) | `diff-options.txt` |
| a submodule's form | `--submodule=short` | v1.6.6 (v1.6.5 absent), `short` named there | `diff-options.txt` |
| context lines | `-U<n>` | v1.6.0, earlier not searched | `diff-options.txt` |
| merging close hunks | `--inter-hunk-context=<lines>` | v1.6.2 (v1.6.1 absent) | `diff-options.txt` |
| a pathspec's long form | `:(<magic words>)` | v1.7.6 (v1.7.5 absent) | `glossary-content.txt` |
| the `literal` word | `literal` | v1.8.5 (v1.8.4 absent) | `glossary-content.txt` |
| the `glob` word | `glob` | v1.8.5 (v1.8.4 absent) | `glossary-content.txt` |
| the `exclude` word | `exclude` | v1.9.0 (v1.8.5 absent) | `glossary-content.txt` |
| an object's kind | `git cat-file -t` | v1.6.0, earlier not searched | `git-cat-file.txt` |
| a quiet diff | `--quiet` | v1.6.0, earlier not searched | `diff-options.txt` |
| two blobs | `git diff <blob> <blob>` | v1.9.0 (v1.8.0 absent; 1.8.1 to 1.8.5 not read) | `git-diff.txt` |
| a revision's file | `<rev>:<path>` | v2.0.0 (v1.7.0 absent; 1.8.0 to 1.9.0 not read) | `revisions.txt` |
| the index's file at a stage | `:<n>:<path>` | v1.5.0, earlier not searched; as `:<n>:<path>` in `revisions.txt` from v1.7.5 (v1.7.3 absent) | `git-rev-parse.txt` at v1.5.0, which has no `revisions.txt`: "a colon, optionally followed by a stage number (0 to 3)" |

`-M`, `--`, `-C`, `-c` and the other words of `baseArgs` are in S16's table already.

## An untracked file

`git diff --no-index` exits 1 for a difference, which `runGit` answers as git's failure, so an untracked file of the
working tree is read from the disk by the adapter. It is read only when `lstat` says it is a file, not a link or a
folder, and when, with every link and junction of it and of the top level resolved, it lies below the top level.
Otherwise the reply is `BadRequest`: *is not in the working tree*, *is not a file of the working tree*, or *leads out of
the repository's working tree*. `git-file-diff-cases.spec.ts` holds the three; the last reads `link/secret.txt` through
a junction to a folder outside the repository, whose content is never read. It is read in 64 KiB pieces, never past
`FILE_DIFF_BYTE_LIMIT`; a longer file is truncated and the line the bound falls in is dropped. A stash's untracked file
is git's, read from its third parent.

**Binary** there is this application's rule: a NUL among the first 8 000 bytes. That is where git 2.56.0 drew the
line for a committed file: a 9 000-byte file with a NUL at byte offset 7 999 was *Binary files … differ*, and one with
it at offset 8 000 was text. A `.gitattributes` entry is not read for an untracked file, so one marked `binary` or
`-diff` is shown as text when it holds no early NUL.

## Carriage returns

An untracked file keeps its returns: `one\r\ntwo\r\nlast` is read as `one\r`, `two\r` and `last`. A tracked working
file is read by git: with `core.autocrlf=true` a file whose blob was `m\n`, changed on the disk to `m\r\nmore\r\n`, read
as the context line `m` and the added line `more`, its returns gone; with `core.autocrlf=false` as `-m`, `+m\r`,
`+more\r`. Both are held by `git-file-diff-cases.spec.ts`. A blob that holds returns keeps them in a commit's diff.

## Outcomes

| what was asked or met | reply |
| --- | --- |
| a value `fileDiffRequestOf` refuses | `BadRequest`, before any git process |
| no repository open, or another opened during the read | `Cancelled`, as `details()` answers |
| git fails (an object the repository does not hold, a tree or a blob, a removed repository) | git's failure, `GitFailed` |
| git prints no section for the file | `BadRequest`: *Git printed no change of \`<path>\` there.* |
| an untracked file of a commit with no third parent | `BadRequest`: *\<hash\> has no third parent, so it holds no untracked file.* |
| a binary file | success, `binary: true`, no hunk |
| a mode change, a rename with no line changed, an empty file added | success, `binary: false`, no hunk |
| a deleted file, an added or untracked file | success, every line removed, or added |
| a file replaced by a folder of its name, or the reverse | success, the file's lines alone; refused under `GIT_LITERAL_PATHSPECS` |
| a renamed file | success, the changed lines with context |
| a file moved into a folder of its name, or out of it, with other files changed beside it | success, the pair's own diff, under every setting; for the uncommitted changes, refused when the new file differs from the index |
| a copied file | the parser reads `copy from` and `copy to` as it reads a rename's header; see below |
| a submodule | success: one hunk, `-Subproject commit <old>` and `+Subproject commit <new>`, git's short form |
| a diff past the bound | success, `truncated: true`, at most the bound's lines, each whole |
| more than one section | the hunks of every section in git's order, see below |

**A copy cannot reach the page.** The list reads with `-M` only: a commit that copied `many.txt` to `manycopy.txt` and
changed `many.txt` was listed as `M many.txt` and `A manycopy.txt` by `git log -1 -m --first-parent --raw -z -M`, and by
`git diff --raw -z -M`, with `diff.renames` unset, `copies` and `copy` alike. So the copy row is held by a parser case
alone (`file-diff.test.ts`).

**A submodule** is shown in git's short form, which `--submodule=short` asks for whatever `diff.submodule` says: what
changed in a gitlink is which commit it names, and those two lines say it. That they need nothing read from the
submodule's own repository is an inference from the form, not a measurement.

**More than one section.** A file that became a link printed two sections, the deletion of the file and the addition of
the link (`git-file-diff-cases.spec.ts`, on a scratch repository). The reply holds their hunks one after the other, in
git's order. The old file's missing line feed is read from the lines that hold old lines, and the new file's from those
that hold new ones: the link's target has no line feed, so `newLacksFinalNewline` is true and `oldLacksFinalNewline`
false, which is what each says of a single section. A file any of whose sections is binary is binary, with no hunk.

## The bound

At most 5 000 lines, made from at most 1 048 576 bytes of git's patch, or of an untracked file, whichever is reached
first. Past either, nothing more is read or kept and the line the bound falls in is dropped; the parser's kept state
does not grow with what is pushed after it (`file-diff.test.ts`). Both numbers are the task's author's choice; the
measurement below did not argue for others.

Measured on a scratch repository whose one file changes all of its 200 000 lines (`line N of the old file` to
`line N of the new, changed, file`), by a script bundling the adapter, five runs each, with the processor load of the
whole machine sampled every 250 ms by the script itself, its own process included. The machine was not free: other
projects' runs held it between 49 and 100 %.

- git wrote 13 377 895 bytes of patch; the parser took 196 608 of them, the line bound's 5 000 lines.
- Request to reply, through `readFileDiff`, git ended at the bound: 1 085, 1 049, 1 032, 815 and 816 ms at 97, 98,
  99, 83 and 86 % load over the read; a second series 642, 587, 825, 954 and 790 ms at 57, 56, 82, 94 and 83 %.
- The diff alone, ended at the bound: 656, 656, 544, 631 and 538 ms; left to finish: 596, 653, 596, 534 and 512 ms,
  at 58 to 90 %. `rev-parse` before it: 155 to 183 ms.
- The reply cloned (`structuredClone`) and written as JSON: 269 110 characters, a stated proxy for its size.

**Git is left to finish**, its output past the bound dropped unread. Ending it saved nothing measurable: git computes
the whole diff before it prints, and ending it on Windows takes a `taskkill` of its own (`endedBy`,
`src/adapters/git-process.ts`). The reply is answered only once git's output has closed, so no git process of the read
is left running: `git-file-diff-bound.spec.ts` holds it from the process table. Ending it was this slice's first
choice and is what the first series above timed.

## Size

`npm run gates:size`, production build, at Base `eb7b83a` and at this slice's head: `repository.cjs` 41 099 → 46 935
bytes, `main.cjs` 13 263 → 13 829, `preload.cjs` 1 456 → 1 516, `renderer.js` 46 639 at both. The budgets of the first
two moved by that growth and no more, `comment-e04-m02-s04` of `scripts/gates/size-budget.json`, which gives each
module's share; the module manifest names the three modules this slice adds to the bundles.
