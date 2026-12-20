---
sidebar_position: 2
title: Using CodeRunner
---

# Using CodeRunner

## Get started

1. Sign in.
2. Click **Switch project**, then load a lesson or import a public GitHub project.
3. For a robot lesson or imported project, **Preview** opens automatically when
   the project loads. Read its README or choose another document to follow the
   instructions. If the project has no Markdown or HTML documents, Preview
   explains that and stays available after you add one.

Use **User menu → Edit roster name** to set the name shown in lesson-completion,
workspace, and container reports. Leave it blank to use your sign-in name.
Changing it updates the name shown on past reports too. This setting is
available on the central web server, not in the desktop app.

Use **Report a problem** to report a lesson or CodeRunner problem. This opens a
prefilled GitHub issue for you to review and submit; GitHub sign-in is required.
Issues are public. The issue includes the report category, browser or desktop
environment, CodeRunner version when available, and the current lesson ID for
lesson reports. Project files, logs, and build reports are not collected,
backed up, or synced by this feature. Only share materials after reviewing
them for private information. Submitted issues are not automatically added to
a GitHub project board.

In the desktop app, standard editor shortcuts such as copy and paste use the
platform's usual modifier: **Command** on macOS and **Control** on Windows.
VS Code's own Run/Stop keybindings remain unchanged.

Use **User menu → Logout** when you finish. CodeRunner immediately invalidates
the session, clears browser login state and cached desktop sign-in data, and
preserves saved project files. Sessions also expire after 30 minutes without
activity or after 8 hours total, whichever comes first.

## Install editor extensions

Open **Extensions** from the editor's activity bar, search the Open VSX
registry, and choose **Install**. Extensions are saved in your personal
CodeRunner workspace, so they remain installed when you switch projects or
restart CodeRunner.

CodeRunner uses Open VSX, not Microsoft's Visual Studio Marketplace. Most
community extensions are available there, but not every Marketplace extension
is published to Open VSX. Microsoft's [Marketplace terms of
use](https://aka.ms/vsmarketplace-ToU) restrict its offerings to Visual Studio
products and services. Some extensions also require desktop-only APIs that are
not supported in a browser editor.

:::warning[Install extensions you trust]

An extension runs code inside your workspace container and can read or change
your project and workspace settings, use the container's network access, and
consume its resources. It does not run on the shared CodeRunner control plane;
workspaces remain isolated from one another.

:::

:::warning[Switching projects discards your current workspace]

Switching or resetting replaces your current files. For an imported project,
commit and push any work you want to keep.

:::

## Robot lessons and imported projects

:::important[Start the simulation from CodeRunner]

The WPILib extension can start a simulation, but you should not use it here.
Click **Start** in the Driver Station at the bottom of the page so CodeRunner
can use its supported headless simulation setup and connect the controls and
telemetry. Standalone builds can still be run from the extension when you only
want to compile and check your code.

:::

![The Driver Station before a run, with Start available and Enable waiting for robot code and communications](../website/static/img/screenshots/using-coderunner-start.png)

1. Click **Start** in the Driver Station.
2. Wait for **Comms** and **Robot Code** to turn green.

For a catalog robot lesson, **Start** also runs its tests. Once the robot has
started and all tests pass, open **Projects** and choose **Mark lesson
completed**. The completion and its date are saved to your account, so the
completed state remains after switching projects or restarting CodeRunner.
Each student can complete a lesson only once; repeating the action returns the
existing completion. Completions cannot currently be reset or revoked. Desktop
completions sync to the central mentor report when the launcher is online; the
report labels them **Desktop-reported** because the central service cannot
independently rerun tests performed on the laptop.

An admin may also mark any catalog lesson complete for you. The **Projects**
menu shows the completion date and time and any note they included. In the
desktop app, manual completions sync from the server when you sign in and while
the app is online; it may take a short time for the menu to refresh.

![The Driver Station ready to enable, with Comms and Robot Code green](../website/static/img/screenshots/using-coderunner-ready.png)

3. Select **Teleop**, **Auto**, or **Test**, then click **Enable**.
4. Click **Stop** when you are finished, or **Restart** to stop the code and re-run with any changes you've made.

Build output and robot output appear in the **Console** tab. Use the top-bar
**AdvantageScope**, **PathPlanner**, **BLine** and **Preview** tabs to switch the tool
beside the editor. Preview opens by default for robot projects. BLine stays
mounted when you switch tools, while PathPlanner reloads when reopened.

Drag the dividers to resize panes. Use the caret buttons or **User menu → Layout**
to change the layout.

## PathPlanner

For robot lessons and imported projects, the **PathPlanner** tab opens the path
editor. For path and auto editing basics, see the
[official PathPlanner guide](https://pathplanner.dev/gui-editing-paths-and-autos.html).

![Pathplanner open alongside the editor, with a path being edited](../website/static/img/screenshots/pathplanner-overview.png)

PathPlanner writes to `src/main/deploy/pathplanner/**` in the current project.
Files under `src/main/deploy/choreo/**` are visible but read-only.
If you edit a PathPlanner file directly in VSCodium, refresh the CodeRunner page
before looking for that change in PathPlanner. Switching or resetting the
project opens Preview; reopen PathPlanner to load the new project's files.

PathPlanner robot telemetry and hot reload are not connected. Use AdvantageScope
for simulated robot telemetry.

## BLine

The **BLine** tab opens the [BLine](https://docs.bline.run/) path editor. You draw
a path by placing points on the field, and BLine-Lib (a library your robot code
uses) follows it. The **BLine Paths** lesson is a ready-made robot that does this
in simulation; load it from **Switch Project**.

BLine writes to `src/main/deploy/autos/` in the current project:
`config.json`, `project.json` and one file per path in `paths/`. The first time
you open the tab in a project with an empty `autos` folder, BLine creates
`config.json` and `project.json` there. Your robot code loads a path by name,
for example `new Path("start-to-score")` reads `paths/start-to-score.json`.

Edits save automatically. If you edit one of these files directly in VSCodium,
refresh the CodeRunner page before looking for that change in BLine, and do the
same if BLine reports that the files changed while it was open. Switching or
resetting the project reloads BLine with the new project's files. BLine stays
loaded when you switch to another tool tab, but closing the tools pane unloads
it.

BLine is not connected to robot telemetry. Use AdvantageScope for the simulated
robot, and run the robot from the Driver Station to see a path being followed.

## Preview

Use **Preview** to read project Markdown and HTML reports beside the editor. A
root `README.md` opens automatically; use the searchable picker to find other
documents by name or path, including generated files under `build/reports/**`.

Click **Refresh** after a build or edit to see updated changes.

## Console lessons

`Console` type lessons are pure Java exercises, not robot projects. Because they
do not run a robot simulation, the simulation tools and Driver Station are
hidden and the VS Code editor expands to fill the screen. Use the editor's
**Run** button to run them.

The top bar still offers a **Preview** button for instructions and reports.

## Explore more

While a robot simulation is running, explore the Driver Station's **Auto** and
**Controls** tabs. **Auto** appears when the robot code publishes an autonomous
chooser; **Controls** lets you select a gamepad or keyboard input to control the
simulation.
