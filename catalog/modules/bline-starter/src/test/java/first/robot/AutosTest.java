package first.robot;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.wpilib.command3.Scheduler;
import org.wpilib.hardware.hal.HAL;
import org.wpilib.simulation.DriverStationSim;
import org.wpilib.simulation.SimHooks;

class AutosTest {
  @BeforeAll
  static void initializeHal() {
    HAL.initialize();
    // BLine reads WPILib's clock, so step simulated time rather than waiting in real time.
    SimHooks.pauseTiming();
    // Commands only run while the robot is enabled.
    DriverStationSim.setEnabled(true);
    DriverStationSim.notifyNewData();
  }

  @AfterAll
  static void resumeClock() {
    DriverStationSim.setEnabled(false);
    DriverStationSim.notifyNewData();
    SimHooks.resumeTiming();
  }

  @AfterEach
  void cancelCommands() {
    Scheduler.getDefault().cancelAll();
  }

  @Test
  void scoreAndPickupEndsAtThePickupWaypoint() {
    SimDrive drive = new SimDrive();
    Autos autos = new Autos(drive);
    Scheduler scheduler = Scheduler.getDefault();

    scheduler.schedule(autos.scoreAndPickup());
    // Ten simulated seconds is far longer than the two paths take.
    for (int loop = 0; loop < 500; loop++) {
      SimHooks.stepTiming(0.02);
      drive.update(0.02);
      scheduler.run();
    }

    // The end of score-to-pickup.json is the waypoint at (1.5, 1.5) facing 180 degrees.
    assertEquals(1.5, drive.getPose().getX(), 0.15);
    assertEquals(1.5, drive.getPose().getY(), 0.15);
    assertEquals(180.0, Math.abs(drive.getPose().getRotation().getDegrees()), 5.0);
  }
}
