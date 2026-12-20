import { expect, test } from "../../fixtures/app";
import { loginAs } from "../../fixtures/auth";
import {
	seedRuntimeRunning,
	seedWorkspaceProject,
} from "../../fixtures/runtime";

test("the workspace reporting menu links to a prefilled issue", async ({
	page,
	app,
	runtime,
	fakeVscode,
	fakeHalsim,
}) => {
	const session = await loginAs(page, app, { name: "Reporter" });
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

	await page.goto(`/u/${session.user.slug}/`);
	await expect(
		page.getByRole("button", { name: /report a problem/i }),
	).toBeVisible();
	await page.getByRole("button", { name: /report a problem/i }).click();
	const link = page.getByRole("menuitem", { name: "CodeRunner" });
	await expect(link).toHaveAttribute("href", /environment%3A\+browser/);
	const url = new URL((await link.getAttribute("href")) ?? "");
	expect(url.pathname).toBe("/BobcatRobotics/Classroom/issues/new");
	expect(url.searchParams.get("body")).toContain(
		"- CodeRunner environment: browser",
	);
	expect(url.searchParams.get("title")).toBe("[CodeRunner] ");
});
