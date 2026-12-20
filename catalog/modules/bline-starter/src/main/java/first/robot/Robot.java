package first.robot;

import org.wpilib.command3.Scheduler;
import org.wpilib.framework.OpModeRobot;

/**
 * Selects OpModes from the Driver Station. Any class in this package (or a sub-package) annotated
 * with {@code @Autonomous}, {@code @Teleop} or {@code @Utility} is registered automatically.
 */
public class Robot extends OpModeRobot {
  private static final double LOOP_SECONDS = 0.02;

  private final SimDrive drive = new SimDrive();
  private final Autos autos = new Autos(drive);

  public Robot() {}

  public Autos getAutos() {
    return autos;
  }

  @Override
  public void robotPeriodic() {
    drive.update(LOOP_SECONDS);
    // Commands v3 only run when the scheduler is stepped.
    Scheduler.getDefault().run();
  }
}
