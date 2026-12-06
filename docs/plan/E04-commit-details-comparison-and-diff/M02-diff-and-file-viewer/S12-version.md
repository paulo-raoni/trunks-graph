# E04-M02-S12 · The version 0.5.0

**Parent:** E04 Commit details, comparison and diff > E04-M02 Diff and file viewer > E04-M02-S12 the version 0.5.0

This milestone is promoted as `v0.5.0`, so the application, its executables and its installer now report 0.5.0. Nothing
else moved. None of this is behaviour of Git Graph.

## Where the release's version is written

- `package.json`, the `version` field. The installer's file name (`Trunks Graph Setup ${version}.exe`), the portable's
  name, the uninstall entry and the executables' `ProductVersion` and `FileVersion` all follow it, and so does
  `app.getVersion()`.
- `package-lock.json`, the root package's two `version` fields (the top of the file and the `""` entry under
  `packages`). Every other `0.4.0` in the lockfile is a dependency's own version and was left alone.
- `scripts/gates/packaging.js`, `RELEASE`.
- The expectations that name the release: `test/gates/packaging.test.ts` and the case of
  `test/e2e/name-icon-settings.spec.ts` that reads `app.getVersion()`.

## `RELEASE` is not read from `package.json`, on purpose

The packaging gate compares the built files against `RELEASE`, a literal kept in the gate. Had it read `package.json`,
a version moved there alone would pass, and the gate would check the build against itself. With the literal, moving the
version is two edits in one commit, and a commit that moves only one of them turns `npm run gates:packaging` red. This
slice leaves that design as it was.
