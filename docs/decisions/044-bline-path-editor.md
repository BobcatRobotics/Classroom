# 044: BLine path editor and BLine-Lib lesson

Status: accepted

## Context

Students need to author autonomous paths in the browser and have them land in the
robot project, where a robot library can follow them. [BLine](https://github.com/edanliahovetsky/BLine-Web)
fits: BLine-Web is a visual editor and BLine-Lib is the robot-side runtime. They
are complementary, not alternatives. The editor writes `config.json`,
`paths/*.json` and `project.json` to an `autos` folder (conventionally
`src/main/deploy/autos`), and BLine-Lib reads that folder.

## Options considered

- **Hosted `bline.run` in an iframe.** Embedding works, but the hosted app stores
  projects in browser `localStorage` and exports by download, so it cannot write
  into the robot project. It also needs internet access, which breaks the offline
  demo and desktop launcher, and the editor can change underneath us.
- **Unmodified self-hosted web build.** Still browser storage with manual
  export/import, and that data would persist across logouts on a shared origin.
- **Tauri desktop app.** Cannot be embedded in a browser IDE.
- **BLine-Lib only.** No visual editor.
- **Fork plus a prebuilt `bline-dist.tar.gz`** (the PathPlanner pattern). Easier
  to merge upstream, but needs a separate repo and CI.
- **Upstream as a git submodule with patches, built in the control image**
  (chosen; the AdvantageScope pattern).

## Decision

`vendor/BLine-Web` is a submodule pinned to `v1.0.0` (the stable 2027-season
editor on `main`; `bline-2027` carries previews and is not tracked). Changes live
in `patches/bline/`, applied by `bun run apply:bline-patches` and built by
`bun run build:bline` into `dist/bline`, which the control plane serves publicly
at `/bline/`. The control image builds it in a Node stage (`bline-build`) and the
launcher bundles it.

The patches add a third shell kind, `coderunner`, selected by `?ws=<slug>`:

- Upstream's desktop storage adapter (`TauriStorage`) already treats the autos
  folder as the source of truth and talks to its backend through an injectable
  `invoke`. The new `src/storage/coderunner.ts` answers those storage commands
  over the deploy-files API, so every upstream rule (complete file sets, version
  conflicts, legacy and damaged-file handling) is reused rather than
  re-implemented. A save is a diff against the folder: PUT changed files, then
  DELETE removed ones. A save is refused if the folder changed since the last
  read, so edits made in VSCodium are not silently overwritten.
- An empty autos folder is seeded with `config.json` and `project.json` on first
  open, so BLine-Lib has a config and the editor has a project.
- Everything that keeps state in shared browser storage is off in this mode: user
  data is in memory, the autosave recovery journal is not used, and the service
  worker, origin handoff, update checks and bug-report button do not run. Many
  students share one origin, so persisted browser state would leak between them.
  Field backgrounds are therefore limited to the bundled fields.
- The patches are split: `001` makes small edits to existing upstream files (the
  part that can break on an upstream bump), `002` adds new files that cannot
  conflict. The adapter has its own unit tests in `002`.

Control plane: `src/main/deploy/autos` becomes a second writable deploy-files
root (`DEPLOY_FILES_WRITE_ROOTS`), with the existing path validation, 5 MB file
cap, aggregate snapshot caps and symlink/race protections. PathPlanner hydrates
from the default snapshot, so the BLine files are served only when asked for with
`snapshot?root=<root>`, and the snapshot response reports `truncated` when a cap
cut it short (the editor refuses to open a partial folder).

Web shell: a `BLine` item in the Tools menu and a `BLinePane` iframe. Unlike
the other tools, BLine stays mounted behind the active tool once opened, because
it holds unsaved path edits in memory. Closing the tools pane unloads it, like
PathPlanner. It reloads on a project swap and is hidden for plain-Java modules.

## BLine-Lib compatibility gate

BLine-Lib `2027.0.0-beta.3` targets WPILib `2027.0.0-alpha-7`; the repo is on
`2027.1-1.0-beta`. It was verified against the real workspace image (JDK 25,
Commands v3, offline): the `bline-starter` module compiles, and a JUnit test runs
its auto through the Commands v3 scheduler and reaches the final waypoint, firing
a path event on the way. The only change needed is in the vendordep, where
`wpilibYear` becomes `wpilibVersion: "2027.1-1"` because GradleRIO 2027.1 rejects
the legacy key. Re-verify on any WPILib or BLine-Lib bump.

## Lesson

`catalog/modules/bline-starter` is an `OpModeRobot` project (BLine-Lib is
packaged outside `OpModeRobot`'s scanned package) with a simulated holonomic
drive, two sample paths and a `FollowPath` autonomous OpMode. Its Gradle
dependencies are primed into the workspace image after the OpMode starter, so it
builds offline.

## Consequences

- Patch upkeep on upstream bumps. `src/platform/projectIo/service.ts` is large and
  branches on shell kind; the adapter is deliberately a new file so the patch
  hunks stay small. Revisit the fork approach if this becomes costly.
- Student paths live in the project; switching or resetting a lesson discards
  them (D4).
- External edits from VSCodium appear in BLine only after a reload.
- The next image or release that includes this also publishes `bline-dist.tar.gz`,
  which `bun run fetch:dist` treats as optional.
