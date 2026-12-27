# Web integration contract

**Status:** the snapshot, the exporter and the demo app (§2, §3 and §5) are approved by the owner, on 2026-12-21, and
built by E08-M01. **The component (§4) is a draft**, proposed 2026-11-15. It needs two approvals before any work on it
starts: the owner's, of the epic that builds it, as `AGENTS.md` §2 requires for any work outside the MVP, and that of
the first consumer, the owner's own website, of the contract. Until both are given, it is not built. Tracked in issue
#20. A hosted, live-reading mode is a separate question, tracked in issue #21, and this contract assumes none. §7, on abuse and
load, was added on 2026-11-20. The same day the owner decided to keep the website's use static: snapshots and the
demo app, presented on the website as a demo that points to this repository for download, and no live mode,
because a live mode would load the owner's server.

The requirements below are the website's answers of 2026-11-15, written down here in this project's words. Each
number in it is a **target set by the consumer**, and the slice that delivers each part measures it, in its slice
document.

## 1 · What is delivered

| artefact | what it is | versioned by |
| --- | --- | --- |
| **Snapshot** | One JSON file describing a window of a repository's history, with the lane layout already computed | `schemaVersion`, an integer |
| **Exporter** | A command-line tool that writes a snapshot from a local clone | the package's semver |
| **Component** | `git-graph.js` and `git-graph.css`, a read-only `<git-graph>` custom element that draws a snapshot | the package's semver |
| **Demo app** | A static web build of the full viewer on one snapshot, served at its own host | the package's semver |

The snapshot and the component are pinned independently. A component release states the `schemaVersion` values it
reads.

## 2 · Snapshot, schema version 1

The snapshot is UTF-8 JSON, minified by default. Its keys are short because every byte ships to every visitor.

```
{
  "schemaVersion": 1,
  "generator": "trunks-graph <version>",
  "repository": {
    "name": "<display name>",
    "commitUrl": "https://github.com/<owner>/<repo>/commit/{hash}"   // optional; {hash} is replaced
  },
  "window": { "count": <commits in this file>, "truncated": <true if older commits exist> },
  "head": { "n": "<checked-out branch, or null when detached>", "c": <commit index, or -1 when unborn or outside the window> },
  "authors": [ "<author name>" ],
  "refs": [ { "n": "<name>", "k": "branch|remote|remote-head|tag", "c": <commit index, or -1 for a remote-head outside the window>, "f": <flags, absent when 0> } ],
  "commits": [
    {
      "h": "<full hash>",
      "p": [<parent commit index, or -1 when the parent is outside the window>],
      "a": <index into authors>,
      "t": <author time, Unix seconds>,
      "d": <commit time, Unix seconds, absent when it equals t>,
      "z": <author's offset from UTC in minutes, absent when 0>,
      "w": <committer's offset from UTC in minutes, absent when it equals z, or 0 when z is absent>,
      "s": "<subject>",
      "x": <lane column>,
      "k": <lane colour index>,
      "f": <row flags, absent when 0>,
      "e": [<lane at the row's top>, <lane at its foot>, <colour index>, ...]
    }
  ]
}
```

- `e` holds the lines crossing the commit's row, three numbers to a line, in the order they are drawn. It takes the place
  of the draft's top-level `edges`: it is what the desktop application's renderer reads (`LayoutRows` in
  `src/contracts/layout.ts`), so nothing lays a line out a second time. The flags of a row and of a reference are the
  bits of `RowFlag` and `RefFlag` in `src/contracts/`. Changed on 2026-12-24, before the first slice of E08-M01.
- `authors` lists each name once, in the order it first appears. Two people with one name are one entry, because nothing
  else about them is in the file.
- A reference whose commit is outside the window is not listed, except a `remote-head`, which is listed with `c` -1: the
  renderer learns the names of the remotes from these, and combines the labels inside the window by them.
- `z` and `w` are there because the desktop application spells each date in the offset recorded with it (`dateText` in
  `src/contracts/date-text.ts`). Without them the demo would show another hour, and near midnight another day.
- `commitUrl`, when present, starts with `https://` or `http://` and contains `{hash}`.
- Commits are listed newest first, in the order the desktop application draws them. An index is a position in
  `commits`.
- **The layout is computed by the exporter**, with the same lane layout engine the desktop application uses. The
  component reads it and does no layout of its own.
