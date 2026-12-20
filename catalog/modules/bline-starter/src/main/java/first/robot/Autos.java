package first.robot;

import bline.commands.FollowPath;
import bline.field.BLineField;
import bline.following.DriveType;
import bline.path.Path;
import org.wpilib.command3.Command;
import org.wpilib.math.controller.PIDController;

/**
 * Builds the autonomous routines. The paths are drawn in the BLine editor (the BLine tab in
 * CodeRunner) and saved to {@code src/main/deploy/autos/paths/}; {@code new Path("name")} loads
 * {@code name.json} from there.
 */
public class Autos {
  private final SimDrive drive;
  private final FollowPath.Builder paths;

  public Autos(SimDrive drive) {
    this.drive = drive;
    // The PID gains are starting points. Raise them to follow the path more tightly.
    paths =
        new FollowPath.Builder(
                DriveType.SWERVE,
                drive,
                drive::getPose,
                drive::resetPose,
                drive::getMeasuredRobotRelativeVelocity,
                drive::driveRobotRelative,
                new PIDController(5, 0, 0), // distance to path end: meters -> m/s
                new PIDController(3, 0, 0), // heading: radians -> rad/s
                new PIDController(2, 0, 0)) // distance off the path: meters -> m/s
            .withDefaultShouldFlip();

    // Event markers in the editor run these by name while a path is being followed.
    FollowPath.registerEventTrigger(
        "scoring", () -> System.out.println("Event: scoring marker reached"));
  }

  /** Drives to the scoring position, then to the pickup position. */
  public Command scoreAndPickup() {
    Path startToScore = new Path("start-to-score");
    Path scoreToPickup = new Path("score-to-pickup");

    // Show the planned paths on the Field widget.
    BLineField.drawPath(drive.getField(), "StartToScore", startToScore);
    BLineField.drawPath(drive.getField(), "ScoreToPickup", scoreToPickup);

    return Command.noRequirements(
            coroutine -> {
              // withPoseReset() puts the robot at the path's first point before it starts.
              coroutine.await(paths.build(startToScore).withPoseReset());
              coroutine.await(paths.build(scoreToPickup));
            })
        .named("Score and Pickup");
  }
}
