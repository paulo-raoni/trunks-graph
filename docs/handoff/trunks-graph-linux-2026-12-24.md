# Trunks Graph on Linux: what works, what breaks, and what E07-M02 would take

**Date:** 2026-12-24. **Commit:** `ed7e4de` (`dev` and `main` were the same commit). **Issues:** #22, #19, #133.
**This is a proposal and a record for the orchestrator.** It plans nothing and changes no product code.

## Summary

- **The application works on Linux.** It installs, builds, opens and draws repositories, and nearly everything tried
  in it works. An AppImage and a `.deb` were built and both start.
- **Two defects should be fixed before any Linux release.** *Create Archive* replaces an existing file without asking
  (D-01), and cancelling a read leaves the programs git started running (D-02). Every Linux user will also see a
  repository path with its first slash moved to the end (D-03).
- **No gate that continuous integration runs on Linux failed here.** `gates:unit:fixtures`, `gates:e2e`,
  `gates:budgets:e2e` and `gates:packaging` are red; today they run on Windows only. Almost all of their failures
  are Windows or timing assumptions in the tests.
- **E07-M02 is about six lanes for Linux.** macOS should be its own milestone: it needs a macOS runner and an owner
  decision about paid signing.
- **Still unproven:** a real desktop. Nothing here ran under GNOME, KDE, Wayland, AppArmor or a graphics card.

## 1 · How it was measured

Ubuntu 24.04 container, x64, 4 cores, 15 GB, no graphics processor, kernel without AppArmor, git 2.43.0. The
application and the tests ran as an ordinary user named `tester`, with Node 24.18.0, npm 11.16.0 and Electron 44.3.0,
under Xvfb, with openbox where a window manager was wanted. Five separate clones were used, so no two runs shared a
`dist/`. Several runs shared the four cores: **durations are indicative only**, unless "idle" is written.

Every statement about macOS is an **inference** from code or documentation. So is every statement about Windows that
does not cite this repository's own documents or a continuous-integration run.

## 2 · Setup on Linux

`docs/SETUP.md` was verified on Windows only. Following it here:

| step | result |
| --- | --- |
| Node 24.18.0 from nodejs.org, checksum compared | works |
| `npm ci` | works, 70 s |
| First fetch of the Electron binary | works, 6 s, once Node was told to use this container's proxy (`NODE_USE_ENV_PROXY=1`). With `@electron/get`'s own proxy switch it crashed in `undici`. This concerns networks behind a proxy, not Linux |
| Electron's shared libraries | none missing here; a minimal Linux may lack GTK, NSS, GBM or ALSA (inference) |
| `npm run build` | works, under 1 s |
| Starting the application | works as an ordinary user, with Chromium's sandbox on |

Missing from the document, for Linux:

1. A Linux section at all: the checks are PowerShell, and the cache path given is Windows' (`~/.cache/electron` here).
2. `openssh-client`, which one test needs to sign a tag, and `xvfb` for a machine without a display.
3. The git the tests need. The application worked with 2.43.0, but three tests assume a newer one (§4).
4. A note that the development build stops with "The SUID sandbox helper binary was found, but is not configured
   correctly" where unprivileged user namespaces are forbidden. Reproduced by forbidding them in a child namespace.
   That a stock Ubuntu 24.04 desktop forbids them is an inference from Ubuntu's documentation.

## 3 · Running the application

Run on this repository, on every generated fixture and on the chaos repository (3000 commits), and looked at.

![The chaos repository on Linux](linux-2026-12-24/graph-chaos.png)

**Against `docs/images/`:** by eye, lanes, curves, colours, label shapes, borders and scrollbars match. The fonts
differ, because the application asks for the system's. The two committed images are out of date on every platform:
they show a *Show Remote Branches* checkbox, no *Graph Options* button and ISO dates.

**What works:**

