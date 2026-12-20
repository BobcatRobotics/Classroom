import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const catalogDir = resolve(repoRoot, "catalog");
const dockerfile = resolve(repoRoot, "containers/code/Dockerfile");

const GRADLERIO = /id "org\.wpilib\.GradleRIO" version "([^"]+)"/;

async function gradleRioVersion(subdir: string): Promise<string> {
	const build = await readFile(
		resolve(catalogDir, subdir, "build.gradle"),
		"utf8",
	);
	const match = GRADLERIO.exec(build);
	if (!match) throw new Error(`no GradleRIO plugin in ${subdir}/build.gradle`);
	return match[1] as string;
}

describe("WPILib 2027.1 bundled modules", () => {
	test("robot modules share one GradleRIO version on the 2027.1 beta", async () => {
		const versions = await Promise.all(
			["robot-starter", "opmode-starter", "bline-starter"].map((id) =>
				gradleRioVersion(`modules/${id}`),
			),
		);
		expect(versions).toEqual([
			"2027.1-1.0-beta",
			"2027.1-1.0-beta",
			"2027.1-1.0-beta",
		]);
	});

	test("robot modules use the 2027 wpilib home, not an alpha year", async () => {
		for (const id of ["robot-starter", "opmode-starter", "bline-starter"]) {
			const settings = await readFile(
				resolve(catalogDir, "modules", id, "settings.gradle"),
				"utf8",
			);
			expect(settings).toContain("String wpilibYear = '2027'");
			const prefs = JSON.parse(
				await readFile(
					resolve(catalogDir, "modules", id, ".wpilib/wpilib_preferences.json"),
					"utf8",
				),
			);
			expect(prefs.projectVersion).toBe("2027.1-1");
			expect(prefs.projectYear).toBeUndefined();
		}
	});

	test("OpMode starter extends OpModeRobot and declares all three OpMode kinds", async () => {
		const base = resolve(
			catalogDir,
			"modules/opmode-starter/src/main/java/first/robot",
		);
		const robot = await readFile(resolve(base, "Robot.java"), "utf8");
		expect(robot).toContain("extends OpModeRobot");

		const annotations: Record<string, string> = {
			"opmode/MyAuto.java": "@Autonomous(",
			"opmode/MyTeleop.java": "@Teleop(",
			"opmode/MyUtility.java": "@Utility(",
		};
		for (const [file, annotation] of Object.entries(annotations)) {
			const source = await readFile(resolve(base, file), "utf8");
			expect(source).toContain(annotation);
			expect(source).toContain("extends PeriodicOpMode");
		}
	});

	test("workspace image primes Gradle from a module that builds on the beta", async () => {
		const contents = await readFile(dockerfile, "utf8");
		expect(contents).toContain(
			"cp -a /opt/frc-catalog/modules/opmode-starter /workspace/template",
		);
		expect(contents).toContain("ARG WPILIB_EXT_VERSION=2027.1.1-beta-1");
	});

	test("BLine starter vendordep targets the 2027.1 WPILib, not the alpha year", async () => {
		const vendordep = JSON.parse(
			await readFile(
				resolve(
					catalogDir,
					"modules/bline-starter/vendordeps/BLine-Lib-2027.json",
				),
				"utf8",
			),
		);
		expect(vendordep.wpilibVersion).toBe("2027.1-1");
		expect(vendordep.wpilibYear).toBeUndefined();
		expect(vendordep.version).toBe("2027.0.0-beta.3");
	});

	test("workspace image primes the BLine starter so its JitPack artifact is cached", async () => {
		const contents = await readFile(dockerfile, "utf8");
		expect(contents).toContain(
			"cp -a /opt/frc-catalog/modules/bline-starter /workspace/template",
		);
	});
});
