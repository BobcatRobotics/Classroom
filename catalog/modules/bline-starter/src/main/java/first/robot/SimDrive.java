package first.robot;

import org.wpilib.command3.Mechanism;
import org.wpilib.math.geometry.Pose2d;
import org.wpilib.math.kinematics.ChassisVelocities;
import org.wpilib.smartdashboard.Field2d;
import org.wpilib.telemetry.Telemetry;

/**
 * An idealized holonomic (swerve-style) drivetrain with no motors or physics: it simply moves to
 * wherever BLine tells it to go. That is enough to watch your paths play out in simulation.
 *
 * <p>All velocities are robot-relative, in meters per second and radians per second.
 */
public class SimDrive implements Mechanism {
  private final Field2d field = new Field2d();
  private Pose2d pose = new Pose2d();
  private ChassisVelocities requested = new ChassisVelocities(0, 0, 0);
  private ChassisVelocities measured = new ChassisVelocities(0, 0, 0);

  public Pose2d getPose() {
    return pose;
  }

  public void resetPose(Pose2d newPose) {
    pose = newPose;
    field.setRobotPose(pose);
  }

  /** What the robot is actually doing right now. BLine uses this, not the last request. */
  public ChassisVelocities getMeasuredRobotRelativeVelocity() {
    return measured;
  }

  /** BLine calls this every loop with the velocity the robot should drive at. */
  public void driveRobotRelative(ChassisVelocities velocities) {
    requested = velocities;
  }

  public Field2d getField() {
    return field;
  }

  /** Advances the simulated robot by one loop. Call this once per robot loop. */
  public void update(double dtSeconds) {
    measured = requested;
    pose = pose.transformBy(measured.toTwist2d(dtSeconds).exp());
    field.setRobotPose(pose);
    Telemetry.log("Field", field);
  }
}
