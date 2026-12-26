# E08-M01-S01 · Snapshot schema version 1

**Milestone:** E08-M01 · Static demo
**Lane:** `feat/e08-m01-s01-snapshot-schema`

Two functions in `src/contracts/`: `snapshotOf` writes a `GraphPage` as a version 1 snapshot
(`docs/INTEGRATION-WEB.md` §2), and `readSnapshot` reads what `JSON.parse` returned back as a page. Nothing in the
application calls them yet; the exporter and the browser build of this milestone will.

## What was built

| module | holds |
| --- | --- |
| `snapshot.ts` | the types, `SNAPSHOT_SCHEMA_VERSION`, the reference kinds' spellings and the rule for `commitUrl` |
| `snapshot-write.ts` | `snapshotOf`; its object's key order is the order of §2, so `JSON.stringify` of it is deterministic |
| `snapshot-check.ts` | the shape of a version 1 value, answering the path of a wrong key |
| `snapshot-read.ts` | `readSnapshot`: the version, the shape, then the columns of the page |

- **The writer refuses what a snapshot cannot hold.** A page with an uncommitted row or a stash has rows and lines
  for them in its layout, so leaving them out would draw a wrong graph. It throws a `RangeError`, as it does for a
  `commitUrl` the reader would refuse.
- **The reader checks before it builds.** The layout's columns are typed arrays, which would silently wrap a value out
  of range, so every range is judged first. The message never spells out a value of unknown depth: only the version,
  and only when it is a number or a string.
- **What a page read back does not have**: e-mail addresses (empty strings), committers (the author stands for them),
  and a working tree beyond HEAD (clean).

- **The round-trip test checks a layout before joining it to a page.** `addPage` sizes its arrays from the last
  segment offset. Under the mutant of `pushSegment` that counts segments downwards, the offsets wrap to about four
  thousand million, and the test's process passed 4 GB in 4 s (measured by this slice's executor on 2026-12-24, the
  mutant applied by hand in a Linux container). With the check it fails a named case at under 0.4 GB.

## What was measured, and how

A throwaway script, not committed, read the newest 1000 commits through the application's git adapter with stashes
off, laid them out with the layout engine, took the working tree as clean, wrote the snapshot, parsed the text, read it
back and compared the layout, the commits, the kept references, the head and `hasMore`, and then the bytes of writing
it again. Run by this slice's executor on 2026-12-24 in a Linux container, on fixtures from `npm run fixtures`.

| repository | commits | widest lane | bytes, minified | round trip |
| --- | --- | --- | --- | --- |
| `chaos` | 1000 | 82 | 741 167 | held |
| `large` | 1000 | 0 | 122 139 | held |
| this checkout, a shallow clone | 785 | 5 | 159 532 | held |

The display name and the generator's text of these runs were placeholders and there was no `commitUrl`, so a real
export differs by those bytes. A shallow clone ends where git says it does: its snapshot is not marked truncated.
