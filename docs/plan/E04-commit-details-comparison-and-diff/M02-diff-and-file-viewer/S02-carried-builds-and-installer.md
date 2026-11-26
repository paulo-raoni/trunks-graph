# E04-M02-S02 · Carried: the builds and the installer

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S02 carried: the builds and
the installer

The Windows builds now name Trunks Graph as their company and Paulo Raoni as the copyright holder, where v0.4.0 carried
the Electron executable's own `GitHub, Inc.`; the packaging gate holds both; its include check reads every conditional
line of `resources/installer.nsh`; and the comment of that file names the updater's path byte for byte. The file the
silent uninstaller leaves in `%TEMP%` is NSIS's own, and stays (below). None of this is behaviour of Git Graph.

Every reading below was taken by this slice's executor on 2026-11-26 on the development machine (Windows 11), from a
build of this lane made with `npm run dist` (electron-builder 26.18.0).

## The company and the copyright

| what a person sees | the field of the version information | set by | value read |
| --- | --- | --- | --- |
| company | `CompanyName` | `author` in `package.json` | `Trunks Graph` |
| copyright | `LegalCopyright` | `build.copyright` in `package.json` | `Copyright © 2026 Paulo Raoni` |
| product | `ProductName` | `productName` in `package.json`, unchanged | `Trunks Graph` |
| publisher in *Settings > Apps* | the uninstall entry's `Publisher` | `author` in `package.json` | `Trunks Graph` |

- **Which field does what was read in electron-builder 26.18.0's own code** (`app-builder-lib`) and then confirmed by
  building. Its `companyName` is the `author`'s name and nothing else: `appInfo.js` reads `metadata.author`, and there
  is no `companyName` option. That one value becomes `CompanyName` of the application executable (`winPackager.js`),
  `CompanyName` of the installer (`NsisTarget.js`), and the NSIS define `COMPANY_NAME`, which the installer template
  writes as `Publisher` of the uninstall entry (`templates/nsis/include/installer.nsh`). The copyright is
  `build.copyright`; without it electron-builder writes `Copyright © <the build's year> <company>`, so with the author
  set and no copyright the files would have read `Copyright © 2026 Trunks Graph`.
- **`author` changes nothing else a person sees here.** The only other readers of the company or the author in that
  version's `out/` folder (searched for `companyName` and `.author`) are the NSIS start-menu folder, used only with
  `nsis.menuCategory` (not set), the `${author}` and `${companyName}` macros of artefact names (not used in this
  configuration), and the AppX, MSI and Linux targets (not built).
  `author` is also kept in the `package.json` packaged inside the archive, which no person sees.
- **Read back with PowerShell's `(Get-Item <file>).VersionInfo`**, every one of these four files gave the company
  `Trunks Graph`, the copyright `Copyright © 2026 Paulo Raoni` and the product `Trunks Graph`: the installer
  `Trunks Graph Setup 0.4.0.exe`, the portable `Trunks Graph 0.4.0 Portable.exe`, `win-unpacked/Trunks Graph.exe`, and,
  after a silent install for the current user, the installed `Trunks Graph.exe` and its `Uninstall Trunks Graph.exe`.
  The uninstall entry under the current user read `DisplayName` `Trunks Graph 0.4.0` and `Publisher` `Trunks Graph`.

## The packaging gate

- **The company and the copyright.** `gates:packaging` now also reads `CompanyName` and `LegalCopyright` of the
  installer, the portable and the application executable, and fails when either differs from `OWNER` in
  `scripts/gates/packaging.js`. Like the version, the expected values are written in the gate, not read from
  `package.json`, so a wrong value planted there goes red. Windows PowerShell writes its output in the console's code
  page, so the gate's reading first sets the output to UTF-8; without that the `©` would not reach the comparison as
  itself.
- **Every conditional line of the include file is read (C-25).** The include check read `${ifNot}` and `${endIf}` and
  no other conditional. It now reads every line whose head is a LogicLib statement (any head that starts with `${`),
  a compiler conditional (`!if…`, `!else`, `!endif`), or one of NSIS's jumps (`If…`, `StrCmp…`, `IntCmp…`,
  `IntPtrCmp…`, `Goto`), and the list of expected instructions stays exact both ways. Measured against the gate as it
  was at this lane's Base, over the committed include file: the guard inverted to `${if} ${isUpdated}` was already
  half seen (the missing `${ifNot}` was reported, the `${if}` that replaced it was not), and the guard inverted by an
  `${else}` placed before the removal was not seen at all; the gate now reports both. The refusal of an unexpected
  line now says it "is not an instruction the gate expects", since such a line need not be a registry key.

## The uninstaller's copy in `%TEMP%` (C-27)

**It is NSIS's own behaviour, and it is left as it is.** Measured with a silent uninstall run as the uninstall entry's
`QuietUninstallString` runs it, with the processes listed every 200 ms:

1. `Uninstall Trunks Graph.exe /currentuser /S`, in the program folder, started.
2. It was first listed 2.2 s after the start, and 1.1 s after that it had copied itself to
   `%TEMP%\~nsuA.tmp\Un_A.exe` and started that copy, as its child, with `_?=<the program folder>` added to the
   command line. The copy is the one that uninstalls, so that the program folder's own uninstaller can be deleted.
3. When it was done, `%TEMP%\~nsuA.tmp\Un_A.exe` (158 998 bytes) was still there, and two new entries in
   `PendingFileRenameOperations` (`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager`) named that file and that
   folder for deletion at the next restart: the value held 88 strings before the uninstall and 92 after.

So NSIS already asks Windows to delete it at the next restart, the way a file still in use is deleted. No restart was
made here, so the deletion itself was not observed. The same value already held twelve earlier pairs for the same
file and folder, left by uninstalls on this machine since it was last restarted.

`customUnInstall` runs inside `Un_A.exe` itself, and a running executable cannot delete its own file. Removing it
before a restart would take a second process started by the uninstaller that outlives it, waits for it to exit and
then deletes the folder. That is not done, by this lane's judgement: the file is already registered for deletion at
the restart, the include check reads no instruction that starts a process, and an unsigned uninstaller that starts a
hidden shell to delete a folder after it exits was judged a larger risk than 159 kB in `%TEMP%` until the next
restart. A different choice is the orchestrator's or the owner's to make. That the registration is made because the
account belongs to the Administrators group, and would fail for a standard account, is an inference from the
documentation of `MoveFileEx` and was not tried.

## The comment's path (C-28)

Line 20 of `resources/installer.nsh` held a tab byte where `\t` of `\trunks-graph-updater` was, and no backslash before
`installer.exe`. It now reads `%LOCALAPPDATA%\trunks-graph-updater\installer.exe`, the file the silent install above
wrote, and the file holds no byte outside printable ASCII and line ends.
