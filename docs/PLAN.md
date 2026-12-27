# Plan

This file is the **map**: the behaviour to reproduce, organised as EPIC > MILESTONE > SLICE (`AGENTS.md`
§3), with the MVP cut marked. It is deliberately the only place the whole tree is written. Scope and boundary
of a slice live **only** in its task file; `docs/plan/E<ee>-<slug>/M<mm>-<slug>/` holds only the item in
flight. Nothing in this file is a specification.

**Status:** **approved** by the owner on 2026-09-11: this plan, the MVP cut, and the three architecture
decision records it rests on, `docs/ADR-0001-stack.md` (the stack),
`docs/ADR-0002-architecture-and-performance.md` (the rings, the data representation and the budgets) and
`docs/ADR-0003-quality-gates-and-ci.md` (the gates, the regression ratchet and the workflow).
`AGENTS.md` §2 applies: inside the MVP, epics and milestones then need no further approval.

## 1 · Sources of the inventory

Everything in §2 comes from the extension's Marketplace page as read on 2026-09-11: its listing, its
Changelog (versions 1.0.0 to 1.30.0, the last, dated 2021-04-05), its settings list and its command list.
Nothing else was opened (`AGENTS.md` §1). Behaviours are written in this repository's own words. Where the
Marketplace names a setting, the setting name is quoted because a user of the extension knows it by that
name; that is the extent of what is quoted.

Two things the Marketplace page gives only in part: default values of settings (the Changelog names a
few), and the exact wording of dialogs and menus. Both are learned by **observing** the extension, which is
installed on the development machine at version 1.30.0, and are recorded in each task file's reference behaviour when the slice is cut.

## 2 · Behaviour inventory, by epic

Each line is one observable behaviour. The tag at the end names the milestone that delivers it. **MVP**
marks the milestones of the MVP cut (§4).

### E01 · The commit graph

The table whose first column is the drawn graph, with Description, Date, Author and Commit columns.

**Loading and content**
- Commits of the selected branches are loaded from the repository in pages: an initial count, then more per
  "Load More Commits" press (`repository.commits.initialLoad`, `loadMore`). The button shows only when more
  exist. → M01 **MVP**
- More commits load automatically when scrolled to the bottom (`loadMoreAutomatically`). → M03
- Local branches, remote branches, tags and remote HEAD symbolic references are shown as labels on their
  commits; each can be switched off (`showRemoteBranches`, `showTags`, `showRemoteHeads`). → M01 **MVP**
  (heads, remotes, tags shown); M02 (toggles, remote heads)
