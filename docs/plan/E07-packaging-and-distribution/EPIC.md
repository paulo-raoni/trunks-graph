# E07 · Packaging and distribution

What a person downloads: the application built for their system, under its own name and icon, installed or run
from a single file, and reachable from the file manager.

## Goal

Someone who has never cloned this repository installs Trunks Graph on Windows with one file, starts it from the
Start menu or from a folder's context menu, and sees the version they installed. Later, the same on macOS and
Linux.

## In scope

The behaviour inventory of E07 in `docs/PLAN.md` §2: the Windows build with its installer, its portable build and
the folder context menu (M01), the other platforms (M02), and publishing the Windows builds as a release on the
hosted repository for every version tag (M03). M01 also carries the project's new name into the application itself,
since the name the installer shows is the name the application must use.

Publishing moved into scope on 2026-12-16, by the owner's decision, picked from the choices the orchestrator offered:
"Automático a cada tag". Continuous integration builds the installer and the portable executable and publishes a
release by itself for every version tag, the version the builds report is made right, and the first release
published is v0.7.0. A tag is still pushed only when the owner asks for it (`AGENTS.md` §2), so a release is too.

## Out of scope

- Signing the executables: it costs money, so it is the owner's step (`AGENTS.md` §2, `docs/PLAN.md` §7).
- Automatic updates.
- The web build of the graph (issue #20), which is an epic of its own once the owner approves it.

## Milestones

| ID | title | state |
| --- | --- | --- |
| E07-M01 | Windows build | delivered, v0.4.0 |
| E07-M02 | Other platforms | planned |
| E07-M03 | Release on every tag | delivered, `v0.8.0` (2026-12-17) |

Outcomes are in `docs/PLAN.md` §2. E07-M03 was approved by the owner's decision of 2026-12-16 above, and runs before
E07-M02. The epic was in the plan approved on 2026-09-11. On 2026-11-16 the owner moved
E07-M01 ahead of the order `docs/PLAN.md` §5 proposes and approved starting it ("pode dar push no dev e começar o
E07-M01"). The reason is that the project is going public under the name Trunks Graph, and it should not go public
without an installer.