- Opening by command line, from another folder by relative path, and through the GTK dialog; paths with spaces,
  accents, a trailing slash or a symbolic link; a subfolder; an empty repository.
- Scrolling the chaos repository to its last row; the branches dropdown; commit details; a file's diff; file and
  commit menus; *Graph Options*; arrow keys, Escape, zoom and full screen.
- Copying a path (read back with `xclip`). The clipboard empties when the application exits, which is how X11 behaves
  without a clipboard manager.
- *Theme: System* follows a dark GTK theme at start, and a stand-in desktop portal live.
- Scale 1.5 is sharp. `LANG=pt_BR.UTF-8`, `LANG=C` and an empty `PATH` cause no failure, and a missing git gives a
  clear message.
- Closing the window when idle leaves no process behind. Settings go to `~/.config/Trunks Graph`, and
  `XDG_CONFIG_HOME` is honoured.
- File names with leading dashes, quotes, tabs, line feeds, `:(top)`, or differing only by case diff correctly.

| a file's diff | dark theme |
| --- | --- |
| ![A diff](linux-2026-12-24/file-diff.png) | ![Dark theme](linux-2026-12-24/dark-theme.png) |

## 4 · Gates

| gate | result here | what continuous integration runs it on |
| --- | --- | --- |
| format, lint, boundaries, types (inner, ui, node), contract | pass | Ubuntu |
| build, size, licences, provenance, commits, placeholders | pass; size 222 560 of 223 336 bytes | Ubuntu |
| `unit:modules` | pass, 1478 tests, coverage thresholds met | Windows |
| `unit:fixtures` | **fail**, 5 of 695 | Windows |
| `perf` | pass, 68 tests | Windows |
| `mutation` | **not completed**: stopped after 474 of 4519 mutants with an estimated 1 h 46 min left. Run 51233281428, on Ubuntu at this commit, is green | Ubuntu |
| `e2e` | **fail**, 17 of 349 on an idle machine | Windows |
| `budgets:benchmarks` | pass, one reading on a busy machine | Windows |
| `budgets:e2e` | **fail**, 5 of 7 | Windows |
| `packaging` | **fail**: `spawn wine ENOENT` | Windows |

No test is skipped on Linux in the unmodified suites.

### 4.1 · `unit:fixtures`: five failures, four causes

Each was decided by changing one thing: git 2.48.1, git 2.51.0 built from source, or adding `ssh-keygen`.

| test | class | evidence | fix |
| --- | --- | --- | --- |
| `src/adapters/git-file-diff-configuration.spec.ts:236` | the test assumes a newer git | red on 2.43.0, green on 2.48.1 and 2.51.0: the older git ignores `diff.srcPrefix` | hold the control only on a git that reads the setting |
| `test/fixtures/shared-store.test.ts:179` (two tests) | the test assumes a newer git | the same pattern; 2.43.0 creates an empty `packed-refs` when it deletes a tag. The change is still detected, with another message | accept both messages |
| `src/adapters/git-tag-details.spec.ts:159` | this container | green once `ssh-keygen` exists | name `openssh-client` in `docs/SETUP.md` |
| `test/fixtures/profile.test.ts:86` | Windows assumption in the test | red on every git: it expects a folder in use to be unremovable | hold the case on Windows only |

With git 2.51.0 and `ssh-keygen`, 694 of 695 pass.

### 4.2 · `e2e`: seventeen failures, all from the tests

None of the seventeen is a defect of the application. Thirteen also fail on a loaded machine; four are races that only
an idle, fast machine shows. The one product defect found beside them, D-02, is **not caught** by the suite: its cases
allow a cancelled read 60 seconds.

