// Copyright (c) FIRST and other WPILib contributors.
// Open Source Software; you can modify and/or share it under the terms of
// the WPILib BSD license file in the root directory of this project.

package first.robot.opmode;

import org.wpilib.networktables.IntegerPublisher;
import org.wpilib.networktables.NetworkTableInstance;
import org.wpilib.opmode.Autonomous;
import org.wpilib.opmode.PeriodicOpMode;
import first.robot.Robot;

@Autonomous(name = "My Auto", group = "Demo", description = "Drives a counter while enabled")
public class MyAuto extends PeriodicOpMode {
  private final Robot robot;
  private final IntegerPublisher counterPublisher =
      NetworkTableInstance.getDefault().getIntegerTopic("OpModes/Auto/Counter").publish();
  private long counter;

  /** The Robot instance is passed into the opmode via the constructor. */
  public MyAuto(Robot robot) {
    this.robot = robot;
  }

  @Override
  public void start() {
    counter = 0;
  }

  /*
   * This method runs periodically, using the same period as the Robot instance.
   *
   * Additional periodic methods may be configured with addPeriodic(),
   * which can have periods that differ from the main Robot instance.
   */
  @Override
  public void periodic() {
    // Put custom auto code here
    counterPublisher.set(counter++);
  }

  @Override
  public void close() {
    counterPublisher.close();
  }
}
