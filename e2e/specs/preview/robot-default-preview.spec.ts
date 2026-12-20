import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ControlApp } from "../../../apps/control/src/app";
import { expect, test } from "../../fixtures/app";
import { loginAs } from "../../fixtures/auth";
import { seedPreviewProject } from "../../fixtures/preview-project";
import { seedRuntimeRunning } from "../../fixtures/runtime";

async function openRobotProject(
	app: ControlApp,
	workspaceId: string,
): Promise<void> {
	app.storage.db
		.query(
			"UPDATE workspaces SET current_module = ?, current_module_kind = ? WHERE id = ?",
		)
		.run("robot-starter", "robot", workspaceId);
}

async function waitForWorkspaceReady(
	page: import("@playwright/test").Page,
): Promise<void> {
	await expect(
		page.getByRole("dialog", { name: "Workspace setup in progress" }),
	).toBeHidden({ timeout: 30000 });
}

test.describe("robot project default Preview", () => {
	test("opens the README automatically when a robot project loads", async ({
		page,
		app,
		baseURL,
		runtime,
		fakeVscode,
		fakeHalsim,
	}) => {
		const login = await loginAs(page, app, { name: "robot-preview" });
		const workspace = app.storage.findWorkspaceBySlug(login.user.slug);
		if (!workspace) throw new Error("workspace missing after login");
		await seedPreviewProject(workspace.project_path);
		await openRobotProject(app, workspace.id);
		seedRuntimeRunning({
			runtime,
			workspaceId: workspace.id,
			fakeVscode,
			fakeHalsim,
		});

		await page.goto(`${baseURL}/u/${login.user.slug}/`);
		await waitForWorkspaceReady(page);

		await expect(page.locator('[data-pane="preview"]')).toBeVisible();
		await expect(
			page.frameLocator('[data-testid="preview-frame"]').locator("h1"),
		).toHaveText("Robot Project");
	});

	test("opens Preview and explains when no documents are available", async ({
		page,
		app,
		baseURL,
		runtime,
		fakeVscode,
		fakeHalsim,
	}) => {
		const login = await loginAs(page, app, { name: "robot-no-docs" });
		const workspace = app.storage.findWorkspaceBySlug(login.user.slug);
		if (!workspace) throw new Error("workspace missing after login");
		await mkdir(workspace.project_path, { recursive: true });
		await writeFile(join(workspace.project_path, "build.gradle"), "// robot\n");
		await openRobotProject(app, workspace.id);
		seedRuntimeRunning({
			runtime,
			workspaceId: workspace.id,
			fakeVscode,
			fakeHalsim,
		});

		await page.goto(`${baseURL}/u/${login.user.slug}/`);
		await waitForWorkspaceReady(page);

		await expect(page.locator('[data-pane="preview"]')).toBeVisible();
		await expect(
			page.getByText(
				"No Markdown or HTML files found. Add a document or generate a report, then refresh.",
			),
		).toBeVisible();
	});
});