| group | cases | class | cause | fix, and whether it was tried |
| --- | --- | --- | --- | --- |
| G1 | `golden-graph.spec.ts:111`, `:122`, `theme.spec.ts:395` | Windows assumption (fonts) | the header is 2 or 3 px shorter with this container's fonts, so the picture is taller. The 534 rows both have are byte-identical | with Open Sans as the system font all three pass byte for byte |
| G2 | `budgets-frames.spec.ts:61` | Windows assumption (window frame) | the list is 709 px high instead of 669, so 39 rows against a budget of 37 | size the window by its content: passes |
| G3 | `opening-from-path.spec.ts:116`, `:155`, `:188`; `opening-late-notice.spec.ts:76`; `opening-notice.spec.ts:199`, `:253` | Windows assumption | a helper script written without the execute bit, and processes counted with `powershell.exe` (`support/opening-frames.ts:57`, `:67`; `opening-notice.spec.ts:68`, `:79`) | mode `0o755` and a `/proc` reader: 6 of 6 pass |
| G4 | `details-dropped-and-listed-branches.spec.ts:189` | Windows assumption | a `\\.\pipe\` name (`:82`) | a FIFO: passes |
| G5 | `open-repository.spec.ts:278` | Windows assumption | git cannot be hidden from discovery through the environment, because `/usr/bin/git` is a fixed candidate | make the fixed candidates injectable, or hold it on Windows. With the candidates changed, the product's message is right |
| G6 | `tag-details-keys.spec.ts:133` | race in the test | a 1 px scroll arrives 4 to 10 ms after the menu opens, and closes it | retry the click and the choice together: 10 of 10 |
| G7 | `budgets-git.spec.ts:119`, `:168` | race in the test | the window starts before Playwright's scripts are installed, so the helper reloads and opens twice (`support/budgets.ts:256`) | hold the start until they are: 12 of 12 |
| G8 | `menu-visibility.spec.ts:137` | race in the test | clicks a row that the next page then replaces | wait for the new first row: 6 of 6 |
| G9 | `refresh-control.spec.ts:298` | race in the test | needs *Load More* answered while a *Refresh* runs, but the answer takes 132 to 190 ms against a fixed wait of 150. Red in 4 of 12 idle runs; a second series with timing prints added gave 12 of 12 green, so the rate is not stable | hold both replies explicitly: 20 of 20, and red in 5 of 5 with the guard at `src/ui/renderer.ts:220` broken |

With G1 to G6 applied, a full run gave 345 passed, 1 held back (G5) and 3 failed, all of G7 and G8. **No full run has
been made with every fix together.** G6 to G9 may also appear on a fast Windows machine (inference).

Playwright starts Electron with `--no-sandbox` on Linux by default, so a green `e2e` says nothing about the sandbox.
With `chromiumSandbox: true`, 17 of 17 cases of three files passed.

### 4.3 · `budgets:e2e`

Loading 10 000 commits and the answering case pass. The two memory cases and the cold starts read processes with
`powershell.exe` (`support/budgets.ts:381`); `budgets-cancel-memory.spec.ts:121` also looks for `electron.exe`. With a
`/proc` reader both memory cases pass: 154 MiB private with 50 000 commits, 0.043 % processor when idle, no process
left after closing. The scrolling case discards all its readings here (reference 95th percentile 4.7 to 5.0 ms against
a bound of 4 ms), probably because this machine draws in software (inference).

The two cold starts need G7's fix as well, and then stop at `budgets-start.spec.ts:120` **on a light desktop only**. The
check takes Chromium's `first-paint` for the paint of the first blank page. In the light theme that page is pure white
and Chromium did not record it, so the later paint is compared instead. Changing only that white to `#fefefe` took the
failure from 19 of 30 starts to 0 of 30, and a dark theme gave 0 of 30. Fix: make the comparison only when the blank
page was recorded (`chromium.first < chromium.contentful`). Tried: green in both themes, and red with an early mark
planted. `docs/PLAN.md:869` (C-46) records Windows runs ending at this same line; the same cause is likely (inference).

Private memory is not the same measure on Linux and Windows, so Linux needs baselines of its own. Keep this job on
Windows for now.

### 4.4 · Green, but proving little on Linux

