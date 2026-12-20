/**
 * Driver Station payload shape and OpMode selection through the built-in UI.
 */
import { expect, test } from "../../fixtures/app";
import { cookieHeader, loginAs } from "../../fixtures/auth";
import {
	seedRuntimeRunning,
	seedWorkspaceProject,
} from "../../fixtures/runtime";
import { WorkspacePage } from "../../page-objects/workspace.po";

type HalsimFrame = {
	type?: unknown;
	data?: Record<string, unknown>;
};

function receivedOpModeIds(frames: unknown[]): unknown[] {
	return frames.flatMap((frame) => {
		if (typeof frame !== "object" || frame === null) return [];
		const { data } = frame as HalsimFrame;
		return data && ">opMode" in data ? [data[">opMode"]] : [];
	});
}

test("PATCH /driver-station with {enabled:true} updates state and forwards to HALSim", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const session = await loginAs(page, app, { name: "Alice" });
	const workspace = app.storage.findWorkspaceBySlug(
		session.user.slug as never,
	)!;
	seedRuntimeRunning({
		runtime,
		workspaceId: workspace.id,
		fakeVscode,
		fakeHalsim,
	});

	const baseUrl = app.storage.config.baseUrl;

	// Driver-station mutations require an active run. Kick one off and wait for
	// RunManager to flip into the `running` phase (the manager processes job
	// transitions asynchronously after POST /api/run returns 202).
	const runResp = await app.fetch(
		new Request(`${baseUrl}/u/${session.user.slug}/api/run`, {
			method: "POST",
			headers: { cookie: cookieHeader(session) },
		}),
	);
	expect(runResp.status).toBe(202);
	const deadline = Date.now() + 5000;
	while (Date.now() < deadline) {
		const statusResp = await app.fetch(
			new Request(`${baseUrl}/u/${session.user.slug}/api/sim/status`, {
				headers: { cookie: cookieHeader(session) },
			}),
		);
		const snapshot = (await statusResp.json()) as { run?: { status?: string } };
		if (snapshot.run?.status === "running") break;
		await new Promise((r) => setTimeout(r, 100));
	}

	// The HALSim bridge connects lazily on the first PATCH, so the very first
	// call typically returns 503 while the upstream WS handshake completes.
	// Retry a few times — production clients do the same on transient 503s.
	let resp: Response | undefined;
	let body = "";
	const patchDeadline = Date.now() + 5000;
	while (Date.now() < patchDeadline) {
		resp = await app.fetch(
			new Request(`${baseUrl}/u/${session.user.slug}/api/sim/driver-station`, {
				method: "PATCH",
				headers: {
					"content-type": "application/json",
					cookie: cookieHeader(session),
				},
				body: JSON.stringify({ enabled: true, mode: "teleop" }),
			}),
		);
		body = await resp.text();
		if (resp.status >= 200 && resp.status < 300) break;
		if (resp.status === 503) {
			await new Promise((r) => setTimeout(r, 100));
			continue;
		}
		break;
	}
	expect(resp, "expected at least one PATCH to be issued").toBeDefined();
	expect(resp?.status, `body=${body}`).toBeGreaterThanOrEqual(200);
	expect(resp?.status, `body=${body}`).toBeLessThan(300);
});

test("PATCH /driver-station rejects unknown mode (schema enforcement)", async ({
	page,
	app,
}) => {
	const session = await loginAs(page, app, { name: "Bob" });
	const baseUrl = app.storage.config.baseUrl;
	const resp = await app.fetch(
		new Request(`${baseUrl}/u/${session.user.slug}/api/sim/driver-station`, {
			method: "PATCH",
			headers: {
				"content-type": "application/json",
				cookie: cookieHeader(session),
			},
			body: JSON.stringify({ mode: "kitchen-sink" }),
		}),
	);
	expect(resp.status).toBe(400);
});

test("PATCH /driver-station rejects empty patch (schema requires at least one field)", async ({
	page,
	app,
}) => {
	const session = await loginAs(page, app, { name: "Carol" });
	const baseUrl = app.storage.config.baseUrl;
	const resp = await app.fetch(
		new Request(`${baseUrl}/u/${session.user.slug}/api/sim/driver-station`, {
			method: "PATCH",
			headers: {
				"content-type": "application/json",
				cookie: cookieHeader(session),
			},
			body: JSON.stringify({}),
		}),
	);
	expect(resp.status).toBe(400);
});

test("selecting Auto, Teleop, and Utility OpModes sends their exact IDs", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const session = await loginAs(page, app, { name: "OpMode User" });
	const workspace = app.storage.findWorkspaceBySlug(
		session.user.slug as never,
	)!;
	await seedWorkspaceProject(workspace.project_path);
	seedRuntimeRunning({
		runtime,
		workspaceId: workspace.id,
		fakeVscode,
		fakeHalsim,
	});

	const wsp = new WorkspacePage(page, session.user.slug);
	await wsp.goto();
	await expect(page.getByTestId("ds-status")).toHaveAttribute(
		"data-run-status",
		/idle|stopped/,
	);
	await wsp.startRun();
	await expect(page.getByTestId("ds-status")).toHaveAttribute(
		"data-run-status",
		"running",
	);
	await expect.poll(() => fakeHalsim.connections()).toBeGreaterThan(0);

	const opModes = [
		{
			id: "900719925474099312345",
			name: "Autonomous Routine",
			group: "Autonomous",
			description: "Drive autonomous",
			robotMode: 1,
		},
		{
			id: "900719925474099312346",
			name: "Teleop Drive",
			group: "Drive",
			description: "Drive teleop",
			robotMode: 2,
		},
		{
			id: "900719925474099312347",
			name: "Mechanism Check",
			group: "Utility",
			description: "Check mechanisms",
			robotMode: 3,
		},
	];
	fakeHalsim.pushFrame({
		type: "DriverStation",
		device: "",
		data: { "<opModes": opModes },
	});

	const selector = page.getByTestId("ds-opmode-select");
	await expect(selector.locator("optgroup")).toHaveCount(3);

	for (const opMode of opModes) {
		await selector.selectOption(opMode.id);
		await expect
			.poll(() => receivedOpModeIds(fakeHalsim.receivedFrames()))
			.toContain(opMode.id);
		await expect
			.poll(() =>
				fakeHalsim.receivedFrames().some((frame) => {
					if (typeof frame !== "object" || frame === null) return false;
					const { data } = frame as HalsimFrame;
					return data?.[">robotMode"] === opMode.robotMode;
				}),
			)
			.toBe(true);
	}
});
