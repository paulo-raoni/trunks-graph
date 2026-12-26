# E08-M01-S04 · The published demo

**Milestone:** E08-M01 · Static demo
**Lane:** `ci/e08-m01-s04-published-demo`

The demo is the browser build of S03 over a snapshot, written by S02's exporter, of this repository's own history.
Continuous integration builds it, runs that folder in three engines and, on a push of `main`, publishes it on GitHub
Pages.

## Building and looking at it

From a checkout with its whole history, after `npm ci`, with git installed:

```
npm run demo
npx playwright install chromium firefox webkit
npm run gates:demo
```

`npm run demo` writes `dist-web/` in the folder it is run in. The snapshot holds `HEAD`, as a branch named `main`,
and the checkout's tags: no other branch and no remote branch. So a run on any other branch labels that branch's head
`main`, and such a page is never published. A shallow checkout is refused.

To look at the page, serve `dist-web/` with any static server, under any path. Opening `index.html` as a file does not
work. `npm run gates:demo` serves it itself, under `/trunks-graph/`; the second command above is needed only for it,
and it is in none of the gate tiers.

## What runs when

| job | when | what it does |
| --- | --- | --- |
| `demo` | every run of the workflow but a version tag's | `npm run demo`, `npm run gates:demo` over that folder, then uploads that folder as the Pages artifact, kept three days |
| `gate` | as before | needs `demo` with every job it needed already |
| `deploy` | a push of `main` only, after `gate` | publishes the uploaded artifact; it checks nothing out |

- **Every push of `main` publishes the page, a documentation merge included, with no further question.**
- The page changes only after every gate of that run is green.
- A newer push of `main` cancels a run still going, its deploy included.
- A page built before a version tag reaches the hosted repository lacks that tag's label until the next push of
  `main`. On 2026-12-26 the hosted repository held the tags `v0.0.0` to `v0.9.0` and not `v0.10.0`, so the page a
  run built that day had no `v0.10.0` label, while a build from a clone that holds the tag had it.

## The hosted repository

As the task of this slice states it, and not read by this slice: GitHub Pages is on with GitHub Actions as its source,
at `https://paulo-raoni.github.io/trunks-graph/`, and the `github-pages` environment takes deployments from `main`
only. This slice changes no setting.

**`deploy` has not run.** No lane can run it, so it is unproven until the first push of `main` that carries it. A
first deploy should show the `deploy` job green after `gate`, the page's address on the job and in the repository's
`github-pages` environment, and at that address the header "Read-only demo, drawn from a snapshot." over the graph,
with `main` on its newest commit.

## What the cases hold

`test/web/` runs over the built folder in each of the three projects: the page draws as many commits as the snapshot
holds, scrolling reaches the last one, a commit opens with a click and the arrows move from it, its link is its
address on GitHub, a name the folder does not ship is a failure with no graph, and no request goes to another host or
is answered with an error, with no error in the console. One case, not declared on Windows, holds that every file and
folder is open to readers and that there is no link. `test/gates/demo.test.ts` holds what `scripts/demo.js` decides.

## Size and browsers

Measured on the artifact of run 51986692440, built at commit `9cfa943` with 950 commits and the ten tags the hosted
repository held:

| what | bytes |
| --- | --- |
| the folder, the sum of its files | 332 439 |
| of which the snapshot | 191 551 |
| the artifact as uploaded, compressed | 115 619 |

A build of the same commit, from a clone holding the same tags, had the same files byte for byte. The snapshot held no
`@`.

That run's `demo` job ran on `ubuntu-26.04` with the pinned Playwright 1.63.0: its Chromium build 153.0.8010.12, its
Firefox build 155.0 and its WebKit build 26.6, all headless, 15 of 15 cases green. These are Playwright's builds, not
Firefox and Safari as people install them.

## Seen in the page

The same artifact, served under `/trunks-graph/` and looked at in Chromium 153 at 1280 by 800 and at 390 by 844: the
graph, the `main` and tag labels, the details of a commit and its link were there, with no console error. At 390 wide
the Date, Author and Commit columns are cut to a few characters; the page is the desktop application's, and this slice
does not change it.