- `src/adapters/git-process-ending.spec.ts:127`, `:138`, `:149` expect an empty `taskkill` list off Windows. That is
  how D-02 stays unseen.
- `test/fixtures/profile.test.ts:67` says it stops a process "with the process under it", but on Linux the process
  under it survives: `stopTree` (`test/e2e/support/profile.ts:48`) ends the child alone. Three orphans were counted.
- **`gates:perf` has a weak reading, and Linux only made it visible.** "Heap bytes laying out a row" reads 1.8 against
  a baseline of 13.512. Older revisions read 13.5 on this same machine, so the platform is not the cause: the value
  falls at `ba4c7c1`, which did not touch `src/core/layout`. The benchmark's child process also loads the parsing code,
  and that change flips the reading. Meanwhile an object allocated on every fourth row passes (9.16, limit 13.65). Fix:
  measure the layout in a child process of its own and **keep** the baseline. Tried: six revisions read 13.48 to 13.55,
  and the planted allocation goes red. `perf/baselines.ts:130` stays silent about such a drop. Windows was not read.

## 5 · Defects

Severity is this report's own. "Tried" means the fix was applied in a scratch clone and the reproduction run again.

### High

**D-01 · Create Archive replaces an existing file without asking.** `src/app/archive-handler.ts:64-76`
Reproduce: put a file `main.tar` in the home folder, choose *Create Archive* on `main`, press *Save*. The file is
replaced. The code asks for the confirmation (`showOverwriteConfirmation`), but Electron's GTK dialog does not show
it: a bare Electron application does the same. Windows is not affected by this cause (inference).
Fix: on Linux, when the chosen path exists, ask with `dialog.showMessageBox`. Tried: *Cancel* keeps the file. Check
for a double question where a desktop portal draws the dialog.

**D-02 · Cancelling a read ends git, but not the programs git started, and the read stays pending until they end.**
`src/adapters/git-process.ts:186-190`, and the `spawn` at `:276`
Reproduce: give git a helper program that sleeps 15 s, start the read through `runGit`, and abort after 1 s. It
settled after 15.0 s. In the application the window clears within 0.3 s, but the helper runs on and the reply arrives
only when it ends. Three separate probes agree. macOS takes the same path (inference).
Fix: off Windows, spawn with `detached: true` and end the group with `process.kill(-pid, 'SIGTERM')`. Tried: settles
within milliseconds of the abort, and nothing survives. Add a later `SIGKILL` (not tried) and a test with a short limit.

### Medium

**D-03 · The header shows `/home/x/repo` as `home/x/repo/`.** `src/ui/renderer.css:96`, `src/ui/shell.ts:304-306`
Reproduce: open any repository. `direction: rtl`, there to keep the end of a long path visible, also moves
punctuation at either end to the other side. The same style also turns `\\server\share\repo` into
`server\share\repo\\` and `C:\repos\c++` into `++C:\repos\c`, so Windows probably shows those (rendered here, not on
Windows).
Fix: put the text in `<bdi dir="ltr">`. Tried on ten kinds of path. `mountShell` then exceeds the 50-line lint limit
by two lines and needs a small helper.

![Above: today. Below: with the fix.](linux-2026-12-24/header-path.png)

**D-04 · Closing or killing the application during a read leaves git running.** `src/app/repository-client.ts:148-152`,
`src/app/main.ts:114-123`
Reproduce: close the window, or `kill -9` the main process, while a read waits on a slow helper. git and the helper
were alive 0.6 s later and ended only when the helper did. A git that is writing output ends by itself.
Fix: have the utility process end its process groups before it exits. D-02's fix makes this one necessary, because a
detached git no longer receives Ctrl+C from the terminal (inference).

