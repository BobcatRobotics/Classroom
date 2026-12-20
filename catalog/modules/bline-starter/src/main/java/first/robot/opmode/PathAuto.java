package first.robot.opmode;

import first.robot.Robot;
import org.wpilib.command3.Scheduler;
import org.wpilib.opmode.Autonomous;
import org.wpilib.opmode.PeriodicOpMode;

@Autonomous(
    name = "Path Auto",
    group = "BLine",
    description = "Follows the BLine paths in src/main/deploy/autos")
public class PathAuto extends PeriodicOpMode {
  private final Robot robot;

  /** The Robot instance is passed into the opmode via the constructor. */
  public PathAuto(Robot robot) {
    this.robot = robot;
  }

  @Override
  public void start() {
    Scheduler.getDefault().schedule(robot.getAutos().scoreAndPickup());
  }

  @Override
  public void periodic() {}

  @Override
  public void end() {
    Scheduler.getDefault().cancelAll();
  }
}
