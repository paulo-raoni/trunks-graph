# E04-M02-S07 · A file's text in another encoding, kept for the repository

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S07 a file's text in another
encoding

The diff view's head now has a select labelled `Encoding`. Every text the view draws (the changes, the file at a revision,
the diff with the working file, an untracked file) is decoded with the encoding it shows, and choosing another reads the
same file again. The choice is kept for the repository, beside its height, divider and file view, and every later
request of the view carries it. Git hands a file's bytes over unchanged, so the encoding is the one the file was
written in, and no detection is attempted.

Every measurement below was taken by this slice on 2026-12-04 on the development machine with git 2.56.0.windows.4 and
Node v24.18.0, by `npx vitest run --config vitest.fixtures.config.js src/adapters/text-encoding.spec.ts
src/adapters/git-file-encoding.spec.ts` (scratch repositories the suite builds and removes) and by the end-to-end cases
of `test/e2e/diff-view-encoding.spec.ts` in the project's Electron, unless it names another author.

## What comes from the Marketplace page and what is a choice

- **From the Marketplace page of Git Graph** (the task's author read the listing and its settings list on 2026-12-04, and
  recorded it in the task; this slice did not read the page again): the settings list names a setting *File Encoding*, the
  character set used when a given version of a repository's file is retrieved, with the Diff View as its example, and links
  to a list of the encodings it supports. Its default and its scope (user or per folder) are not stated there. The page's
  Changelog tab did not load through the author's fetch, so it was not read.
- **No label was taken from the reference's interface, which was never observed.** The select's label `Encoding` traces to
  the settings list's *File Encoding*; the wording of each option is this project's own.