- **Never in a snapshot:** the e-mail fields git records for an author and a committer, file contents, changed-file
  lists, or anything from the working tree or the stash. A snapshot carries only what the page shows. In an author's
  name, a word with an `@` inside it is cut to the part before the `@`; an address spelled another way (with spaces
  around the `@`, a quoted part before it or a bracketed one after it) is not recognised. A subject, a reference's name
  and the repository's name are written as they are, so one that spells an address puts it in the file.
- **Deterministic:** the same repository state and the same options produce the same bytes, so that regenerating a
  snapshot gives a clean diff.
- The format is frozen when schema version 1 is released, at the promotion of E08-M01. Before then this section may
  change.
- A reader ignores a key it does not know, so a key may be added without raising `schemaVersion` when a reader that
  ignores it still draws a right graph. Any other change raises `schemaVersion`.
- A key that may be absent reads the same when it is written with the value its absence stands for.

**Size target (the consumer's):** at most about 300 KB uncompressed for the default window.

## 3 · Exporter

```
npm run export -- <path to clone> --out <file.json>
    [--max-commits <n>]      default 1000
    [--branches <a,b,...>]   default: every branch
    [--name <display name>] [--commit-url <template>] [--pretty]
```

- It reads a local clone through the git command line and touches no network.
- It runs from a checkout of this repository, after `npm ci`, and adds nothing to the consumer's repository except the
  JSON it writes. Running it through `npx` needs a published package, which the owner has not decided on.

## 4 · Component

```html
<link rel="stylesheet" href="/vendor/git-graph/<x.y.z>/git-graph.css">
<script src="/vendor/git-graph/<x.y.z>/git-graph.js" defer></script>

<git-graph src="/assets/graphs/braziliandev-site.json"
           lang="pt-BR"
           on-commit="details"
           rows="12"></git-graph>
```

| attribute | values | default |
| --- | --- | --- |
| `src` | the URL of a snapshot, same origin | required |
| `lang` | `en`, `pt-BR` | `en` |
| `on-commit` | `details` (opens a panel inline), `link` (follows `repository.commitUrl`), `none` | `details` |
| `rows` | the number of rows shown before it scrolls | all |

- The labels can be replaced through a `strings` property, an object keyed by label, set from script.
- When a commit is chosen, the element fires a `git-graph:select` event with `{ hash }`.

**Hard requirements:**

- **No network.** The component fetches nothing but its `src`: no fonts, no CDN, no telemetry.
- It works under a strict CSP: no `eval`, no `new Function`, and no inline script or style injected at runtime that
  a hash or nonce policy would block.
- It reads its theme from `[data-theme]` on `<html>`, dark by default, and **does not** read
  `prefers-color-scheme`.
- Any animation runs only under `@media (prefers-reduced-motion: no-preference)`.
- Rows are DOM elements with text: subject, author, date and short hash. The graph is drawn on a canvas beside
  them, so screen readers and pages without canvas still read the history. Rows can be reached and chosen from the
  keyboard, and there is no focus trap. Content placed inside the element shows while the script has not run, so
  the page can put a plain list or a link there.
- Browsers: the last two versions of Chrome, Edge, Firefox and Safari.

**Size targets (the consumer's):** JS at most about 60 KB gzipped, CSS at most about 10 KB.

### Public theming surface

Only the names below are public, and they keep their meaning across minor versions. Each `--gg-*` variable falls
back to the consumer's token, and that token falls back to a built-in value, so the component also works on a page
that defines none of them.

| variable | falls back to |
| --- | --- |
| `--gg-bg`, `--gg-bg-raised` | `--bg-1`, `--bg-2` |
| `--gg-border`, `--gg-border-strong` | `--border`, `--border-strong` |
| `--gg-radius`, `--gg-shadow` | `--radius`, `--shadow-card` |
| `--gg-ink`, `--gg-ink-muted`, `--gg-ink-faint` | `--ink-0`, `--ink-1`, `--ink-2` |
| `--gg-focus` | `--focus` |
| `--gg-font-mono` | `--font-mono` |
| `--gg-lane-1` … `--gg-lane-8` | the component's built-in palette, which has its own light and dark sets |

The built-in lane palette has its own light and dark sets. In the dark set, lanes 1 to 3 may follow the consumer's
`--accent`, `--teal` and `--amber`. Those tokens are tuned for a dark background, so the light set does not take
them for granted: the slice that builds the palette checks that every lane stays distinct from the others and from
the light surfaces, and drops any brand token that fails. Lanes are thin structural marks, so this is a check of
how clearly they separate, not a text-contrast ratio. Under a CSP, the fetch of `src` needs `connect-src 'self'`.

The element's parts (`::part(row)`, `::part(details)`, `::part(ref)`) are public too. Any other class name or
internal structure is not.

## 5 · Demo app

A static build of the viewer, the same renderer as the desktop application, reading one or more snapshots in place
of git. It is published on GitHub Pages from this repository, as the project's own live demo. The website can
serve the same files at its own subdomain, as an independent static site that the website links to. Deploying to
the website's server is the owner's step, not this project's.

## 6 · What stays out

- No live reading of a repository from a server, and no provider tokens (issue #21).
- No write action of any kind.
- No private repository ships a snapshot; which repositories are shown publicly is the owner's choice.
- Nothing a visitor does makes the server run git or the exporter (§7).

## 7 · Abuse and load on the website's server

Added 2026-11-20 at the owner's request: an automated client hammering this tool must never be able to overload the
server the website runs on, or make it restart. This section is a proposal under the same two approvals as the rest
of the document. It states requirements; it measures nothing, and every number it leaves open is set by the slice
that builds the part, by measuring on that server.

### 7.1 · Under this contract, a request only ever reads a static file

The exporter runs where the owner runs it, on the owner's machine or in continuous integration, and the snapshot it
writes is published as a file. On the server, every request a visitor or a robot can make is a request for a static
file: a snapshot, the component, or the demo app. No request runs git, the exporter, or any code of this project on
the server. The requirements that keep it so:

- The component and the demo app fetch nothing but their own static files (§4, *No network*). Neither calls an
  endpoint that computes anything on the server.
- The component's files are served under a versioned path (`/vendor/git-graph/<x.y.z>/`) with a long cache lifetime,
  and a snapshot with a validator (`ETag` or `Last-Modified`), so a repeated request costs a cache check.
- A general request-rate limit per address on the server, for every path, is the website's own protection and is
  outside this contract. This section relies on it existing.

### 7.2 · If a live mode is ever built, these are its floor

A live mode, in which a visitor names a repository and the server reads it (issue #21), is out of this contract
(§6). Reading a repository the server has not read before is the heavy action: it clones, runs git and lays out the
graph. An epic that proposes a live mode carries every requirement below, and the owner approves it with them.

1. **A cooldown per address for each heavy action.** One read of a repository the cache does not hold, per address,
   per cooldown period, and a daily cap per address. IPv6 addresses are counted by their `/64` prefix, because one
   client holds the whole prefix. A refused request gets `429 Too Many Requests` with `Retry-After`.
2. **A ceiling for the whole server**, because a robot can rotate addresses and defeat any per-address rule: at most
   a fixed number of heavy actions run at once, a bounded queue holds the next ones, and a request beyond the queue
   is refused at once with `503` and `Retry-After`. This ceiling, not the cooldown, is what protects the server.
3. **Each heavy action is isolated, with hard limits**: memory, processor share, disk for the clone, and wall-clock
   time, enforced by the operating system (a control group, for example a `systemd` scope or a container with
   limits), so that a job past its limit is killed and the server is not. The website and the server's other
   services keep a reserved share that no job can take.
4. **Bounded work per job**: a partial, shallow clone (no file contents, depth limited to the commits shown), a size
   ceiling checked before cloning where the host reports it, and the clone deleted when the job ends.
5. **Only public repositories on hosts in an allow list, over HTTPS.** No other scheme (`file:`, `ssh:`, `git:`), no
   address that resolves to the server's own network or a private range, no credentials.
6. **A cache keyed by repository and head commit.** A request for a repository read within the cache's lifetime is
   served from the cache and is not a heavy action, so the cooldown and the ceiling count only cache misses.
7. **A challenge under pressure.** When the queue or the refusals pass a threshold, a heavy action requires a
   challenge first (a proof of work in the browser, or a CAPTCHA), the website's choice.
8. **An off switch and a record.** The heavy action can be turned off by configuration without a deploy, and every
   refusal, kill and queue overflow is logged with its reason and the address prefix, kept for a bounded time.

The slice that builds a live mode proves each limit by planting the load it guards against, on a copy of the
server, and watching the server stay up (`AGENTS.md` §7).
