package first.robot.opmode;

import first.robot.Robot;
import org.wpilib.networktables.IntegerPublisher;
import org.wpilib.networktables.NetworkTableInstance;
import org.wpilib.opmode.PeriodicOpMode;
import org.wpilib.opmode.Utility;

@Utility(name = "My Utility", group = "Demo", description = "Test and maintenance routines")
public class MyUtility extends PeriodicOpMode {
  private final Robot robot;
  private final IntegerPublisher counterPublisher =
      NetworkTableInstance.getDefault().getIntegerTopic("OpModes/Utility/Counter").publish();
  private long counter;

  /** The Robot instance is passed into the opmode via the constructor. */
  public MyUtility(Robot robot) {
    this.robot = robot;
  }

  @Override
  public void start() {
    counter = 0;
  }

  @Override
  public void periodic() {
    // Put test or maintenance code here
    counterPublisher.set(counter++);
  }

  @Override
  public void close() {
    counterPublisher.close();
  }
}
