# OpMode Starter

A minimal WPILib project built around **OpModes**, the new way to organize robot
behavior in WPILib 2027. Instead of one `Robot` class with `autonomousPeriodic()`,
`teleopPeriodic()` and friends, each behavior lives in its own class and the
Driver Station lets you pick which one to run.

## Running it

Click the **Run** button in the CodeRunner Driver Station to build and start the
robot in simulation. When the robot connects, the Driver Station lists the
OpModes below in three groups: **Autonomous**, **Teleop**, and **Utility**. Pick
one, then enable the robot.

## Where the code lives

Everything is in `src/main/java/first/robot/`:

- `Robot.java` extends `OpModeRobot`. Its methods run regardless of which OpMode
  is selected (`robotPeriodic()`, `disabledStart()`, and so on).
- `opmode/MyAuto.java`, `opmode/MyTeleop.java` and `opmode/MyUtility.java` are
  the OpModes. Any class in this package (or a sub-package) annotated with
  `@Autonomous`, `@Teleop` or `@Utility` is registered automatically; no
  registration code is needed.

## What to try

Each OpMode publishes a counter to NetworkTables (`OpModes/Auto/Counter`,
`OpModes/Teleop/Counter`, `OpModes/Utility/Counter`) that counts up while it is
enabled and restarts from zero each time you enable it. Open AdvantageScope,
select an OpMode, enable the robot, and watch the matching counter climb.

Then try:

1. Change the `name`, `group` or `description` in an annotation and run again to
   see how the Driver Station lists it.
2. Copy `MyTeleop.java`, rename the class, and give it a new `name`. A second
   Teleop entry appears with no other changes.
3. Put your own code in `start()`, `periodic()` and `end()`.

## OpMode lifecycle

| Method               | Called                                              |
| -------------------- | --------------------------------------------------- |
| constructor          | when the OpMode is selected                         |
| `disabledPeriodic()` | every loop while selected but the robot is disabled |
| `start()`            | once when the robot is enabled                      |
| `periodic()`         | every loop while enabled                            |
| `end()`              | once when the robot is disabled after running       |
| `close()`            | when the OpMode is de-selected                      |

WPILib 2027.1 renamed the old `*Init` / `*Exit` methods to `*Start` / `*End` to
match OpMode naming.
