# BLine Paths

A simulated robot that follows autonomous paths you draw yourself.
[BLine](https://github.com/edanliahovetsky/BLine-Web) has two parts, and this
project uses both:

- **The BLine editor** is the **BLine** tab in CodeRunner (Tools menu). You
  click on the field to place points, and it saves the path into this project
  under `src/main/deploy/autos/`.
- **BLine-Lib** is the robot library (the `BLine-Lib-2027.json` file in
  `vendordeps/`). `FollowPath` reads those saved files and drives the robot
  along them.

## Running it

Click **Run** in the CodeRunner Driver Station. When the robot connects, choose
the **Path Auto** OpMode (in the **BLine** group) and enable the robot. Open
AdvantageScope to watch the `Field` widget: the robot drives from the start to
the scoring position, then to the pickup position, and the planned paths are
drawn on the field.

## Try it

1. Open the **BLine** tab and select `start-to-score`. Drag a point to a new
   place. The change saves into `src/main/deploy/autos/paths/start-to-score.json`.
2. Run the robot again. The path is read from disk each time the OpMode
   starts, so your change takes effect without editing any code.
3. Add an **event marker** in the editor and give it a key such as `scoring`.
   `Autos.java` registers `"scoring"` to print a message when the robot
   reaches it. Register your own keys the same way.
4. Create a new path in the editor, then follow it with a second
   `paths.build(new Path("my-path"))` inside `Autos.scoreAndPickup()`.

The editor shows the file you edit in VS Code only after you reload the BLine
tab, so reload it if you change a path file by hand.

## Where the code lives

Everything is in `src/main/java/first/robot/`:

- `Autos.java` builds the autonomous routine. **Start here.**
- `SimDrive.java` is a simple stand-in for a drivetrain: it moves wherever
  BLine commands, with no physics. A real robot replaces it with swerve (or
  tank / mecanum) code that provides the same three functions BLine needs: the
  robot's pose, a way to reset it, and a way to drive at a requested speed.
- `Robot.java` runs the simulated drivetrain and the Commands v3 scheduler
  every loop.
- `opmode/PathAuto.java` is the Autonomous OpMode that starts the routine.

`src/test/java/first/robot/AutosTest.java` checks that the routine drives the
robot to the end of the last path.

## Notes

- Your paths live in this project like any other file. They are discarded if
  you switch lessons or reset (use Git for real team work).
- BLine-Lib 2027 is a beta released for an earlier WPILib 2027 alpha. The
  vendordep here (`vendordeps/BLine-Lib-2027.json`) differs from the published
  one in a single line, `wpilibVersion` in place of `wpilibYear`, because the
  current WPILib build tools require it.