**D-05 · A packaged AppImage's environment reaches git.** `src/adapters/git-process.ts:130-138`
Reproduce: put a `git` that prints its environment first in `PATH` and start the AppImage. It receives the AppImage's
`LD_LIBRARY_PATH`, `PATH`, `XDG_DATA_DIRS`, `APPDIR` and others. That this breaks a diff tool is an inference.
Fix: remove them when `APPDIR` is set. Tried. Do the same for the external diff tool's own `spawn`.

**D-06 · A `file://` argument is read as a relative path.** `src/app/startup.ts:24-27`
Reproduce: `trunks-graph file:///home/x/repo` answers that `/usr/file:/home/x/repo` does not exist. The desktop entry
electron-builder writes for an AppImage ends in `%U`, which allows such an argument. GLib passed a plain path for a
local folder, so ordinary use worked. Fix: `fileURLToPath`. Tried.

**D-07 · A git that asks for a password waits on the terminal.** `src/adapters/git-process.ts:130-138`
Reproduce: start the application from a terminal and read a repository whose remote answers 401 for a missing object.
It was still waiting after 5 s; without a terminal it fails at once. Fix: set `GIT_TERMINAL_PROMPT=0`. Tried.

**D-08 · The Date column cuts the time.** `src/contracts/graph-options.ts:183`
Reproduce: open any repository; dates end in `…`. The column leaves 116 px for text, and two sample dates need 118 to
136 px depending on the font. Fix: a default near 156, or measure the text. Not tried.

**D-09 · Open File can open the wrong folder.** `src/app/file-action-handler.ts:119`
Reproduce: on a session with no `org.freedesktop.FileManager1` service, *Open File* opens the folder **above** the
file's, and says nothing if that fails. A bare Electron application does the same. With such a service the call is
right. Fix: call the service, and otherwise open the file's folder ourselves. Not tried.

**D-10 · A backslash in a name.** `src/contracts/file-action.ts:47` and `:126`
Reproduce: a file `b\s.txt` has no diff, no *Open File* and no path copy. A repository in a folder `a\b` gets absolute
paths under `a/b`. The refusal is deliberate and written for Windows. Fix: apply both rules only when the separator is
a backslash. Tried. `src/core/parse/file-diff.ts:183` probably needs to escape it too (not tried).

**D-11 · Names that are not UTF-8 are listed but cannot be used.** `src/core/parse/bytes.ts:32`
Reproduce: a file `l\xe9.txt` answers "Git printed no change", and *With working file* shows an empty diff as if there
were none. Selecting such a branch gives an empty graph with no message. Fix: at least detect the replacement
character and say so. Not tried.

### Low and cosmetic

| id | what happens | where | fix |
| --- | --- | --- | --- |
| D-12 | an archive name typed without an extension is refused after the dialog; GTK adds none | `src/app/archive-handler.ts:93` | add `.tar`, then make D-01's check |
| D-13 | a settings folder that cannot be written ends the application with only "Trace/breakpoint trap" | at start; the line was not located | check the folder and say so |
| D-14 | the default Electron menu ships: Ctrl+R after opening through the dialog loses the repository, developer tools are reachable, Alt+V does nothing | no menu is set in `src/app` | a menu of our own |
| D-15 | the menu bar follows the GTK theme, not the *Theme* choice | `src/app/theme.ts` | document it, or with D-14 |
| D-16 | another user's repository, a folder without permission and a missing folder all say "That folder is not a git repository"; git's text below is right | `src/adapters/git-page.ts:367-370` | separate kinds |
| D-17 | a line feed in the repository's path makes every diff fail | `src/core/parse/file-diff.ts:97-108` | read the object names from the end |
| D-18 | `--` is not understood, so a relative folder beginning with `-` cannot be named | `src/app/startup.ts:25` | honour `--` |
| D-19 | a git ended by a signal is reported as "status null" | `src/adapters/git-process.ts:224` | name the signal |
| D-20 | "Git not found" lists macOS places on Linux, and lacks Linuxbrew and `~/.local/bin`; the version check has no time limit | `src/adapters/git-executable.ts:40` | one list per platform, and a limit |
| D-21 | a relative `TRUNKS_GRAPH_APP_DATA` is ignored in silence | `src/app/main.ts:42` | resolve it |
| D-22 | context menus use Arial, not the interface's font | `src/ui/renderer.css:1290`, `:1328` | `font: inherit` |
| D-23 | with no repository open, the *Branches* box collapses to a line | `src/ui/renderer.css:146` | a minimum height |

