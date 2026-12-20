/**
 * The BLine path editor tool, wired end to end: Tools menu → BLine iframe →
 * the deploy-files API that the editor saves through.
 *
 * The fake BLine dist (createBLineDist) counts its loads in sessionStorage and
 * exposes the count on <body>, which makes iframe mounts and reloads
 * observable. The real editor's own storage adapter is covered by BLine-Web's
 * unit tests; here the autos files are written through the same HTTP calls it
 * makes.
 */
import type { Page } from "@playwright/test";
import type { AppFixtures } from "../../fixtures/app";
import { expect, test } from "../../fixtures/app";
import { loginAs } from "../../fixtures/auth";
import {
	seedRuntimeRunning,
	seedWorkspaceProject,
} from "../../fixtures/runtime";
import { WorkspacePage } from "../../page-objects/workspace.po";

type Deps = Pick<AppFixtures, "app" | "runtime" | "fakeVscode" | "fakeHalsim">;

const AUTOS = "src/main/deploy/autos";

async function openWorkspace(
	page: Page,
	{ app, runtime, fakeVscode, fakeHalsim }: Deps,
	name: string,
): Promise<WorkspacePage> {
	const { user } = await loginAs(page, app, { name });
	const workspace = app.storage.findWorkspaceBySlug(user.slug as never)!;
	await seedWorkspaceProject(workspace.project_path);
	seedRuntimeRunning({
		runtime,
		workspaceId: workspace.id,
		fakeVscode,
		fakeHalsim,
	});

	const po = new WorkspacePage(page, user.slug);
	await po.goto();
	return po;
}

/** Waits for the fake BLine page and returns how many times it loaded. */
async function blineLoads(po: WorkspacePage): Promise<number> {
	const body = po.blineIframe().locator("body");
	await expect(body).toHaveAttribute("data-fake-bline-ready", "true");
	await expect(body).toHaveAttribute("data-fake-bline-loads", /^[0-9]+$/);
	return Number(await body.getAttribute("data-fake-bline-loads"));
}

function toolsMenu(page: Page) {
	return page.getByRole("button", { name: /Tools/ });
}

async function selectTool(page: Page, name: string) {
	await toolsMenu(page).click();
	await page.getByRole("menuitem", { name }).click();
}

/** Same-origin fetch from the shell page, so the cookie and Origin are real. */
function deployFilesCall(
	page: Page,
	slug: string,
	path: string,
	init: { method: string; body?: string },
): Promise<{ status: number; body: unknown }> {
	return page.evaluate(
		async ({ slug, path, init }) => {
			const response = await fetch(`/u/${slug}/api/deploy-files/${path}`, {
				method: init.method,
				...(init.body === undefined ? {} : { body: init.body }),
			});
			return {
				status: response.status,
				body: await response.json().catch(() => null),
			};
		},
		{ slug, path, init },
	);
}

test("BLine is not mounted until selected, then loads from /bline/?ws=<slug>", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const po = await openWorkspace(
		page,
		{ app, runtime, fakeVscode, fakeHalsim },
		"Bline Delivery",
	);
	await expect(po.blineFrameElement()).not.toBeAttached();

	await selectTool(page, "BLine");

	await expect(po.blineFrameElement()).toBeVisible();
	await expect(po.blineFrameElement()).toHaveAttribute(
		"src",
		`/bline/?ws=${po.slug}`,
	);
	await expect(po.blineIframe().locator("body")).toContainText(
		"BLine test dist",
	);
});

test("switching to another tool keeps BLine loaded, and Close tool(s) unmounts it", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const po = await openWorkspace(
		page,
		{ app, runtime, fakeVscode, fakeHalsim },
		"Bline Stays",
	);
	await selectTool(page, "BLine");
	const loads = await blineLoads(po);

	await selectTool(page, "PathPlanner");
	await expect(po.blineFrameElement()).not.toBeVisible();
	await expect(po.blineFrameElement()).toBeAttached();

	await selectTool(page, "BLine");
	await expect(po.blineFrameElement()).toBeVisible();
	expect(await blineLoads(po)).toBe(loads);

	await toolsMenu(page).click();
	await page.getByRole("menuitem", { name: "Close tool(s)" }).click();
	await expect(po.blineFrameElement()).not.toBeAttached();
});

test("autos files round-trip through the deploy-files API and stay out of PathPlanner's snapshot", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const po = await openWorkspace(
		page,
		{ app, runtime, fakeVscode, fakeHalsim },
		"Bline Files",
	);
	const config = '{"kinematic_constraints":{}}';
	const path = `${AUTOS}/paths/score.json`;

	for (const [file, contents] of [
		[`${AUTOS}/config.json`, config],
		[path, '{"path_elements":[]}'],
	] as const) {
		const put = await deployFilesCall(page, po.slug, file, {
			method: "PUT",
			body: contents,
		});
		expect(put.status).toBe(200);
	}

	const snapshot = await deployFilesCall(
		page,
		po.slug,
		`snapshot?root=${AUTOS}`,
		{ method: "GET" },
	);
	expect(snapshot.status).toBe(200);
	const files = (snapshot.body as { files: Array<{ path: string }> }).files;
	expect(files.map((f) => f.path).sort()).toEqual([
		`${AUTOS}/config.json`,
		path,
	]);

	const pathplannerSnapshot = await deployFilesCall(page, po.slug, "snapshot", {
		method: "GET",
	});
	expect(
		JSON.stringify((pathplannerSnapshot.body as { files: unknown[] }).files),
	).not.toContain(AUTOS);

	expect(
		(await deployFilesCall(page, po.slug, path, { method: "DELETE" })).status,
	).toBe(200);
	const after = await deployFilesCall(page, po.slug, `snapshot?root=${AUTOS}`, {
		method: "GET",
	});
	expect(
		(after.body as { files: Array<{ path: string }> }).files.map((f) => f.path),
	).toEqual([`${AUTOS}/config.json`]);
});

test("a project swap reloads the BLine iframe", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const po = await openWorkspace(
		page,
		{ app, runtime, fakeVscode, fakeHalsim },
		"Bline Swap",
	);
	await selectTool(page, "BLine");
	const loadsBefore = await blineLoads(po);

	await page.getByRole("button", { name: "Projects" }).click();
	await page.getByRole("menuitem", { name: "Switch project" }).click();
	const dialog = page.getByRole("dialog");
	await expect(
		dialog.getByRole("heading", { name: "Robot Starter" }),
	).toBeVisible();
	const robotCard = dialog
		.locator("div")
		.filter({ has: page.getByRole("heading", { name: "Robot Starter" }) })
		.filter({ has: page.getByRole("button", { name: "Load" }) })
		.last();

	await robotCard.getByRole("button", { name: "Load" }).click();
	await dialog.getByRole("button", { name: "Continue" }).click();
	await expect(dialog.getByText("Project ready")).toBeVisible({
		timeout: 15_000,
	});
	await dialog.getByRole("button", { name: "Done" }).click();

	await expect
		.poll(() => blineLoads(po), { timeout: 15_000 })
		.toBeGreaterThan(loadsBefore);
});
