// Copyright (c) FIRST and other WPILib contributors.
// Open Source Software; you can modify and/or share it under the terms of
// the WPILib BSD license file in the root directory of this project.

package first.robot.opmode;

import org.wpilib.networktables.IntegerPublisher;
import org.wpilib.networktables.NetworkTableInstance;
import org.wpilib.opmode.PeriodicOpMode;
import org.wpilib.opmode.Teleop;
import first.robot.Robot;

@Teleop(name = "My Teleop", group = "Demo", description = "Drives a counter while enabled")
public class MyTeleop extends PeriodicOpMode {
  private final Robot robot;
  private final IntegerPublisher counterPublisher =
      NetworkTableInstance.getDefault().getIntegerTopic("OpModes/Teleop/Counter").publish();
  private long counter;

  /** The Robot instance is passed into the opmode via the constructor. */
  public MyTeleop(Robot robot) {
    this.robot = robot;
  }

  @Override
  public void disabledPeriodic() {
    /* Called on every robot period while the robot is disabled. */
  }

  @Override
  public void start() {
    /* Called once when the robot is enabled. */
    counter = 0;
  }

  @Override
  public void periodic() {
    /* Called on every robot period while the robot is enabled. */
    counterPublisher.set(counter++);
  }

  @Override
  public void end() {
    /* Called when the robot is disabled (after previously being enabled). */
  }

  @Override
  public void close() {
    /* Called when the opmode is de-selected / no additional methods will be called. */
    counterPublisher.close();
  }
}