D-14, D-16, D-17, D-22 and D-23 are probably not specific to Linux (inference). A bare repository does not open; that is
a product decision rather than a Linux defect.

## 6 · Packaging prototype

`npm run dist` unchanged stops on Linux at `spawn wine ENOENT`, because `scripts/dist.js:41` targets Windows. With a
`linux` section in `package.json` and a target chosen by platform, both files were built. Nothing was published, and no
download was blocked.

| | AppImage | `.deb` | Windows, from this repository's documents (v0.4.0) |
| --- | --- | --- | --- |
| file | 116 979 327 bytes | 99 073 264 bytes | portable 109 374 722, installer 120 256 916 |
| unpacked | 295 942 663 bytes | the same | 385 460 134 |
| starts | yes | yes, installed with `apt`, from `/usr/bin` and from its desktop entry | |

- **The AppImage draws the same picture.** Its window and the development build's, on the chaos repository, differ in
  0 pixels.
- **How it was started.** As the ordinary user, only by unpacking itself (`--appimage-extract-and-run`), because
  `/dev/fuse` is closed to users here. The mounted form was run as root, with the sandbox off.
- **ADR-0001's trigger of 250 MB installed is crossed**, at 295.9 MB. Electron's executable alone is 228 MB, so
  removing locales (9 MB) does not bring it under.
- **Removing the `.deb`** leaves only `~/.config/Trunks Graph`.

What the packaging has to state, each found by its absence:

| field | without it |
| --- | --- |
| `homepage` | the `.deb` fails to build, unless `origin` is on GitHub (by reading) |
| `linux.maintainer`, with a public address | the `.deb` fails to build |
| `linux.icon`, a folder of sizes | Electron's own icon ships |
| `desktopName` and `syncDesktopName` | the desktop entry and the window disagree on their class, so the dock would not group them (inference) |
| `deb.depends` | git, `libgbm1` and `libasound2` are not declared. Setting it replaces the defaults, so list them all |
| `toolsets.appimage: "1.0.3"` | the older runtime fails without `libfuse2`; this one does not need it |
| `linux.category`, `linux.synopsis`, the licence file | wrong menu section and `lintian` findings |

**The sandbox is the open question.** With user namespaces forbidden, the `.deb` stops at start and relies on the
AppArmor profile it carries. That profile parses, but could not be loaded on this kernel. The AppImage starts, because
its launcher silently adds `--no-sandbox`. Both need a real Ubuntu 24.04 desktop.

**The folder menu**, E07's counterpart of "Open in Trunks Graph":

- `MimeType=inode/directory` lists the application under *Open With* in Thunar and Nautilus, and clicking it in Thunar
  opened the right repository.
- It has a trap: under a reverse-domain file name the application became the **default** program for folders, over the
  file managers. Named `trunks-graph.desktop` it did not on a fresh profile, but it can after one use of *Open With*
  on desktops without a default list of their own.
- A KDE service menu gives the exact entry without that risk (seen in Dolphin, not clicked). An action per file manager
  is the safer choice.

![Dolphin's menu with the prototype's entry](linux-2026-12-24/dolphin-menu.png)

## 7 · macOS: inferences only

Nothing was run. From the code and from Electron's, electron-builder's and Apple's documentation:

- electron-builder refuses to build for macOS on another system, so a macOS runner is needed.
- Apple silicon needs at least an ad-hoc signature. A build that opens without a warning needs a Developer ID and
  notarization, so Apple's paid programme. Unsigned, macOS 15 sends the user to *System Settings*.
