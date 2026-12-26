# E08-M01-S03 · The browser build

**Milestone:** E08-M01 · Static demo
**Lane:** `feat/e08-m01-s03-browser-build`

A folder of static files that draws snapshots in a browser, with the desktop application's renderer over a second
implementation of its bridge. Nothing in it reads a repository.

## Building and looking at it

```
node scripts/web.js --snapshots <folder of .json snapshots> [--out <folder>]
```

The output is `dist-web/` unless `--out` names another. Every address in it is relative, so any static server does,
under any path. Opening `index.html` as a file does not: the page fetches its snapshot, and its policy allows the
page's own origin only. `?open=<name>` chooses a snapshot, and with none the first in name order is used.

The script refuses a folder with no `.json` file, a file whose name is not a snapshot's (lower-case letters, digits,
`.`, `_` and `-`, beginning with a letter or a digit), and a file the page's own reader refuses. It also refuses an
output folder that holds the snapshots given, or holds files and is not an earlier build, because it empties it.
Files of the snapshots folder that do not end in `.json` are left alone.

## What was built

| file | holds |
| --- | --- |
| `src/web/bridge.ts` | the page's first script: the default name put in the address, the header, the bridge on `window` |
| `src/web/snapshot-bridge.ts` | the bridge: opening, details, copying, the options kept while the page lives |
| `src/web/snapshot-source.ts` | fetching and reading one snapshot, and the words for each way it fails |
| `src/web/snapshot-details.ts` | the details of one commit as a snapshot holds them |
| `src/web/names.ts` | the rule for a name, shared with the build, and the address |
| `src/web/header.ts`, `index.html`, `web.css` | the page around the application, and what is absent from it |
| `scripts/web.js` | the build |

The contract gained a third shape of commit details, `SnapshotDetails`, which `src/ui/details-area.ts` tells from
the other two by its `subject`. It draws the hash, the parents, the author's name and time, the subject and the
commit's address. A parent outside the window reads "not in this snapshot", since "None" would be untrue.

## Decisions

- **What a snapshot cannot answer is hidden by a stylesheet, not refused after a click.** `web.css` hides the
  controls and the bridge's `hiddenMenuActions` removes the menu entries, so `src/ui/` has no condition on the
  platform. The panel's controls that change what is read carry the class `graph-options__read` for this.
- **A refused copy is said in the header and answered as done.** The renderer shows a failed copy in place of the
  graph, and this page has no Refresh or Open that would bring the graph back.
- **The browsers are the last two versions of Chrome, Edge, Firefox and Safari**, as esbuild targets
  `chrome158`, `edge158`, `firefox161` and `safari26`, read from `@mdn/browser-compat-data` 8.1.14 on 2026-12-26.
- **`Element.moveBefore` is not supplied.** A lookup of the platform members the two bundles use, against the same
  data, found it the one Safari does not have. It is reached only to move the details area between inline and docked,
  and no control here docks it. A case opens, follows and closes details with the method deleted.
- **Below 720 pixels the Graph Options panel keeps to the window's right edge.** The desktop window cannot be that
  narrow. Seen on 2026-12-26 at 390 by 844: without the rule the panel's left part was outside the window.
- **The size gate weighs this build without its snapshots**, minified, against its own budget and list of modules.
  Each file's budget is its size on 2026-12-26 plus one kibibyte, rounded up, the rule of the first desktop budgets.
  The total is the measured sum plus two kibibytes, rounded up: less than the margins of the files together, so
  that several growing at once are noticed before any one of them. `icon.png` is the desktop's file and budget.

## How it is checked

The bridge's decisions have unit tests in `src/web/`. The end-to-end files `test/e2e/web-*.spec.ts` build the folder,
serve it under a path from a server of their own, and open it in an Electron window with no preload
(`test/e2e/support/web-main.ts`), which refuses and records every request to another host. After every case no such
request was made and the console holds no error, but the one a case expects. Electron's Chromium is the only engine
these cases run. The page was also run by hand on 2026-12-26 in a Chromium 158 outside Electron; Firefox and Safari
have run it nowhere.