- Commits reachable only from tags are included (`showCommitsOnlyReferencedByTags`). → M02
- Stashes appear as rows, drawn differently from commits, including stashes based on commits of deleted
  branches (`showStashes`). → M02; **the stash rows themselves are taken by E04-M01** (owner's ruling,
  2026-11-02: a stash's details need its row), and `showStashes` stays with M02.
- Uncommitted changes appear as a row at the top when present, counted from the working tree and,
  optionally, untracked files (`showUncommittedChanges`, `showUntrackedFiles`). → M01 **MVP**
- Commit order is date, author-date or topological (`commits.order`), overridable per repository from the
  column-header context menu. → M02
- Only the first parent can be followed (`onlyFollowFirstParent`); commits mentioned only by reflogs can be
  included when showing all branches (`includeCommitsMentionedByReflogs`). → M02
- When showing all branches, a detached HEAD not on any branch (for example mid-rebase) is included. → M01 **MVP**
- Author and committer names respect `.mailmap` when enabled (`useMailmap`). → M02

**Drawing**
- Each commit is a vertex in a lane; edges to parents are drawn in the lane's colour; lanes are assigned so
  branches and intermediate merges read clearly, and lines past the rightmost vertex are not cropped. → M01 **MVP**
- Graph colours and graph style are configurable (`graph.colours`, `graph.style`). → M02
- The commit at HEAD is emphasised, and shown as a hollow circle with a tooltip explaining it. → M02
- Uncommitted changes are drawn either as an open grey circle joined to HEAD by a solid grey line, or as a
  closed circle joined by a dotted line with HEAD drawn open (`graph.uncommittedChanges`). → M02
- Merge commits, and commits that are not ancestors of HEAD, can be muted (`commits.mute.*`). → M02
- Hovering a vertex shows whether the commit is in HEAD and which branches, tags and stashes contain it. → M02
- Rendering stays aligned when the window is zoomed and at high DPI. → M01 **MVP**

**Reference labels**
- Labels carry the branch colour; the checked-out branch's label is emphasised more. → M01 **MVP** (colour);
  M02 (emphasis)
- Alignment: normal, branches left and tags right, or branches aligned to the graph with tags right
  (`referenceLabels.alignment`). → M02
- A local and a remote branch on the same commit with the same name combine into one label with two
  sections (`combineLocalAndRemoteBranchLabels`). → M02

**Columns**
- Date column shows author or commit date (`date.type`) in one of several formats including ISO date-time
  and ISO date (`date.format`). → M01 **MVP** (one default format); M02 (settings)
- Columns are resizable by dragging header dividers; Date, Author and Commit can be shown or hidden from
  the header context menu, with defaults (`defaultColumnVisibility`); narrow views get sensible automatic
  widths. → M02

**Messages**
- Emoji shortcodes, including the gitmoji set, are replaced by emoji; custom mappings can be added
  (`customEmojiShortcodeMappings`). → M04
- A subset of inline Markdown (bold, italic, bold-italic, inline code) renders in messages and tag details,
  and inline code never changes row height (`markdown`). → M04
- Issue references become links according to the repository's issue-linking rule (see E06-M02). → M04
- Author and committer avatars are fetched from GitHub, GitLab or Gravatar, cached, refreshed in the
  background, at high-DPI resolution, and the cache can be cleared (`fetchAvatars`). → M04

**Refresh and navigation**
- The view refreshes automatically when the repository changes while visible; a refresh button shows when a
  refresh is running; a running git action is named while it runs; scroll position is kept across
  refreshes and actions. → M01 **MVP** (manual refresh); M03 (the rest)
- On load the view can scroll to centre on HEAD (`onLoad.scrollToHead`); a shortcut centres on HEAD and
  flashes it; shortcuts jump to the next or previous stash; Up and Down scroll the view; a shortcut
  refreshes. → M03
- Every shortcut is rebindable, or can be set to unassigned (`keyboardShortcut.*`). → M03

Milestones:

| ID | title | outcome |
| --- | --- | --- |
| **E01-M01** | First graph | Open a repository and see its commit graph with refs, uncommitted changes and Load More. **MVP** |
| E01-M02 | Graph fidelity | Every drawing, label, column and ordering option of the inventory. |
| E01-M03 | Live view | Auto-refresh, navigation shortcuts, auto-load, rebindable keys. |
| E01-M04 | Message rendering | Emoji, Markdown subset, issue links, avatars. |
| E01-M05 | Graph in view | Every lane of a wide graph in reach, and a file's diff shown beside the graph with a plain way back. From the owner's use of v0.8.0. |

Slices of **E01-M01**, in dispatch order. Waves 1 and 2 build the ground the rest stands on: the rings and
the frozen contract of `docs/ADR-0002-architecture-and-performance.md`, then the gate pipeline of
`docs/ADR-0003-quality-gates-and-ci.md`. They are single-lane on purpose, because everything after them
depends on both.

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| E01-M01-S01 | scaffold, rings and the frozen contract | 1 | The project with its four rings, the dependency rule enforced mechanically, **every development dependency of the milestone pinned in one lockfile**, the frozen types for commits, refs, layout rows and the IPC bridge, the static gates, and a window that opens. |
| E01-M01-S02 | gate pipeline, the commit store and CI | 2 | The columnar commit store, the first real module of `core`, with its 96-byte budget proved by benchmark; unit and coverage thresholds, StrykerJS with its thresholds, the Playwright harness, the benchmark harness and its baseline mechanism, deterministic fixture repositories generated by script, `npm run gates`, and the single grouped workflow. |
| E01-M01-S03 | git read adapter and the log parser | 3 | Discover git; stream log, refs, status and stash list, parsed incrementally into the store, with the git version floor measured and recorded. |
| E01-M01-S04 | lane layout engine | 3 | The single-pass, incremental lane assignment from the store to layout rows, with unit tests over fixture shapes. |
| E01-M01-S08 | the contract decode API | 3 | Move the pure decoders of `CommitColumns` out of `core` and into `contracts`, where the renderer can reach them. |
| E01-M01-S05 | graph table renderer | 4 | Recycled virtualised rows and the coalesced graph canvas, drawing layout buffers supplied as fixture data, with ref labels and the uncommitted row. |
| E01-M01-S06 | open a repository | 5 | The composition root: open by argument or folder dialog, initial load, Load More, refresh, and the error page when git is missing. |
| E01-M01-S09 | the mutation gate's two clocks | 5 | Choose the test runner's inner timeout and make it coherent with the mutation runner's budget, so the gate stops measuring the machine. |
| E01-M01-S07 | budgets, baselines and render stability | 6 | Measure the assembled application against every budget of ADR-0002, commit the baselines, and settle whether a render is byte-stable enough for golden images on this machine. |
| E01-M01-S10 | fit fifty thousand commits in the memory budget | 6 | Bring the assembled application at 50 000 loaded commits inside the memory budget as decision 6 first stated it (the sum of the working sets), which S07 measured it over, or show by measurement which recorded decision stands in the way. |
| E01-M01-S11 | gate tiers and the budgets gate | 7 | Land the gate scripts of AGENTS.md §11 so that a lane runs the gates its change can move, and the wall-clock budgets run as their own gate on a free machine. |
| E01-M01-S12 | the mutation gate without per-file isolation | 7 | Run the mutation gate without isolating test files from each other, if every mutant keeps its verdict, to bring its hour and a half down. |

Later milestones are sliced when they come in flight.

### E02 · Repositories and the application shell

What the editor provided around the extension, rebuilt as a desktop application.

- Open a repository by choosing a folder, by command-line argument, or from a list of recent repositories;
  the last viewed one opens on start. → M01
- Several repositories can be known at once and switched with a dropdown that has a filter, shows the full
  path as a tooltip, adds path hints when names collide, allows a custom name, and sorts by a configurable
  order (`repositoryDropdownOrder`). → M01
- Repositories in subfolders are discovered to a configurable depth (`maxDepthOfRepoSearch`); submodules
  listed in `.gitmodules` are added automatically; repositories can be added and removed by command, and a
  known sub-repository shown in a file tree opens when clicked. → M01
- The git executable is found like the editor finds it: a configured path (single or a list), portable
  installs, `PATH`; switching the setting to a valid executable takes effect; two distinct error pages
  explain a missing executable or an unloadable repository with actions. → M02
- Every git command run is logged to a log the user can open; a command shows version information and
  copies it. → M02
- Remote operations that ask for credentials prompt the user (askpass). → M02
- A terminal can be opened for the repository, with a configurable shell (`integratedTerminalShell`); it is
  also what interactive rebase runs in. → M02
- Symbolic links in repository paths are resolved; repositories on mapped network drives on Windows work. → M02
- Settings exist for everything the inventory names, at user scope and, where the extension allowed a
  workspace-folder scope, per repository; there is a settings UI; renamed settings keep old values working. → M03
- Themes: light, dark and high contrast, including the text-selection colour. → M03 (a light / dark /
  follow-the-system selector in the bar, remembering the choice, comes first, as E03-M01's first slice: owner's
  ruling of 2026-10-17)

| ID | title | outcome |
| --- | --- | --- |
| E02-M01 | Repository management | Open, remember, switch, discover and remove repositories. |
| E02-M02 | Git executable and diagnostics | Discovery, error pages, command log, version info, askpass, terminal. |
| E02-M03 | Settings and themes | Every setting with scopes and a UI; three themes. |
| E02-M04 | Safe opening | Reading a repository runs no program it names and contacts no network; where git has no switch, the window asks once. |

### E03 · Branch filtering and find

- A Branches dropdown offers Show All, multi-selection of branches, a filter box, and predefined glob
  patterns (`customBranchGlobPatterns`); double-clicking Show All toggles every branch; a branch's context
  menu can select or unselect it; the selection persists per repository. → M01 **MVP** (all but glob
  patterns and the context-menu action, which need E05-M01). The reference extension was observed on
  2026-10-25 opening a reopened repository on Show All; the owner ruled on 2026-10-28 that this application
  keeps the selection per repository all the same, as an improvement over the original (E03-M01-S12).
- A Show Remote Branches checkbox, persisted per repository (`showRemoteBranches`), and per-remote
  visibility from the repository settings (E06-M01). → M01 **MVP** (checkbox; kept by the main process so that
  instances open at once share it, owner's ruling of 2026-10-28)
- Repositories with over a thousand branches or very many tags load; colour codes from `color.branch=always`
  never leak into names; remote svn branches display. → M01 **MVP**
- A Find widget (shortcut, or button on the control bar) matches a phrase against message, date, author,
  hash, branch and tag names; Enter and Shift+Enter move between matches; a mode button also opens the
  Commit Details View on each match. → M02

| ID | title | outcome |
| --- | --- | --- |
| **E03-M01** | Branches dropdown | Show all, select, filter, remote toggle, persistence. **MVP** |
| E03-M02 | Find widget | Phrase search across the loaded commits with navigation. |

E03-M01 is planned in `docs/plan/E03-branch-filtering-and-find/M01-branches-dropdown/MILESTONE.md` (2026-10-23).

### E04 · Commit details, comparison and diff

- Clicking a commit opens the Commit Details View, inline under the row or docked at the bottom
  (`commitDetailsView.location`), optionally auto-centred (`autoCenter`); Escape closes it. → M01 **MVP**
- It shows hash, parents (clickable when loaded), author and committer with both dates when they differ,
  emails, and the full body with leading whitespace preserved. → M01 **MVP**
- Changed files appear as a tree or a list (`fileView.type`), switchable per repository from controls on
  the view; folders with a single child folder compact (`compactFolders`); merge commits show the right
  files; filenames with quotes, non-ASCII and URI separators work; A, M, D, R, U indicators can be shown
  (`enhancedAccessibility`). → M01 **MVP**. Each setting this section names for E04-M01 is built in E04-M01 with
  its alternative values and a control in the view to choose them (owner's ruling, 2026-11-02); the settings UI
  of E02-M03 later takes them over.
- The view's height and divider are draggable and remembered per repository. → M01 **MVP**
- Up and Down move to the adjacent row; Ctrl/Cmd+Up and Down move to the child or parent on the same
  branch; with Shift the alternative branch is followed at forks and merges. → M01 **MVP**
- Per file: copy path, copy relative path, open the current version (following renames), and a file context
  menu holding every file action. → M01 **MVP**
- The uncommitted changes row opens as a details view; a stash's details include its untracked files. → M01 **MVP**
- Clicking a file shows its diff for that commit; a file can be viewed at that revision; the diff with the
  working file can be shown; file contents are decoded with a configurable encoding (`fileEncoding`); a
  directory diff opens in the user's `diff.tool` or `diff.guitool`. → M02
- Ctrl/Cmd-clicking a second commit opens the Commit Comparison View with the changes between the two and
  the same file actions; any commit can be compared with the uncommitted changes. → M03
- Code Review: a button starts and ends a review on a commit or a comparison (not on uncommitted changes);
  unreviewed files are bold and un-bold when viewed; files can be marked reviewed or not from the file
  menu; the last viewed file carries an eye marker; reviews persist across sessions, expire after 90 days of
  inactivity, and can be resumed or ended from commands. → M04
- In the body: URLs open in the browser, commit hashes open that commit's details, author emails and links
  have a copy-URL context menu; signature status shows next to the committer with a tooltip
  (`showSignatureStatus`); emoji, Markdown and issue links render as in the graph. → M05

| ID | title | outcome |
| --- | --- | --- |
| **E04-M01** | Commit Details View | Details and changed files for a commit, stash or the working tree, with keyboard navigation. **MVP** |
| E04-M02 | Diff and file viewer | Diff of a file at a commit, file at revision, working-file diff, encodings, external diff tool. |
| E04-M03 | Commit comparison | Changes between any two commits or against the working tree. |
| E04-M04 | Code review | Reviewed-file tracking that persists. |
| E04-M05 | Rich details | Links, hash links, signature status, rendered messages. |

### E05 · Git actions from the graph

Every action is reached from a right-click context menu on a commit, branch, remote branch, tag, stash or
the uncommitted changes row, or from the control bar.

**Framework**
- Context menus close on the next interaction, use dividers and trailing ellipses for actions that open a
  dialog, and hide actions per a visibility setting (`contextMenuActionsVisibility`). → M01
- Dialogs use custom controls in the app's theme and Escape closes them. → M01
- Enter submits a dialog's primary action, including through CJK input methods; dropdowns scroll; reference
  inputs can substitute spaces with hyphens or underscores (`dialog.general.referenceInputSpaceSubstitution`);
  each dialog's defaults are settings (`dialog.*`); dialogs that act on the current branch name it. → M02
  (moved from M01 by the orchestrator on 2026-12-14: no dialog of M01 has a form or acts on a branch)
- Errors from git show in a dialog; the running action's name is shown; scroll position is kept. → M01
- Read-only actions: copy commit hash and subject, copy branch, tag and stash names and stash hashes; view
  annotated tag details (name, email, date, message, object and commit hashes); create a tar or zip archive
  at a branch or tag. → M01

**Branches**
- Create a branch from a commit or stash, optionally checking it out; a name that already exists offers to
  replace it or choose another. → M02
- Checkout, also by double-clicking a label; checkout and delete are absent from the checked-out branch's
  menu. → M02
- Rename; delete with Force, with a one-click force follow-up when not fully merged, and optionally on the
  remotes that have it. → M02
- Reset the current branch to a commit (soft, mixed, hard). → M02
- Push with Force or Force With Lease, to one or several remotes; the default remote follows
  `remote.pushDefault`, `branch.<name>.remote` and `branch.<name>.pushRemote`, else origin. → M02
- Merge into the current branch from a branch, remote branch or commit, with Squash, No Commit and a choice
  of squash message format; Pull into the current branch with the same options. → M02
- Rebase the current branch onto a branch or commit; interactive rebase runs in a terminal. → M02
- Remote branch: checkout (offering another name, or checking out the existing local branch and pulling,
  when the name exists); delete, silently removing the tracking ref when already gone; fetch into the local
  branch of the same name when it is not checked out, with Force Fetch; merge and pull into current. → M02
- Create a pull request from a branch (configured in E06-M02). → M02

**Commits, tags, stashes, uncommitted changes**
- Commit: checkout (with Always Accept), cherry pick (Record Origin, No Commit), drop when topologically
  possible, merge, revert, reset current branch to. → M03
- Tag: add lightweight or annotated with a message, push to a remote after adding, a hint of the latest tag,
  collision handling; delete, also on a remote; push to a chosen remote or several; commits and tags can be
  signed (`sign.commits`, `sign.tags`). → M03
- Uncommitted changes: stash, reset to HEAD, clean untracked files, open the working tree in the
  application's substitute for the editor's source control view (a terminal, see E02-M02). → M03
- Stash: apply and pop, both with Reinstate Index; drop; create branch from. → M03

| ID | title | outcome |
| --- | --- | --- |
| E05-M01 | Menus, dialogs and read-only actions | The context-menu and dialog framework, copy and view actions, archives. |
| E05-M02 | Branch actions | Every branch and remote-branch action. |
| E05-M03 | Commit, tag, stash and working-tree actions | The rest of the write actions, and signing. |

### E06 · Repository settings and integrations

- A settings widget on the control bar lists remotes and lets the user add, edit, delete, fetch and prune
  them; fetching a remote shows a dialog with prune and prune-tags options (`dialog.fetchRemote.*`); the
  Fetch from Remote(s) button appears when remotes exist and honours `fetchAndPrune` and
  `fetchAndPruneTags`; branches of individual remotes can be hidden. → M01
- Per repository: a custom name, the branches shown on load (checked out, specific, or inherited from
  `onLoad.*`), include reflog commits, follow first parent only, and overrides of show tags, stashes and
  remote branches. → M01
- User name and email, local and global, are shown and editable; values from files pulled in by config
  `include` directives are read; no global config file is required. → M01
- A button opens the application's settings. → M01
- Issue linking: a regex and a URL with capture-group placeholders, usable globally by default with
  per-repository override, with automatic prefill when a common pattern is found in messages. → M02
- Pull request creation: built-in Bitbucket, GitHub and GitLab providers, custom providers by setting
  (`customPullRequestProviders`), and a Create Pull Request action on branch menus. → M02
- The repository configuration can be exported to a file committed in the repository, which others then use
  automatically. → M03

| ID | title | outcome |
| --- | --- | --- |
| E06-M01 | Remotes and repository settings | The settings widget with remotes, per-repository options and user details. |
| E06-M02 | Issue linking and pull requests | Links in messages, and pull request creation. |
| E06-M03 | Shared configuration | Export and automatic use of a committed configuration file. |

### E07 · Packaging and distribution

Standalone-only: the extension had the Marketplace for this.

- Right-clicking a folder in the operating system's file manager offers to open it in the application, which
  opens that folder's repository as if it had been named on the command line (E02-M01). → M01 on Windows, M02
  elsewhere. Asked for by the owner on 2026-11-04; the editor host had no counterpart, so it has no reference
  behaviour to observe.

| ID | title | outcome |
| --- | --- | --- |
| E07-M01 | Windows build | An installer and a portable build with the application's own icon and version. |
| E07-M02 | Other platforms | macOS and Linux builds, if the owner enables them (owner decision 2). |
| E07-M03 | Release on every tag | Every version tag builds the Windows files with its version and publishes them as a release. |

### E08 · Web demo

Standalone-only, like E07: a static web build of the viewer, from `docs/INTEGRATION-WEB.md` §2, §3, §5 and §7.1.
The owner chose "a demo estática" on 2026-12-20 and approved the epic on 2026-12-21.

- A snapshot, schema version 1, describes a window of a repository's history with its lane layout computed, without
  git's e-mail fields and with no file content, the same bytes for the same input. → M01
- An exporter writes a snapshot from a local clone, through the git command line, touching no network. → M01
- A browser build of the viewer reads one or more snapshots in place of git, read-only, fetching nothing but its own
  files, and is published on GitHub Pages with a snapshot of this repository. → M01

| ID | title | outcome |
| --- | --- | --- |
| E08-M01 | Static demo | The project's Pages address draws this repository's graph from a snapshot, with the snapshot format and its exporter. |

### Not reproduced

These items of the inventory are properties of the editor host and have no standalone counterpart. Each has
a substitute named above or is dropped:

- Status bar launch button and command palette entries: the application's menu and shortcuts.
- "View Git Graph" on the source control provider title, and opening to the repository of the active editor
  document: the repository dropdown and recent list.
- Opening the diff or a file in a chosen editor group (`openNewTabEditorGroup`): the application's own
  viewer (E04-M02).
- Retaining the webview context when hidden, the tab icon colour theme, and running inside a web browser or
  Remote Development: not applicable.
- Support for the editor's own `git.path` setting: replaced by the application's git path setting (E02-M02).

## 3 · What every milestone must also satisfy

The inventory above is what the application does. These are properties it must hold while doing it, and they
are not a milestone of their own: **each one is enforced on every slice, by a gate, from the first line of
code.** They are decided in two documents, and this section only says where.

| property | decided in | enforced by |
| --- | --- | --- |
| CPU and memory: the numbers, and the data structures that make them reachable | `docs/ADR-0002-architecture-and-performance.md` §6 | the performance gate, against committed baselines |
| Clean architecture: four rings, dependencies inward only | ADR-0002 §1 | the boundaries gate, mechanically |
| Separation of concerns: no rule in the renderer, none in the adapters | ADR-0002 §1 and §5 | the boundaries gate and code review |
| Clean code, in its checkable part | ADR-0002 §7 | lint, types, the placeholder gate |
| Usual quality gates, plus **mutation testing** | `docs/ADR-0003-quality-gates-and-ci.md` §2 and §3 | fifteen gates behind the tiered scripts of `AGENTS.md` §11 |
| Delivered work does not regress | ADR-0003 §5 | four committed baselines that move in one direction only |
| CI as one expandable line per pull request | ADR-0003 §6 and §7 | a single workflow file, a single required check |

### Gate work deferred past the first milestone

Carried here rather than left in a review file, so it is a planned item with a parent and not a thing someone
remembers. Each is scheduled into the milestone that follows E01-M01 and is not started before it.

| item | why it waits | the measurement it starts from |
| --- | --- | --- |
| **Give `src/ui/` colocated unit tests, and move the two pure suites home.** S05 had to put the renderer's pure tests on the end-to-end runner because the dependency rule had no carve-out for a test file beside the renderer. S06 adds the carve-out; moving the two existing suites is separate work. | The suites work where they are, so nothing is wrong today. What it costs is that they sit outside the unit gate's coverage report and run in the slowest gate instead of the fastest. | Two files, `test/e2e/graph-geometry.spec.ts` and the pure half of `test/e2e/graph-table.spec.ts`, as listed by review round 14. |
| **Taken up as E01-M01-S09, no longer deferred.** Decide the two clocks the mutation gate runs under. The mutation runner's budget is set deliberately; the test runner's inner timeout is the framework's unset default that nobody chose, and it fires first. | Changing either moves every verdict in the report the gate's own clauses are measured against, and that report has to hold still while those clauses are being built. | Detections resting on a clock rather than an assertion were **73, 82, 88 and 100 across four runs of the configured scope on identical source**, against a runner timeout count that sat at 44 to 46 in the same four. The quantity moves with machine load and the single figure of 83 that an earlier draft of this row carried was one draw from that range, not the value. |
| **Taken up as E01-M01-S12, no longer deferred.** Run the unit suite with `isolate: false` under the mutation gate. S09 measured it and did not take it. | It shares one module registry across every test file, so it changes what a test sees; taking it needs evidence that no file depends on another's module state. | S09's measurement, recorded in its slice document: seven concurrent copies of the gate's command in 5.7 s with it against 25–30 s without, about four times the throughput, from which S09 predicted about a quarter of an hour for `gates:mutation`. S12 measured the gate itself at 77.5 minutes with isolation and 35.0 without, back to back, with no other project's run in its minute samples (not `AGENTS.md` §11's measured load). |

### Raised during E01-M01, placement open for the owner

Recorded so none of these is lost. None is scheduled: each either changes the frozen contract, needs the
reference extension observed, or is new product scope, and placing it is the owner's decision
(`AGENTS.md` §2).

- **Read a page at an offset.** `RepositoryReader.readPage` takes no offset, so the *n*th Load More re-reads
  *n + 1* pages (S06). S06's slice document tables four runs of five presses on the 10 000-commit fixture,
  2026-09-19: the fifth press, reading three times the commits of the first, took 420 to 652 ms against 451 to
  551 ms, so no growth was measurable at that size.
- **A `FailureKind` for a defect of the application itself.** Today such a failure is reported as a git
  failure. Adding one changes the frozen contract (S06, review rounds 15 and 16).
- **What Refresh keeps in place.** Refresh keeps the scroll offset in pixels, not the commit at the top
  (FIX-17). Which of the two is right needs the reference extension observed.
- **Open a bare repository.** `git status` refuses to run in one, so opening one fails with git's own words;
  `WorkingTree` cannot say "there is no working tree", and adding that changes the frozen contract (S03).
- **A test for one Open overtaking another.** The guard exists (FIX-14) and is correct by reading; driving
  the ordering reliably needs a fixture whose `git status` is slow (review round 16).

### Carried into E03-M01 from E01-M01's last reviews

Review rounds 21 (2026-10-17, at `021fba6`; items 1 to 20) and 22 (2026-10-17, at `a2abb94`; items 21 to 32)
classed these as **carried** under `AGENTS.md` §7: none is a defect a user of the application meets, a breach of
§1, §9 or §10, or a defect of a gate that protects the product — one that stays green when the thing it guards is
broken, or goes red on an unchanged product. They do not
hold E01-M01's promotion, and **E03-M01's first wave takes them** (the sentence corrections as one task, §7).
Each is stated here in full because the review file is deleted at promotion; the reviewer's own readings are
marked as such.

**Committed sentences the tree contradicts**

1. `perf/baselines.json`: the `unit` of `parseMicrosecondsPerCommit` names `perf/parse.perf.test.ts`; since
   E01-M01-S11 that timing is in `perf/parse.timed.perf.test.ts`, and the gate prints the old name with every
   verdict. (The layout half was corrected by FIX-37, review round 22.)
2. `perf/baselines.json`, `idleResidentRatio.unit`, states as fact that "the operating system trimmed 58.7 MiB of
   working sets"; the S07 slice document labels the same thing an inference.
3. S07 slice document, *Two regimes*: "every wall-clock entry carries a tolerance of 1.5 … and a `ciTolerance` of
   4", while `buildMilliseconds` has 10 and none and `idleCpuPerCent` 8.
4. S07 slice document, *Where each baseline lives*: leaves out `perf/store.perf.test.ts` (`gates:perf`) and
   `perf/store.timed.perf.test.ts` (`gates:budgets`).
5. S07 slice document, first section and *Where each baseline lives*: "every figure … measured on 2026-09-28",
   while four baselines and three sections now carry 2026-10-03 and 2026-10-10 figures by other lanes.
6. S11 slice document: statements that disagree with its own tables (a stretch "with no sample over 75 %" that
   overlaps a run with 19 of 49 samples over 75; a start rule of "under 40" against runs that started at 41.0 and
   40.0; "the five gates after it", which are four; `budgets-git` said to hold stored bytes, where it holds
   process counts and a ratio), and figures stale at `021fba6`.
7. Two accounts of one measurement that disagree: the `budgets-start.spec.ts` header against the S07 document on
   the Refresh range and on the gap between the two Refresh speeds; `budgets-memory.spec.ts` against S07 on how
   often the second GPU process appeared; the `budgets-page.ts` header against S07 on the cold-start counts.
8. `budgets-memory.spec.ts`, the `SETTLE` comment says a case past `capMs` fails instead of reading; by the
   reviewer's reading of the code, a reading just past the cap that meets the rule is accepted, because the rule
   is tested before the cap.
9. S07 slice document, *Five idle minutes*: 187 ms of processor time in 300 s is 0.0623 %, printed as 0.063.
10. `scripts/gates/mutation.js` header: run counts behind by one; an inference about the memory crashes stated
    without the label the S12 document gives it; "`gates:unit` … runs the same suite", which is
    `gates:unit:modules`.
11. `vitest.config.js` header and the S09 document quote the per-mutant command without `--no-isolate`; S09
    says the flag was not taken and predicted a quarter of an hour, where S12 measured 77.5 against 35.0 minutes.
    (This file's deferred-items row was corrected by the orchestrator on 2026-10-23, `b67b360`.)
12. **Done by the orchestrator, 2026-10-18 and 2026-10-23** (`27498c8`, `b67b360`): the stale sentences of
    `AGENTS.md` §11, E01-M01's `MILESTONE.md` *Gates*, `README.md` and this file, and §11's unmeasured "most fix
    lanes", which now carries its count (19 of 24).
13. S12 slice document: "on a free machine" there means no other project's run in minute samples, not §11's
    measured load; "this is the mutant and the load, not the flag" is an inference, unlabelled.

**Not sentences**

14. **Answered by `2621632`:** `AGENTS.md` §2 now lets a task allow tree-identical message rewrites of its own
    lane's commits. Nothing left to take.
15. Nothing checks the end-to-end partition that S11 introduced: a check that the `application` and `budgets`
    projects' case lists are disjoint and together cover `playwright test --list` would hold both together.
16. `regimeOf` in `perf/baselines.ts` reads any value of `CI` other than empty, `0` or `false` as the CI regime;
    undocumented and unpinned by a test.
17. Helpers copied into `perf/layout.timed.perf.test.ts` and `perf/store.timed.perf.test.ts`; equal today by the
    reviewer's reading, and nothing keeps them so.
18. Owed on a free machine: the idle-growth row with a ~3 % planted leak, which FIX-28 read only on a machine its
    own audit calls never free. (The other half is answered: review round 22 read `residentBytesAfterClose` at
    0 bytes in all 14 of its kept memory readings.)
19. The free-machine rule of `AGENTS.md` §11 has no instrument in the repository, so each lane and review builds
    its own sampler, and they have counted different things. A committed sampler that counts everything but the
    reading's own process tree, and a judge of readings against the rule, would make "kept" mean the same thing
    in every round.
20. **Answered by review round 22:** `launchBudgeted` refused one launch of the memory case under load in round
    21; no launch was refused in round 22's 14 free-machine runs.

**From the first continuous-integration run (2026-10-18, run 39157409731 at `27498c8`): gates red on Linux**

These two are defects of gates — red on an unchanged product — and so of `AGENTS.md` §7's blocking class; they
were found after E01-M01's promotion, which a defect never reopens (§8), so **E03-M01's first wave repairs them
before anything else that relies on CI**. Every other job of that run passed: build, unit, end to end,
performance (Node pinned to 24.18.0, the allocation V8 pin), budgets, size.

- **`gates:licences` refuses `lightningcss-linux-x64-gnu@1.33.0` (MPL-2.0)**, the Linux build of a package whose
  Windows build this machine installs instead; the allow-list was only ever met with the Windows one.
- **`gates:mutation` refuses its run on the runner:** "1314 of the 1314 killed mutants' recorded output names no
  failing test", with counts equal to the local runs' (1 314 killed, 36 timeout, 3 survived). By the
  orchestrator's inference — the log does not show a mutant's raw output — the test runner's output on that
  runner is shaped differently from this machine's and the gate's reading of failing tests does not match it.

**From review round 22: sentences**

21. The re-measured layout median is given as 0.611 in `layoutMicrosecondsPerCommit.unit` (printed with every
    verdict), in the S07 slice document and in FIX-37's record; the six kept readings FIX-37 lists give a median
    of 0.605 (0.611 is the fourth of six). No verdict moves.
22. `scripts/gates/mutation-remeasure.js` header says no file of `src/`, `test/`, `perf/` or `scripts/` held any of
    its phrases on 2026-10-17; that file and `mutation.js` hold them. The argument holds for the three folders a
    test run prints frames from; the sentence should name those.
23. `test/e2e/budgets-frames.spec.ts` header: "a run's worst frame held the same work as its median frame, each
    part about twice as long" compresses FIX-37's ranges (script part 1.0 to 4.4 times, rendering 1.5 to 3.6
    times) and states as fact an inference: no instrument counted the work, only timed two parts of it.
24. This section, as first written in `db27be2`, restated §7's blocking class without "or that goes red on an
    unchanged product", called round 21 the last review, and had items 1, 14, 18 and 20 open. Corrected here.

**From review round 22: not sentences**

25. No case holds the index half of the fixture record (FIX-33): with its digest made constant, all 32 cases of
    `test/fixtures/shared-store.test.ts` pass, while a scratch `git rm --cached` showed the half working. An
    index-only damage case would hold it.
26. The adapter store's damage cases share one published copy per shape, so a case's verdict depends on what an
    earlier case did to it. Each case asking for a repository of its own would separate them.
27. Owed: how often the mutation gate's re-measure clause (FIX-36) refuses unchanged source because the second
    run starves too. Not seen in five full runs.
28. Owed, and bearing on `AGENTS.md` §11's numbers: the cold-start cases' readings judged against the other load
    less the virus scanner's share, which rose from about 0 to about 10 % with their launches in round 22; with
    that share taken out, all 18 of its discarded cold-start readings would have been kept (the reviewer's
    reading; that the scanner reacts to the application's launches is the reviewer's inference).
29. The fixture stores published before `ade2dd6` (`…-e2e-shared-…`, 20.8 MB; `…-unit-shared-…`, 3.2 MB, under
    the temporary directory) and every changed copy the new stores leave behind stay on disk; nothing removes
    them.
30. Three reds still unattributed: round 21's two of `gates:unit:fixtures`, and FIX-35's end-to-end case on the
    old store. Owed: whether any recurs.
31. `package.json` `engines` (`>=24.0.0`) admits Node versions under which `gates:perf` refuses to compare, while
    CI is pinned to 24.18.0 (FIX-35).
32. Kills resting on vitest's own per-test clock are not re-measured by the mutation gate's re-measure clause.

### Carried into E04-M01 from E03-M01's reviews

Classed as **carried** under `AGENTS.md` §7 by E03-M01's review round 01 (2026-10-25, at `6cc54f9`); E04-M01's
first wave takes them. Stated in full because review files are deleted at promotion. (Round 01's items 11 to 13,
sentences in the orchestrator's own documents, were corrected in `bd9c65e`.)

1. `scripts/gates/mutation-survivors.json` names the `BRIDGE_GLOBAL_NAME` mutant by line and column, so E03-M01-S01
   shaped `src/contracts/bridge.ts` for the gate (an import on the line where a blank line was, to keep the constant
   on line 14). Any line added above it reddens the gate while the guarantee is unchanged. Key the entry by
   something that survives a moved line, then restore the blank line.
2. **Closed**: E03-M01-S12 raised the budget to 8 192 bytes with its reason, and measured 6 661.
   `main.cjs` was at 5 095 of its 5 120-byte budget (round 01's gate run): 25 bytes for the next lane that adds
   main-process code. Plan the budget question before such a lane, under `AGENTS.md` §11's ratchet.
3. A failed write of the theme choice is reported only on the main process's standard error, so a person who did
   not start the application from a terminal never learns the choice will not be kept. Whether the window should
   say so is the owner's product choice.
4. Every end-to-end suite but `theme.spec.ts` launches on the default user-data directory, so a stored theme choice
   a person leaves there carries into their runs. None reads a colour today (round 01 searched).
5. The window's background following the scheme is held by no check: round 01's mutation of it stayed green in all
   five cases.
6. Owed observations: the title-bar pixels under each choice, and a live change of the operating system's
   preference with System chosen.
7. Owed by the first push the owner asks for: E03-M01-S02's inference that `windows-latest` installs the win32-x64
   binary, and E03-M01-S03's whole guarantee on the runner, with `gates:licences` and `gates:commits` in the
   static job.
8. Two loose sentences of the licences gate: `licences.js` prints "which is not on the allow-list" also for a package
   refused despite an exception under another licence; the allow-list's `comment` does not mention the exceptions.
9. Not measured: how often Stryker's `os.EOL` join splits plain text, `Tests` line included, and whether the
   re-measure clause then always recovers the kill.
10. No check that runs on this machine exercises `scripts/gates/mutation-output.js`: round 01's mutation of it kept
    every local gate green, and only a hand-made coloured replay caught it. A committed coloured fixture replayed by
    a check would hold it.

From E03-M01's review round 02 (2026-10-25, at `bcfef2e`):

11. `scripts/gates/commits.js`'s range selection is held by no committed check: round 02's mutation of it (removing
    `--no-contains=HEAD`) kept every gate green and would leave each promotion's release merge read by no range. At
    `main`'s tip `f1e3db7` the default range is `v0.0.0..HEAD` and red on that commit's subject, as before
    E03-M01-S07; a CI run on `main` before the next promotion would show it.
12. `test/fixtures/shared-store.ts`'s "one past the highest" copy numbering is held by no case (round 02's mutation of
    it survived 36 of 36).
13. `test/fixtures/shared-store.test.ts` is at 298 of the 300 lines `max-lines` allows, so the next store case needs
    the file split first.
14. `vitest.fixtures.config.js`'s header says two suites live there; it now also collects `test/e2e-partition.test.ts`.
15. "No number is used twice" (`shared-store.ts` header, the S05 slice document, the last case's comment) overstates
    the code: by round 02's reading, a process that lists the copies after another removed the only copy, and
    before that one publishes the next, builds copy 1 again.
16. Under saturated load the application project's waits run out (round 02 and E03-M01-S07 saw 60 s test timeouts in
    `open-repository.spec.ts` and `graph-table.spec.ts`, and a 10 s `expect` in `stale-load-more.spec.ts`). Whether
    `gates:e2e` needs a load rule of its own or longer limits is the owner's call.
17. `gates:e2e` took 20.0 minutes at 100 % load against round 01's 3.1 minutes; the quick tier's cost on a loaded
    machine is dominated by it.
18. `gates:budgets` had no kept reading in round 02; the last kept one is E03-M01-S05's. Owed on a free machine.
    **Closed** by round 03 (at `4c7ff80`): every case had a kept reading, every kept reading green, across two
    invocations (the round's own record).

From E03-M01's review round 03 (2026-10-25, at `4c7ff80`, verdict PASS):

19. **Closed** by the owner's ruling of 2026-10-27, now `AGENTS.md` §4: a lane is never merged with work owed.
    E03-M01-S06 was merged with its audit `INCOMPLETE` on its three dedicated `npm run gates:mutation` runs, which
    `AGENTS.md` §4 sends to a new executor instead. Round 03 took the runs (0 refusals of unchanged code in 5
    draws). Whether a lane whose only open item is a measurement may be merged with it recorded as owed is the
    owner's to rule, written into §4, or it is not done again.
20. `scripts/gates/mutation-remeasure.js`'s verdicts are held by no committed check: round 03's mutation of
    `pastTheOuterClock` (the starvation guard removed) kept every committed check green and was seen only by an
    uncommitted doctored replay. A committed fixture report replayed by a check would hold them (as item 10 asks
    for `mutation-output.js`).
21. The row-budget case of `test/e2e/graph-table.spec.ts` (line 366) stayed green 5 of 5 with E03-M01-FIX-02's waits
    removed (round 03, 67 % load): no red seen depends on its new poll.
22. `test/e2e/budgets-frames.spec.ts:183/186/190` and `:59` read counts after fixed 300 ms and 100 ms waits. Their
    verdicts are upper bounds, so a regression (a frame per scroll event) can pass when its frame misses the wait.
    Wait on the probe's `registered`/`fired` frame counts instead (round 03 measured 11 of 11 green).
23. The re-measure clause's outer clock is `timeoutMS` alone (120 s), below Stryker's own per-mutant budget
    (1.5 × the dry run + `timeoutMS`): in two of round 03's four draws a re-run went past it (`hash-index.ts` 120:7)
    and counted only through `01fb07d`'s reading.

From E03-M01's review round 04 (2026-10-25, at `e81a68c`, reworded since as `e88e08f` with the identical tree):

24. The sentences that no tag, `HEAD` or `refs/stash` can ride in under a branch's name (`isReadBranch`'s comment in
    `src/adapters/git-commands.ts`, `src/contracts/ipc.ts`, the S09 slice document) are contradicted: round 04
    measured `refs/heads/side...refs/stash` and `refs/heads/side..HEAD` passing the prefix check, and git reading the
    stash's and HEAD's commits. No branch git can create has such a name. Refuse what git's ref-name rules refuse,
    or narrow the sentences; E03-M01-S10 builds names only from the page's refs.
25. `revisionArgs`'s comment says `git-page.spec.ts` holds the default argument list; `git-selection.spec.ts`
    (lines 96–127 at round 04) holds it.
26. The clause of `select` in `src/app/repository-host.ts` that drops a selection overtaken by a later one
    (`open.selectedBy > ticket`) is held by no deciding check: removed, `branch-selection.spec.ts` stayed green
    12 of 12 (round 04).
27. `gates:budgets` owed at E03-M01-S09's head for the memory case's idle and closing verdicts and the four start
    cases: neither S09's lane nor round 04 had a kept reading of them. **Closed by review round 05**, whose full
    run F1 at `d31361f` kept every one of those verdicts green.

From E03-M01's review round 05 (2026-10-28, at `d31361f`):

28. The S07 slice document's table row gives the worst-frame baseline as 7.7 ms (6.9 since E03-M01-FIX-03), and
    *Two regimes* says that verdict is the lowest of ten worst frames (it is the lowest of ten fifth-slowest
    frames). E03-M01-FIX-04's boundary holds both lines; if it corrects them, this item is closed by it. **Closed by
    E03-M01-FIX-04** (review round 06).
29. The fifth-slowest frame verdict cannot see a slowdown of four or fewer frames in every run; FIX-03's commit
    `c6edf89` says "Not a loosening" without that exception; and ADR-0002's "no frame over 16.7 ms" is checked
    literally by no verdict. **The owner ruled on 2026-10-28 that a check of it is wanted, in E04-M01.**
30. The reset of the branch selection when a repository opens is held by no check (round 05's mutation M1).
    E03-M01-S12 replaces the reset with the restored selection and holds that by checks; if it does, this item is
    closed by it.
31. The colour override is held for `PARSING_CONFIGURATION` and the two hand-written argument lists, not for
    `stashArgs`, `statusArgs` or `repositoryProbeArgs` (round 05's mutation M3: `stashArgs` without it kept the
    fixtures suite green).
32. "code-unit order … is also the order git itself lists references in" (`src/contracts/branch-menu.ts`, the S10
    slice document) is contradicted for names mixing supplementary characters with U+E000 to U+FFFF.
33. `perf/refs.perf.test.ts` attributes the `many-refs` fixture to `test/fixtures/generate.ts`; it is built in
    `src/adapters/reference-fixtures.spec-support.ts`.
34. A second instance on the same user-data directory opened with Show Remote Branches checked whatever was stored.
    **Taken by E03-M01-S12** (owner's ruling, 2026-10-28).
35. The plan and E03-M01's goal say the branch selection persists per repository; the observed reference and the
    product did not. **Taken by E03-M01-S12** (owner's ruling, 2026-10-28: keep it per repository). Items 30, 34 and
    35 are **closed by E03-M01-S12** (review round 06: its mutation M1 and the built application).
36. The check mark drawn by `.branches__option[aria-selected='true']::before` becomes part of each checked row's
    accessible name ("✓ main"); `aria-selected` already says it.
37. **Closed** by `AGENTS.md` §11 as amended on 2026-11-02 (a reading under a minute is sampled every two
    seconds or oftener). Short wall-clock readings are judged on samples longer than the reading: the parse benchmark takes about 3 s and
    `AGENTS.md` §11 allows sampling every 5 s.

From E03-M01's review round 06 (2026-10-30, at `f15ad50`):

38. `test/e2e/branch-selection.spec.ts` runs on the default user-data directory and, since E03-M01-S12, writes a
    kept record into the real profile of whoever runs the suite (measured by the reviewer); its header still says
    no control applies a selection.
39. Before a repository's first page, the disabled Show Remote Branches checkbox shows checked whatever is kept
    (measured 14 to 703 ms on a restart by the reviewer), as before E03-M01-S12.
40. **Closed** by `AGENTS.md` §5 as amended on 2026-11-02. `AGENTS.md` §5 does not say whether a fix task may run beside a slice lane; E03-M01-FIX-04 ran beside S12
    from a different base, and only review round 06 gated the two together.

Round 06's C-42 (the scrolled fifth-slowest baseline kept above its re-measured median) is not carried: the
owner ruled on 2026-10-30 to tighten it before v0.2.0, by E03-M01-FIX-05. Its C-45, the orchestrator's
tree-identical reword of 2026-10-25 made before `AGENTS.md` §2 listed one, was ratified by the owner on 2026-10-30.

From E03-M01's review round 07 (2026-11-01, at `02ec06a`):

41. Under a load that slows the renderer more than its processor share shows, the scrolled verdicts read a
    regression smaller: E03-M01-FIX-05 measured its 5 ms-a-frame plant green under a game at 32.7 and 34.0 % other
    load, which `AGENTS.md` §11 counts as a free machine (not reproduced by the reviewer, whose synthetic memory
    load left the plant red). The repair round 07 names is an amendment of §11 that discards a reading whose own
    reference time goes beyond a bound, measured first. **The owner ruled on 2026-11-01 to promote v0.2.0 and take
    it in E04-M01.**
42. `launchBudgeted` (`test/e2e/support/budgets.ts`) adds its five init scripts after `electron.launch` has
    released the application's ready event, so the first window can get four (round 07 read Playwright 1.63.0's
    launcher; not reproduced). FIX-05 saw it once, at a load §11 discards; its rate on a free machine is unmeasured.
    The comment above it draws a conclusion the launcher does not support.

### Carried past E04-M01 from its reviews

Classed as **carried** under `AGENTS.md` §7 by E04-M01's review rounds 01 to 13; round 13, the final review of the
whole sequence (at `6d15fa0`), listed every one still open. Each is an item of the next milestone the owner approves.
The round that raised each is named; its review file held the measurement and is deleted at promotion (§4), so each
line here keeps the finding's substance.

**Taken up by E07-M01's first wave (S01 to S03) on 2026-11-16.** That milestone closes C-27, C-33, C-34, C-41 and
C-53 without a lane. C-40 and C-52 are open owner decision 7 below. `docs/plan/E07-packaging-and-distribution/
M01-windows-build/MILESTONE.md` gives the reason for each.

From rounds 01 to 08:

1. (C-06, round 01) End-to-end temporary homes are left in `%TEMP%`: round 13 counted 95
   `git-graphical-standalone-*` folders there after its runs, 94 before them.
2. (C-09, round 02) A discarded scrolled reading passes the budgets gate, and nothing asserts that a reading was kept.
3. (C-11, round 02) `selection-kept.spec.ts`'s 180 s file timeout and `branches-dropdown.spec.ts`'s 30 s action wait
   run out under saturated load.
4. (C-15, second half, round 02) A details read refused for a reason git did not give is labelled a git failure; round
   13 adds `details:keep-layout`, which refuses a request with `FailureKind.GitFailed`.
5. (C-16, round 03) The theme suite's canvas case fails closed when a repaint is asked for through a timer.
6. (C-17, round 04) A case that ran out can still leave its profile unremovable.
7. (C-20, round 04) At the window's minimum size the bar's last control is clipped.
8. (C-21, round 05) The mutation gate's re-measure verdict on `hash-index.ts` 120:7 still follows the machine's
   memory through the outer clock.
9. (C-22, round 05) The budgets reading's "a test failed" condition is held by no check.
10. (C-23, round 06) What git 2.31 to 2.50 print for the details read of a merge is inferred from documentation, not
    run.
11. (C-24, round 06) No golden or other committed check has a curve crossing another lane's vertical.
12. (C-26, round 07) A branch made on a stash's own commit puts the stash's index and untracked-files commits on the
    page.
13. (C-27, round 07) Commit `d494568`'s subject says "five new surviving mutants" and its body six.
14. (C-30, round 08) Opening a repository that has a stash starts 7 git processes, not 6.
15. (C-31, round 08) The frames reference bound and its printed figure disagree at the grid point.
16. (C-32, round 08) The `unit` text of `gitProcessesPerOpen` is held by review only.
17. (C-33, round 08) E04-M01-FIX-08's audit misstates its subjects' lengths and its record of each budgets case.
18. (C-34, round 08) Commit `7c739c8`'s body breaks a sentence with a blank line.

From rounds 09 to 12:

19. (C-35, round 09) E04-M01-S17's sentences give round 08's git as 2.51.0; it ran 2.56.0.windows.4.
20. (C-36, round 09) Under a branch selection, `--stdin` is given even when no name is read, and git then waits. No
    path a person can take reaches it.
21. (C-37, round 10) The comment at `src/contracts/layout.ts` lines 107 to 113 is untrue beside an open area.
22. (C-38, round 10) Half of the "same moment" ordering rule is held by no case: no fixture has one moment at two
    offsets.
23. (C-39, round 10) Sentences about the unsampled click readings carry no measurement ("busier still").
24. (C-40, round 10) E04-M01-S09's third session replaced its own commit without a task section allowing it. Whether
    `AGENTS.md` should carry a standing allowance is the owner's decision.
25. (C-41, round 11) E04-M01-S10 changed S09's `closeDetails` outside its scope; S09's guarantees were kept.
26. (C-42, round 11) The name `topLevelArguments` escapes the closed list of `git-colour.spec.ts`.
27. (C-43, round 11) Open File follows a junction in the working tree to a file outside the repository; it reveals the
    file and runs nothing.
28. (C-44, round 11) E04-M01-S10's slice document has an empty second-session table, which its audit contradicts.
29. (C-45, round 11) Committed sentences that are untrue or carry no measurement, one task for the round.
30. (C-46, round 11) A failed action's message can land on the pane of the next reply (read from code, not
    reproduced).
31. (C-47, round 12) `git-selection-many.spec.ts`'s 120 s setup timed out under saturated load; alone it passed in
    12.6 s.
32. (C-48, round 12) No case holds that an arrow at an edge, with the details open, leaves the list unscrolled.
33. (C-49, round 12) Committed sentences without their measurement or left uncorrected, in the S10 and S11 slice
    documents, one task for the round.

From round 13, the final review:

34. (C-50) `selection-kept.spec.ts:372`'s 10 s launch wait (`toBeEnabled`) went red once at about 100 % load; green in
    round 13's whole run and 5 of 5 alone. That the wait ran out is an inference.
35. (C-51) The idle case of `details-lines.spec.ts` read 15 frames against 14 at E04-M01-S12's second-session head;
    green since. That FIX-12's cause explains it is an inference.
36. (C-52) E04-M01-FIX-11's first session replaced its own commit with a different tree (`git reset --soft`) without a
    task section allowing it; as item 24.
37. (C-53) A grown inline details area can put its own drag handle below the window (round 13 measured a 730-pixel
    area whose foot sat at 868 in an 820-pixel window); the handle is reached by scrolling. Whether to clamp from the
    row's place is a plan decision.
38. (C-54) Dragging the docked panel's top edge up lowers the one kept height when it is above the docked room (round
    13 measured 730 kept, a 100-pixel upward drag docked, 682 kept afterwards). It follows from one height for both
    places; a plan decision.
39. (C-55) Four of E04-M01-S12's guarantees are held by no case: the docked height when the window shrinks; at most one
    redraw a frame across a drag spanning frames; the docked, Auto Center On readings beyond the centred row; docked
    rows equal to their closed tops.
40. (C-56) The process-count case of `file-actions.spec.ts` can miss a process an action starts after it has answered
    (round 13's probe read red 2 of 3).
41. (C-57) E04-M01-FIX-12's wait names the loading note by a literal copy; if the note changes, the case can go red on
    an unchanged product.
42. (C-58) Committed sentences to correct, one task: the S12 slice document's Options menu "cut off by the window's
    foot" (9 openings stayed inside the window, and the menu is clamped) and its unmeasured hit-test claim;
    `size-budget.json`'s `comment-e04-m01-s12` sizes (the head reads 11 192 and 43 884); the test title "is the pointer
    is share" in `details-layout.test.ts`.

### Carried past E07-M01 from its reviews

Classed as **carried** under `AGENTS.md` §7 by E07-M01's review rounds 01 to 06; round 06, the final review of the
whole sequence (at `25afbc2`), listed every one still open. Each is an item of the next milestone the owner approves.
Numbers are E07-M01's own (C-01 and up), not those of the list above. The review files are deleted at promotion (§4),
so each line keeps the finding's substance.

The slice dropped from the milestone, with the owner's approval on 2026-11-22:

1. (E07-M01-S07, C-26) Branch labels as the reference shows them: over a branch name in the graph the pointer is the
   text cursor where a hand is expected, and the names are drawn inside dotted boxes. The slice observes the reference
   extension first, which its executor could not do: the editor ran as administrator and the screen-control tool
   could neither see nor drive it.

Gates, measurements and the machine:

2. (C-07) The cold start to a first page of 300 read 1 469 ms against its 1 500 ms budget on a free machine; it has
   been read only on a loaded machine since.
3. (C-10) Under this machine's usual load the paired verdict does not see a regression of 100 to 200 ms in an open or
   a start: five readings spread 300 to 600 ms. For the owner.
4. (C-13) The absolute wall-clock limits read red in both trees on a loaded machine; they are unread on a free or
   reference machine since the paired rule.
5. (C-33) The empty-repository cold start may cost 0.1 to 0.2 s against `v0.3.0`: green in round 06's paired series,
   but the head read slower in nine of ten series on record. An inference. Where to look first: the renderer's growth
   since `v0.3.0` and the per-run `AsyncLocalStorage` scope in `src/adapters/git-process.ts`.
6. (C-09) E07-M01-S04's paired series left out one budgets case.
7. (C-11) The memory case's paired verdicts are unproven on six of its seven verdicts.
8. (C-08) E07-M01-S04 moved the `main.cjs` size budget outward without an allowance, and its comment's arithmetic is
   wrong (12 570 + 1 024 = 13 594, which rounds up to 14 336). To be ratified with a corrected comment, or undone.
9. (C-21) One end-to-end case (`refresh-control.spec.ts:324`) went red under load in round 03 and has not recurred.
10. (C-23) A failed end-to-end case leaves an empty profile folder in `%TEMP%`.
11. (C-25) The packaging gate's include check reads `${ifNot}` and `${endIf}` lines but not `${if}`: inverting the
    uninstaller's upgrade guard is not seen by it.
12. (C-34) `npm ci` in a fresh worktree leaves Electron without its binary; `node node_modules/electron/install.js`
    repairs it. Why was not established.
13. (C-01) `scripts/gates/mutation-remeasure.js` names E04-M01-S03 for a reading E07-M01-S03 took.

The product:

14. (C-03) Refusals are still labelled `GitFailed` where git did not fail: `refused()` in `src/app/handlers.ts` and
    `src/core/parse/commit-details.ts`.
15. (C-04) The rule that a drag never moves the docked panel's kept height against its own direction is unmeasured
    for a drag that crosses the room from above.
16. (C-19) An open named on the command line, which is how the Explorer entry opens a folder, shows no opening notice
    and cannot be cancelled. For the owner.
17. (C-20) E07-M01-S06's untested and unmeasured edges, the memory the utility process keeps for a cancel among them.
18. (C-30) A cancelled run answers only when the last holder of git's output pipe closes it: a hook still running
    (about 35 s for a sleeping one) delays it. The window answers the person at once.
19. (C-31) `endTree`'s edges, unmeasured: `taskkill` is found on `PATH`, its fallback is untested, and a process id
    may be reused.
20. (C-27) A silent uninstall leaves `%TEMP%\~nsuA.tmp\Un_A.exe` (about 160 kB).
21. (C-17) No one has looked at the Explorer menu as drawn. The verbs are in the real registry, and the command opens
    a folder and a drive's root; clicking the entry was never observed.
22. (C-15) The taskbar button was not looked at; the title bar and the window icon were.
23. (C-18) ADR-0001's reversal trigger is crossed: installed size 385.5 MB, measured by E07-M01-S05 and not
    reproduced. Keeping Electron is the owner's decision.

Sentences, test hygiene and process:

24. (C-02) E07-M01-S02's slice document still says `gates:boundaries` could not be run in its worktree.
25. (C-16) E07-M01-S05's slice document says settings were not carried over when started through Explorer; that was
    the agent's packaged view of `%APPDATA%`, not a defect.
26. (C-28) The comment in `resources/installer.nsh` (line 20) has a tab byte where `\t` of `\trunks-graph-updater`
    was.
27. (C-32, C-37) Long lines in the S06 and S04 slice documents (163, and 122 to 134 characters), and one sentence in
    S04's new section that generalises a measurement to every reading.
28. (C-05) Two of E07-M01-S03's probes stop short of what its task asked.
29. (C-06) E07-M01-S03's item 3 was not reproduced: the first-page waits lost their own limit, but no run showed the
    old wait running out.
30. (C-12, C-24) Four fix lanes (FIX-01 to FIX-04) replaced commits of their own without a task section allowing it;
    FIX-03's replacement had a different tree. Joins owner decision 7.
31. (C-35, C-36) E07-M01-FIX-05 counted total load including its own processes, and ran `gates:static` where its task
    named `quick` and paired budgets, without listing it as a deviation. No exposure: round 06 ran every gate.
32. The builds name GitHub, Inc. as their company and copyright. `package.json` names no author, and the Electron
    executable they are built from carries "GitHub, Inc." in both fields (the orchestrator read it from
    `node_modules/electron/dist/electron.exe` on 2026-11-25). The owner ruled on 2026-11-26 that the company and
    the publisher read Trunks Graph, and the copyright reads "Copyright © 2026 Paulo Raoni" (`LICENSE` writes "(c)"
    in place of the sign, as E04-M02's review round 01 read).
    This replaces the owner's first answer of 2026-11-25, which named Paulo Raoni in all three.

E04-M02's first wave (S01 to S03) took these items; its slice documents and review rounds 01 to 05 record the work, read
for this list by the orchestrator on 2026-12-04. Repaired: items 7 to 11, 13, 15, 16, 19 and 24 to 29, and 32. Closed
without a repair: 6 (no record names the case), 18 (measured, changed nothing, as its task said) and 31 (closed in
E04-M02's `MILESTONE.md`). Partly repaired, with what stands carried in the next section: 5, 12, 14, 17 and 20. Moved
to E01-M02: 1. Still standing: 2, 3, 4, 21, 22, 23 and 30.

### Carried past E04-M02 from its reviews

Classed as **carried** under `AGENTS.md` §7 by E04-M02's review rounds 01 to 13; round 13, the final review of the
whole sequence (at `55dea37`), listed the 65 still open. Each is an item of the next milestone the owner approves.
Numbers are E04-M02's own (C-01 and up), not those of the lists above. The review files are deleted at promotion (§4),
so each line keeps the finding's substance, in the state the latest round that re-read it left it.

**Each item is now an issue on the hosted repository** (`AGENTS.md` §7, owner's ruling of 2026-12-04, and the owner's
answer of 2026-12-06 to open them): items 1 to 48 are issues #23 to #70, and items 50 to 60 are issues #71 to #81, in
order. Item 49 has no issue: the amendment of `AGENTS.md` of 2026-12-06 repaired it. The issues are where these
findings are tracked from now on; this list is kept as the record of what E04-M02's reviews carried.

The first item, before any other:

1. (C-64) Make the poll of `test/e2e/opening-from-path.spec.ts` (`processesNaming('git.exe', slow)`, line 121) print,
   when it fails, every `git.exe` and `sh.exe` command line it saw and how long each `processesNaming` call took. The
   poll read 0 for its whole 10 000 ms twice in at least 167 runner runs on an unchanged product (run 47050824579 at
   `fd6ac83`, and attempt 1 of run 47329450332 at S11's lane head), and was never reproduced, FIX-11's 120 iterations
   on the runner among them. A gate red on an unchanged product blocks by the letter of §7; rounds 10 and 13 carried it
   because no repair can be watched failing without a cause, and the notice the case guards was seen in the failed run
   before the poll. One red in 159 runs did not exclude a rate of about 3 % (round 10's Poisson bound).

Gates, measurements and the machine:

2. (C-01) The start budget's "painted" is the page's first paint and leaves out Chromium's presentation, while
   ADR-0002 decision 6 is about time to pixels. The presentation added a median of 75 to 218.5 ms a reading at Base
   across rounds 01 to 04, and no verdict holds it: that is how S01's 300 ms later first frame (round 01's B-02) and
   FIX-02's frame reader's blind spot (B-03) stayed green. Whether the budget includes presentation is a question of the
   budget's definition and its ratchet.
3. (C-20) The absolute wall-clock limits: every reading of both trees failed some absolute limit in rounds 01 to 05, one
   free reading (of Base, round 03) met all but the scrolled case's, and since round 06 the budgets ran only in
   continuous integration. Continues E07-M01's C-07 and C-13 (items 2 and 4 above), held for a free or reference
   machine.
4. (C-46) The two cold-start budget cases are unmeasured on the runner: in every review run from round 06 to 13 every
   reading of both trees ended at `budgets-start.spec.ts:120` (`paintedAt` against Chromium's first paint).
5. (C-47) The second series and `timeout-minutes` of `cancel-memory` are untried on a runner. `memory`'s second series
   ran once (round 09's run, 2 h 17 min, inside its limit).
6. (C-42) A figure printed in whole milliseconds has a margin under one unit: `open-answering`'s worst round trip read
   1 in every Base reading (spread 0, margin 0.05), so a head median of 2 reads red and only the second series stands
   between it and a red job. `memory`'s four idle counts are the same shape, where that is the intent. A measurement
   worth taking.
7. (C-27) The paired memory verdict sits near the owner's 5 MiB allowance for the opening notice (TASK-S01, 2026-11-26):
   red by 4.60 MiB in round 02, green by 3.51 in round 03, red by 3.51 against a spread of 3.31 in round 04 (accepted
   under the ruling, with the series without the notice green), green by 2.23 in round 05, the head better in round 06.
   For the owner's eye.
8. (C-63) `memory`'s idle processor time read the head above Base in both series of round 09 (medians 0.068 against
   0.031, then 0.063 against 0.052 per cent of one core) and has since read either way (rounds 10 to 13: below, above,
   below, below at 0.057 against 0.083). That S05 costs anything idle is not established; its idle counts are 0 in both
   trees. Read it again at the next reviewed commit.
9. (C-12) S03 planted the memory case's six regressions together, so no verdict's red is shown to come from its own
   plant (S03's slice document says so).
10. (C-17) The cancel-memory case holds mebibytes, not states: a leak of one first page per cancel is under what it can
    see (S01's measurement). Its bound held in every head reading of rounds 01 to 05.
11. (C-39) The end-to-end gate went red twice at round 05's reviewed commit under another project's mutation run: five
    cases, a different set each run, each a timeout; each passed in four alternating runs of its file within the hour.
    `AGENTS.md` §11's free-machine rule covers the budgets alone, and these timeouts are wall-clock too. For the owner's
    eye, beside C-13.
12. (C-56) The cause of the runner's "element is not visible" on S05's cases was not found. Three lane heads of one
    product failed 7, 1 and 2 of them, each a first click on a file's name; after a two-frame wait before each click
    they passed in every run read since. The cause offered (the rows drawn a frame after the list view is chosen) is an
    inference. Find it on the runner.
13. (C-28) The frame reader's cases read only the window's third document: every launch reloads twice before reading.
    The cold first document is held only by FIX-02's nine scripted launches. Read the first document, or measure that it
    cannot differ.
14. (C-29) `watchedWindow` does not check, after its second reload, that the reader ran before the renderer; a reader
    that ran after it would read frames from mid-way. One assertion (`beforeRenderer`).
15. (C-58) The case that holds each file's notes reads them as text (`wordsOf` reads `.diff__note` by `textContent`):
    with every note hidden, *a click on a changed file draws its diff* stayed green (round 09's M3).
16. (C-59) `showDiff` of `diff-view-closing.spec.ts` dropped its assertion that `.diff__message` is hidden, to stay
    under the 300-line limit: the closing cases no longer hold that a diff was drawn rather than a failure.
17. (C-71) The untracked file's flush is held by no test: with `converter.end()` removed from
    `src/adapters/untracked-file.ts` every suite stays green, and an untracked file ending in half a character loses its
    last line (round 12, by a transient case). Add the case (an untracked `shift_jis` file ending in a lead byte) beside
    the cut-file case of `git-file-encoding.spec.ts`, which reads `'at-revision'` only.
18. (C-09) The signal half of `endTree`'s guard has no case: with the guard reduced to `child.exitCode === null`, all
    19 cases of `git-process-ending.spec.ts` and `git-process.spec.ts` passed (round 01's M2).
19. (C-10) The end-to-end exit handler's stopping of processes is not exercised: with `launchedOn` made a no-op,
    `profile-cleanup.spec.ts` stayed green (round 01's M4). Its removal of folders is exercised.
20. (C-11) Leftover `git-graphical-standalone-*` folders in `%TEMP%` (49 counted in round 05; whose they are is not
    known). No review run left one. Two gaps, neither shown to leak: the `-empty-` repository of the cold-start case is
    removed in the case's `finally`, which a case that runs out never reaches, and is not registered with the exit
    handler; and C-10.
21. (C-18) `stopTree` of `test/e2e/support/profile.ts` runs `taskkill` by bare name, found on `PATH`, the gap S01
    closed in the product.
22. (C-25) A comment line of `resources/installer.nsh` ending in `\` is not read by the include check. Today the build
    catches it: electron-builder 26.18.0 runs `makensis` with `-WX`, NSIS warns (6050), and `gates:packaging` is red.
    The protection rests on the packager's default (`nsis.warningsAsErrors` unset).
23. (C-08) No gate reads the uninstall entry's `Publisher`, nor the executables' `FileDescription` and
    `OriginalFilename`. Round 01 read the application's `FileDescription` as `Trunks Graph`, its `OriginalFilename`
    empty, and the installer's `FileDescription` as `package.json`'s description.
24. (C-48) `budgets-paired/`, the paired script's output folder in the head tree, is not gitignored
    (`git check-ignore -v budgets-paired/x.txt` exits 1, last checked at `f73d43f`).
25. (C-55) A lane worktree whose `node_modules` is not a plain install cannot run `gates:quick`: FIX-10's audit records
    `gates:boundaries` red with 47 violations at Base too, where a plain `npm ci` at the same commit is green (that the
    install caused it is round 08's inference). Rounds 12 and 13 met npm's install-script policy leaving Electron's
    binary uninstalled and copied it from the primary checkout. Joins E07-M01's C-34 (item 12 above). For the
    orchestrator.
26. (C-40) The pathspec exclusion is not measured on git 2.25, the floor: `git-floor.spec.ts` holds only that `glob`
    and `exclude` are documented by then, and no git older than 2.53.0 is installed on the development machine.
27. (C-52) The Branches box's 320-pixel cap is untried: the case's widest entry gives 162, and its roomy layout is made
    by hiding the path, not the layout a person sees.
28. An experiment the owner approved on 2026-11-28 for the milestone after E04-M02: run the end-to-end windows on a separate Windows virtual
    desktop, so they neither cover the person's screen nor take the keyboard's focus. E04-M02-S08 sought the same and
    was dropped on 2026-11-26 because moving the windows risked the frame and pixel cases (a minimised window is not
    painted by Chromium). The experiment first measures whether every frame and pixel case reads the same there;
    that a window on another virtual desktop is painted is not yet measured.

The product:

29. (C-61) A moved file edited after it was staged is refused (C-49, accepted by the owner on 2026-12-02), and the
    diff view shows the refusal in the adapter's words: `` `x/a.txt` has changes that are not staged, which a move is
    not read with. ``, with nothing that says what a person can do. **The owner ruled on 2026-12-03 that the message
    must say what to do**, for instance stage the edit, which the refusal implies: improve it in the next milestone.
30. (C-75) Opening the external diff tool on the checked-out commit lets an edit made in the tool to the right-hand file
    reach the working file: round 13 reproduced it with git 2.56.0.windows.4 and `--no-symlinks` (after the tool exited
    the file held the edit and `git status` showed it modified). It is git's own behaviour, the same for the command
    typed by hand. The application starts the tool from a read-only view, and a person may not expect the working
    folder to change. **The owner ruled on 2026-12-04 that the interface says it**: when the tool opens the
    checked-out commit, a short warning tells the person that an edit to its right-hand side reaches the working file.
31. (C-31) The file-diff read trusts the request to name a file the list holds: through the adapter, `.git/config`
    asked as an untracked file answered the repository's configuration line by line, and a configuration can hold a
    remote's credentials. The page never asks for it, so no person meets it; it is the bridge's exposure to a page that
    misbehaves. **For the owner's eye:** refuse a path under `.git`, or confirm an untracked path against the status.
32. (C-02, C-03) The uninstaller's copy, `Un_A.exe` (about 159 kB) in a `~nsu…tmp` folder of `%TEMP%`, stays after
    an uninstall. NSIS registers it for deletion at the next restart only for an elevated uninstall: round 01 ran one
    with a deny-only Administrators token and nothing was registered. That *Settings > Apps* starts it without those
    rights is an inference. S02 left the file on a decision made in conversation, not in its task file. **For the
    owner:** keep the file, or remove it with a helper process that outlives the uninstaller.
33. (C-04) S02's uninstalls left entries in `PendingFileRenameOperations` under HKLM (94 strings in round 02, six naming
    `Un_A.exe` or its folder); they name files that no longer exist and go at the next restart. Left as found.
34. (C-32) An untracked file the user may not read is answered as `GitFailed` with an `EPERM` message that names an
    absolute path, by the utility process's catch-all (`handle` in `src/app/repository-host.ts`); git did not fail
    (round 04's first context measured it). With `stopped()` and the renderer's `run`, this is what is left of E07-M01's
    C-03 (item 14 above); a failure kind for the application itself is open for the owner.
35. (C-33) A binary untracked file past the byte bound is answered `truncated: true` (2 000 000 bytes with a NUL at
    byte 10); a committed binary file never is. The view has to know which of the two flags to show.
36. (C-30) `literalPathspecsOn` is not git's rule for every value: git 2.56.0 reads `GIT_LITERAL_PATHSPECS` of `1k`,
    `1K` and `2m` as true and `0k` as false, the mirror false for all four. Under those values every tracked read is
    refused, never answered with another file's lines. The sentences were corrected by FIX-06; the code is carried.
37. (C-34) `GIT_DIFF_OPTS` is not overridden: with `--unified=10` set there the context is ten lines whatever `-U3`
    asks (S04's measurement, held by its case). Clearing it needs `runGit`'s environment.
38. (C-37) `fileDiffPathspecs` does not escape `\`: measured on Linux, a file `a\b` replaced by a folder is answered
    with the folder's file merged in. No person meets it while `isRelativeFilePath` refuses a path holding `\`.
39. (C-45) At a 1 024-pixel window the bar leaves the Branches picker its 80-pixel floor, so the box cannot follow its
    entries there (the S10 slice document's table; not re-measured by a review).
40. (C-76) Git's early exits from the external diff tool are not shown: the application says nothing when
    `difftool.<name>.cmd` is not set, or when a path cannot be laid out (`question?.txt` on Windows), and in the second
    case git leaves a `git-difftool.*` folder in the temporary directory (S11's slice document; not retaken by a
    review). Decide whether to read git's first second of standard error.
41. (C-16) `repository:startup` is answered by the main process and asked by nothing in the application; only a probe
    in `test/e2e/open-repository.spec.ts` calls it. Remove it.
42. (C-51) The nested-pair branch of `fileDiffPathspecs` (`src/core/parse/file-diff.ts`) is reached by no caller of the
    product since FIX-08, only by its unit tests, and stays in the mutated scope.

Sentences, test hygiene and process:

43. (C-62) Sentences of S05's slice document its own diff contradicts: *Stacking* puts the list's head at 2 (it is at
    1, `renderer.css`); *Where the view sits* says the opening notice and the files menu were not run against the view
    (the *Stacking* section and `diff-view-over.spec.ts` ran them); *What was looked at* says "a repository the review
    made" (the lane made it); and "failed this lane's cases on four heads" (three lane heads did).
44. (C-41) Two sentences of S09's slice document: "the second series costs about 3 min 30 s of a job" is one case's
    difference (`start-load`); for `memory` a second series is about another series of readings (an inference from
    the same table). And it still calls run 46563992830's head reading of 852 "a defect of the gate, raised and not
    repaired", which `9e2fd1c`'s amendment reads as unmeasured.
45. (C-70) Sentences of S07 that claim more than holds them: `S07-file-encoding.md` line 77 gives the byte-order mark to
    the end-to-end suite (only `src/adapters/git-file-encoding.spec.ts` holds it); `src/adapters/text-encoding.spec.ts`
    lines 9 to 12 and `test/e2e/diff-view-encoding.spec.ts` line 22 give that suite more than its two encodings,
    `windows-1252` and `shift_jis`, show.
46. (C-69, C-72, C-77) Sentences made false by later slices outside their boundaries: `src/app/repository-protocol.ts`
    line 98, "One file's changes" (the arm also carries a file's text and its diff with the working file);
    `S04-reading-a-files-diff.md` line 26, "the request's four fields"; `src/ui/renderer.ts` lines 43 and 44 (the reply
    now carries the encoding too); `S06-file-at-revision.md` line 53, "five fields" (six), and lines 132 to 134 on
    `fileEntries` (a commit's menu now ends with a third group, and the call is in `file-context.ts`); and
    `S05-diff-view.md` lines 134 to 136 with `test/e2e/diff-view-over.spec.ts` lines 13 to 17, "a menu of a file's row
    is 73 pixels tall" and never reaches the view: round 11 measured a modified file's menu of six entries at 136
    pixels. That it reaches the view at the least height is an inference; where it would, the menu takes every hit.
47. (C-53) Three lines FIX-10 wrote in the S04 slice document outside a table are over 120 characters (lines 170, 227
    and 228: 141, 133 and 123), which its audit said were not.
48. (C-54) `objectTypeArgs`'s comment (`src/adapters/git-commands.ts`) says it is used only where every pathspec is
    literal, but `readMove` calls it through `holdsFolder` for every move pair under every setting.
49. (C-43) `AGENTS.md` §11 lets the reviewer mutate "on a pushed probe branch of the review"; §2 forbids the reviewer
    to commit or push. Every round of this milestone mutated locally. For the orchestrator, as a documentation merge after promotion
    (§8 item 6 admits no other `AGENTS.md` change in the promotion).
50. (C-50, C-65) Three more fix lanes replaced unpushed commits of their own without a task section allowing it:
    FIX-08 (`46c2f5c` reworded as `bbc8a97`, same tree), FIX-09 (its first commit amended twice, by its audit) and
    FIX-11 (`7a89ccc`, a 75-character subject, replaced by `6a916bf`, same tree and parent). Each audit said so. Joins
    owner decision 7 and item 30 above.
51. (C-57) S05's executor pushed its five probes to one branch, `…--probe-1`, the last four with `-f`, where §2 has each
    probe pushed under its own `--probe-<n>` and allows a force-push only of the lane branch. The branch was deleted;
    FIX-11's task forbade it in words.
52. (C-78) S11's lane was merged on `gh run rerun --failed` of a red end-to-end job (C-64's shape) with no code change.
    §2 lists no rerun among the executor's actions, and §7 makes a red run a finding. The audit reported the red.
53. (C-68) S06 was marked `COMPLETE` and merged without the evidence its task asked of continuous integration (the
    mutation score and survivors, each budgets case's paired verdict): GitHub's log endpoints answered 502 to its
    executor, and its audit says paired verdicts are "below", where none is. The evidence existed and was green (round
    11 read it from run 47241264832). For the orchestrator, against §4's ruling of 2026-10-27.
54. (C-73) S11 changed `src/ports/index.ts`, outside its **May touch**, for one type re-export it did not need, and its
    audit lists the path as inside the boundary.
55. (C-74) S11 built `--no-symlinks`, which its task's command line did not name, rather than raising it (§6 step 3);
    measured, argued and held by a case, and the product needs it. A task's command line is to be run on the runner's
    git before the task is written.
56. (C-19, C-60, C-67) `npm run gates:quick` was not green as one run at the lane's head in S02, S05 and FIX-11; each
    audit said so, and continuous integration ran every gate green at each head. FIX-11's red was
    `changed-files.spec.ts:119` timing out at 1.0 min on a loaded machine, then passing alone in 43.7 s.
57. (C-13) S03's paired series ran beside its own full gate run and S01's series, and two contexts shared one scratch
    folder. A paired series tolerates load both arms meet; no reading is shown wrong.
58. (C-14) `bb7ee58`'s body says "eight of ten completed" launches (ten were read), a 4 MiB bound (5) and opens
    "cancelled while git reads" (after the read). Corrected by `28141b7`, `21fa19b` and the case's comment; a merged
    body is not rewritten.
59. (C-38) FIX-06's audit says `2297e61`'s body was rewrapped; its replacement's message is byte-identical. Not
    committed.
60. (C-66) FIX-11's audit gives playwright's `expect` timeout as 5 s; `playwright.config.js` sets 10 000 ms. Its
    conclusion holds the more. Not committed.

### What shapes the plan rather than the code

- **`MILESTONE.md` lists the full gate set for every milestone**, so the reviewer runs the same gates at
  every wave and before every promotion (`AGENTS.md` §7).
- **The first two slices of the first milestone build this ground and nothing else.** Retrofitting a
  dependency rule, a columnar store or a mutation threshold onto code that already exists costs several
  times what it costs to start with them.

## 4 · The MVP cut

The smallest set already worth opening on a real repository: see its graph with every branch and ref, choose
which branches, and read any commit's details and changed files.

| order | milestone | tag on promotion |
| --- | --- | --- |
| 1 | E01-M01 First graph | v0.1.0 |
| 2 | E03-M01 Branches dropdown | v0.2.0 |
| 3 | E04-M01 Commit Details View | v0.3.0 |

Everything else waits for the owner's review of the MVP and of the handoff pattern (`docs/KICKOFF.md` §9).
The MVP includes no write action on the repository: the first version a stranger runs cannot damage their
work.

## 5 · Order of the rest, proposed

After the MVP, epics interleave so that each milestone is worth using on its own: E01-M02, E05-M01, E04-M02,
E02-M01, E01-M03, E05-M02, E06-M01, E03-M02, E04-M03, E05-M03, E02-M02, E01-M04, E04-M05, E06-M02,
E04-M04, E02-M03, E06-M03, E07-M01, E07-M02. Each of these needs the owner's approval before its first
task file (`AGENTS.md` §2), and its slices are written then.

**Approved by the owner on 2026-12-21** ("aprova os dois, E01-M05 primeiro"): E01-M05, *Graph in view*, from two defects the
owner met using v0.8.0 on a real work repository, comes first; E08-M01, *Static demo*, follows it.

**Changed by the owner on 2026-12-25:** E02-M04, *Safe opening*, comes before E08-M01, which was already in flight and
was paused until E02-M04 was promoted: "Aprovo o E02-M04".

**Changed by the owner on 2026-12-16:** every epic with a milestone not yet delivered has an issue on the hosted
repository, and each such milestone an issue of its own under it. They are done when time allows, or when a
contributor takes one (`AGENTS.md` §5, *Contributions from outside*).

**Changed by the owner on 2026-11-16:** E07-M01 comes first, before E01-M02. The project goes public as Trunks
Graph, and it should not go public without an installer.

**Changed by the owner on 2026-11-17:** E04-M02, *Diff and file viewer*, comes right after E07-M01, before E01-M02
and before the web epic. Running v0.3.0 on another machine, the owner asked to click a changed file and see its
diff. The owner wants it simple and light: a plain view of what changed, opened and closed one file at a time,
with no heavy processing. The scope beyond that minimum is written when the milestone is planned.

**The owner's notes from the same run, 2026-11-17, each already an item of a milestone:**

| what the owner missed | where it is planned |
| --- | --- |
| Which branch is checked out cannot be seen. | E01-M02: the checked-out branch's label emphasised, HEAD drawn hollow. |
| A local branch cannot be told from one with a remote. | E01-M02: local and remote labels of one name combined into one label of two sections. |
| Whether the remote has changes to pull cannot be seen, and there is no fetch or pull. | E06-M01: Fetch from Remote(s); E05-M02: pull into the current branch. |
| Checkout by clicking a branch. | E05-M02: checkout from the menu and by double-clicking a label. |
| A terminal opened on the repository, to run commands such as a stash. | E02-M02: a terminal for the repository. The owner's default: Git Bash, else PowerShell, else the system's terminal. Stash actions from the graph are E05-M03. |

The application already has a Refresh button, which re-reads the repository; it does not fetch from a remote.

## 6 · The promotion standard

`AGENTS.md` §8 is **confirmed** as it stands: one whole milestone per promotion, an annotated tag
`v0.<minor>.<patch>`, minor bumped per milestone and patch only for an all-fix sequence. Nothing in this plan
needs a smaller unit.

## 7 · Owner decisions that are live now

1. **Target platforms.** Default recorded in ADR-0001: cross-platform code, built and verified on Windows
   only until E07-M02.
2. **The behavioural reference.** Version 1.30.0 is the last release, and it is installed on the development
   machine. Default: 1.30.0, observed there.
3. **The extension's wiki.** The Marketplace page links to a wiki for setting defaults and for the
   context-menu visibility and pull-request provider formats. `AGENTS.md` §1 does not list it. Default:
   stay Marketplace-only and learn those by observation; if the owner allows the wiki, §1 is amended.
4. **Sequence files** committed or ignored becomes live at the first task file. Default: ignored
   (`AGENTS.md` §4).
5. **The shell, under the lightweight requirement.** `docs/ADR-0001-stack.md` Axis 6 answers it with
   numbers: on Windows both candidates render in Chromium, so the difference is a fixed 60 to 100 MB at
   rest and about 150 MB on disk, not something that grows with the repository. Default: **Electron**, with
   the footprint met by ADR-0002's budgets and a written reversal trigger. Choosing Tauri instead is
   cheapest now, before any code exists, and costs two machine-level installs before the first gate can run.
6. **Branch protection.** Making the workflow's `gate` job a required check is a change to the hosted
   repository's settings, which only the owner may authorise (`AGENTS.md` §2). Without it the workflow still
   runs and still reports; it is simply not binding. Default: the workflow ships, and the setting waits for
   the owner.

7. **An executor replacing its own commits.** E04-M01-S09 and E04-M01-FIX-11 each replaced a commit of their own
   lane without a task section allowing it (review findings C-40 and C-52). Whether `AGENTS.md` §2 should allow
   this standing is the owner's decision. Default: no standing allowance, so a task names every rewrite it
   allows.

Decision 4 of `docs/KICKOFF.md` §10, the name, was taken on 2026-11-16: the owner named the project Trunks Graph.