- `open-file` events are not handled (`src/app/startup.ts` reads arguments only), an application menu is needed, and
  D-02, D-04, D-10 and D-17 follow the same code there.
- From Finder, `/usr/bin/git` is tried before Homebrew's. It is Apple's stand-in, and may ask to install the developer
  tools.

## 8 · Proposed slices for E07-M02

**Recommendation: make E07-M02 the Linux build, and move macOS to a milestone of its own**, taken up once the owner has
decided on signing. That changes `docs/PLAN.md`, so it is the owner's to approve.

Waves are file-disjoint as far as this reading shows. **Two product lanes cannot share a wave**: only 776 bytes of the
total size budget are left, so each probably edits `scripts/gates/size-budget.json`. Each product lane is therefore
paired with one that ships no code.

| ID | title | wave | outcome |
| --- | --- | --- | --- |
| S01 | end git and what it started | 1 | A cancelled read ends its whole process group at once, closing the application leaves nothing running, git never waits on a terminal, and an AppImage's environment stays out of it. D-02, D-04, D-05, D-07, D-19, and a test with a short limit. |
| S02 | suites that hold on Linux | 1 | `unit:fixtures` and `e2e` pass on Linux with nothing weakened on Windows: G1 to G9 and §4.1, with the cold-start check of §4.3 and the layout reading of §4.4. Probes are watched red on both. |
| S03 | paths and names on Linux | 2 | `file://` arguments, `--`, backslashes, names that are not UTF-8 and line feeds work or say why. D-06, D-10, D-11, D-17, D-18, D-20, D-21. |
| S04 | AppImage and `.deb` | 2 | `npm run dist` builds both on Linux with the fields of §6, the icons and the folder action, and `gates:packaging` checks them without PowerShell or wine. |
| S05 | dialogs and window on Linux | 3 | No archive replaces a file unasked, and the header, the dates, *Open File* and the menu are right. D-01, D-03, D-08, D-09, D-12 to D-15, D-22, D-23. |
| S06 | continuous integration and release | 3 | The one workflow also runs `unit`, `e2e` and `package` on Ubuntu, and a tag publishes the two Linux files beside the Windows ones. |

- D-01 and D-03 are the most visible. If the owner wants them sooner, S05 can lead wave 1 and S01 follow in wave 3.
- D-16 is left out: it changes the contract between the processes and is not about Linux.
- S06 touches `scripts/release.js`, its test and `ci.yml`, where the `.exe` names are written out. It depends on S04.
- For `e2e` on Ubuntu, S06 needs `xvfb-run`, `openssh-client`, and Open Sans set as the system font. The whole suite
  took about 12 minutes here on an idle machine.
- `docs/SETUP.md`, `README.md`, the epic and the reading of ADR-0001's trigger are the orchestrator's documents, not a
  lane.
- **Before promotion**, someone has to start both files on a real Ubuntu 24.04 desktop: AppArmor, the AppImage sandbox,
  FUSE as a user, Wayland, and the folder action.

**Decisions only the owner can take:**

1. macOS: a milestone of its own, and whether to pay for signing.
2. A public maintainer address for the `.deb`.
3. The folder entry: an action per file manager (recommended), or `inode/directory` with its trap.
4. ADR-0001's installed-size trigger, crossed on both systems.
5. Whether an AppImage that may run without Chromium's sandbox is acceptable, or the `.deb` ships alone.

## 9 · What this does not establish

- GNOME, KDE, Wayland, a real desktop portal, a graphics card, AppArmor, Flatpak, Snap, or arm64.
- Any timing or memory budget for Linux.
- A complete mutation run here, or a full `e2e` run with every fix together.
- git older than 2.43.0. The stated floor of 2.25 was not run.
- SHA-256 repositories, a translated git, and a real SSH prompt.