- **Choices of this project:** which encodings are offered and their names; where the choice is made (the view's head);
  that it is kept per repository (`MILESTONE.md`'s outcome); that it is kept beside the layout; that Escape on the select
  does not close the view.

## The encodings, and the property they rest on

`src/contracts/file-encoding.ts` holds `FileEncoding`, eight WHATWG labels in the order the select lists them: `utf-8` (the
default), `windows-1252`, `windows-1250`, `windows-1251`, `shift_jis`, `gb18030`, `big5` and `euc-kr`. The task's author
chose them as UTF-8, the Windows code pages of the Western, Central European and Cyrillic scripts, and the legacy
encodings of Japanese, Simplified Chinese, Traditional Chinese and Korean.

**The property:** in each, the bytes 0x0A and 0x00 are never part of a multi-byte character. So they decode as
themselves, every line starts on a character boundary, and a line's first byte, being below 0x80, is its ASCII character.
Git's line structure, the parser's prefixes (`diff `, `@@ `, `Binary files `, a hunk line's sign) and its binary rule (a
NUL) read the same after decoding. Bytes below 0x80 are not ASCII everywhere (in `shift_jis` 0x95 0x5C is `表`, `gb18030`
uses 0x30 to 0x39 as a second or fourth byte, `big5` and `euc-kr` use trail bytes in 0x41 to 0x7E), which is why the
property is about 0x0A and 0x00 alone and the first byte of a line.

**Measured here**, by `text-encoding.spec.ts`, *the property the eight encodings are offered for*: for each of the eight,
every two-byte sequence whose first byte is 0x80 or more and whose second is 0x0A or 0x00 (256 sequences), and for
`gb18030` also every lead byte (0x81 to 0xFE), digit and 0x0A or 0x00, and every lead byte, digit, lead byte and 0x0A or
0x00 (320 040 sequences more), decoded through the converter: the last byte out is the line feed or the NUL, in every
case. The same unit holds the set to this list, and a planted `utf-16le` fails it (the audit has the probe).

**Not offered, and why.** UTF-16 and UTF-32: git calls such a file binary (the task's author ran `git diff` of a UTF-16LE
file on 2026-12-04 and it printed `Binary files ... differ`), and a UTF-16 unit holds 0x0A as half of a character, so the
property fails. `iso-8859-1`: the platform answers `windows-1252` for it (the task's author's measurement under Node 24.18.0
and the project's Electron run as Node), so it would be one decoder under two names. A further encoding is one line in
`FILE_ENCODINGS` once the property is checked for it; the decoders the platform accepts are not a list this project
holds.

## The request and the kept layout

- `FileDiffRequest` gains a required `encoding: FileEncoding`. `fileDiffRequestOf` accepts it only as one of the eight (a
  missing one is a refusal, not a default: the page always sends one) and answers a new object of six fields.
  `fileDiffRequestFor` takes the encoding as its fourth argument. The main process hands the checked request on whole
  (`src/app/handlers.ts`, `src/app/repository-host.ts`), so nothing under `src/app/` changed.
- `DetailsLayout` gains `encoding`, `DEFAULT_DETAILS_LAYOUT.encoding` is `utf-8`. `keptDetailsLayout` reads a record with
  **no `encoding` field** as `utf-8` and keeps its other three fields, so a record written before this slice keeps its
  height, divider and file view (held by a unit case and by an end-to-end case that writes such a record by hand); a record
  whose `encoding` is present and not one of the eight is refused, as a bad field is.
- **Why the layout, and not a store or a channel of its own.** The record is already one per repository, checked on reading
  and on keeping, answered with the open's page and sent by `reportLayout`, exactly as the file view a view button chose. The
  encoding is the repository's, so it is kept there; no new channel, store or change in `src/app/`.

## Decoding

- `src/adapters/text-encoding.ts` converts bytes of one encoding to UTF-8 bytes as a stream: `TextDecoder(encoding)` with
  `{ stream: true }` for each chunk and a final `decode()` at the end. **For `utf-8` the very chunk it was given is handed
  back** (the same object, not a copy: nothing is allocated for the default, and the identity is testable), so every
  read under the default is byte for byte what it was before. A conversion through `TextDecoder('utf-8')` would strip a
  leading byte-order mark, which `decodeUtf8` keeps (the task's critic's measurement); the end-to-end suite holds that a
  file starting EF BB BF shows U+FEFF under `utf-8`, untracked and at a revision.
- `src/adapters/git-file-diff.ts` converts at each of its four reads (`readMove`, `readPatch`, `readAtRevision`, and the
  untracked file's) and flushes the converter before each `finish*`. The `diff \n` sections it pushes itself are ASCII, which
  every encoding of the eight leaves as it is, so they go to the parser unconverted. `src/core/` is unchanged.
- `readUntracked` and `liesBelow` moved, whole, to `src/adapters/untracked-file.ts`, with the read size and the refusal
  helper they use, because `git-file-diff.ts` had 11 lines of room under the 300-line lint limit and the conversion needs
  more. Nothing else moved and no comment was dropped. The module reads at most `FILE_DIFF_BYTE_LIMIT` bytes of the disk,
  as before.
- **The bounds count UTF-8 bytes, after the conversion.** Measured by the last case of `git-file-encoding.spec.ts`: an
  untracked `windows-1252` file of 2 600 lines of 400 `é` and a line feed (1 042 600 bytes on the disk, under
  `FILE_DIFF_BYTE_LIMIT`) is shown truncated at 1 309 lines, because each line is 801 bytes once converted; read as `utf-8`
  the same file is 2 600 lines and not truncated, because every `é` byte is one byte in and the parser counts the bytes it
  is given. The truncation note's wording is unchanged.
- `createAddedFileParser` calls a file binary when a NUL is among its first 8 000 bytes. After this slice those are the
  converted bytes. A NUL stays a NUL, but 8 000 converted bytes cover fewer characters of a file whose characters grow in
  UTF-8 (an inference from the sizes above; no file was measured whose binary call differs).

## The view

- `src/ui/diff-body.ts`: one native `<select>`, its `title` and accessible name `Encoding`, between the title and the close
  button, one option per encoding in the order above, with the texts `UTF-8`, `Western (Windows 1252)`, `Central European
  (Windows 1250)`, `Cyrillic (Windows 1251)`, `Japanese (Shift JIS)`, `Chinese Simplified (GB 18030)`, `Chinese
  Traditional (Big5)`, `Korean (EUC-KR)`. `begin` takes the encoding the opening reads under and shows it, so the select is
  right whenever the view begins, and a click on another file or a menu entry keeps it.
- `src/ui/diff-open.ts`: every request carries `state.layout.encoding`. The select's `change` reports the layout through
  `reportLayout` (exported from `details-controls.ts`, which `diff-open.ts` can import without a cycle; moving it would have
  made a third module hold the one function) and reads again the file shown, held in a closure inside `listenDiff`, through
  `openDiff`, so the last request wins by its token. `PanelState` does not change.
- **A key on the focused select is the select's** (`isField` of `src/ui/keys.ts`, unchanged): Escape there does not close the
  view, as for every form control. An end-to-end case holds it.
- `renderer.css` has the select's rules alone. A text is drawn by `textContent`, so a line holding `<img ...>` is drawn as
  written; the end-to-end suite holds it under `shift_jis`.

## Sizes

Production build, `npm run gates:size`, 2026-12-04, at Base f1d88b6 (a `git archive` copy with this worktree's
`node_modules` linked) and at the head: main.cjs 14067 to 14397 (+330), repository.cjs 49741 to 50227 (+486), renderer.js
53275 to 54180 (+905), renderer.css 16776 to 16993 (+217), preload.cjs 1516 at both. Each moved budget grew by that
growth and no more; `scripts/gates/size-budget.json` `comment-e04-m02-s07` has the per-module bytes.
