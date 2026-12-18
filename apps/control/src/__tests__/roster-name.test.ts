import { describe, expect, test } from "bun:test";
import { cookieFrom, login, withApp, workspaceBySlug } from "./helpers";

describe("roster names", () => {
	test("saves, displays, clears, and uses the roster name in reports", async () => {
		await withApp(async (app) => {
			const studentCookie = cookieFrom(await login(app, "alice"));
			const sessionUrl = "http://localhost/u/alice/api/session";
			const profileUrl = "http://localhost/u/alice/api/profile";

			const initialSession = await app.fetch(
				new Request(sessionUrl, { headers: { cookie: studentCookie } }),
			);
			expect(initialSession.status).toBe(200);
			expect(await initialSession.json()).toMatchObject({
				user: {
					displayName: "alice",
					rosterName: null,
					canEditRosterName: true,
				},
			});

			const update = await app.fetch(
				new Request(profileUrl, {
					method: "PATCH",
					headers: {
						cookie: studentCookie,
						"content-type": "application/json",
					},
					body: JSON.stringify({ rosterName: "  Alice Student  " }),
				}),
			);
			expect(update.status).toBe(200);
			expect(await update.json()).toEqual({
				ok: true,
				rosterName: "Alice Student",
				displayName: "Alice Student",
			});

			const adminCookie = cookieFrom(
				await login(app, "coach", { role: "admin" }),
			);
			const workspace = workspaceBySlug(app, "alice");
			const student = app.storage.db
				.query("SELECT id FROM user WHERE email = ?")
				.get("alice@test.local") as { id: string };
			app.storage.db
				.query(
					`INSERT INTO lesson_completions (
						id, run_job_id, student_id, workspace_id, module_id, lesson_title,
						completed_at, build_succeeded, test_passed, tests_total,
						tests_passed, tests_failed, tests_skipped, source
					) VALUES (?, NULL, ?, ?, ?, ?, ?, 1, 1, 1, 1, 0, 0, 'browser')`,
				)
				.run(
					"completion_roster_name",
					student.id,
					workspace.id,
					"robot-starter",
					"Robot Starter",
					new Date().toISOString(),
				);

			const report = await app.fetch(
				new Request(
					"http://localhost/admin/lesson-completions?page=1&pageSize=20",
					{ headers: { cookie: adminCookie } },
				),
			);
			expect(report.status).toBe(200);
			expect(await report.json()).toMatchObject({
				rows: [{ user_name: "Alice Student" }],
			});

			const reportOptions = await app.fetch(
				new Request("http://localhost/admin/lesson-completions/options", {
					headers: { cookie: adminCookie },
				}),
			);
			expect(await reportOptions.json()).toMatchObject({
				users: [{ name: "Alice Student" }],
			});

			const userReport = await app.fetch(
				new Request("http://localhost/admin/users", {
					headers: { cookie: adminCookie },
				}),
			);
			const userReportBody = (await userReport.json()) as {
				users: Array<{
					id: string;
					displayName: string;
					rosterName: string | null;
				}>;
			};
			expect(
				userReportBody.users.find((user) => user.id === student.id),
			).toMatchObject({
				displayName: "Alice Student",
				rosterName: "Alice Student",
			});

			const status = await app.fetch(
				new Request("http://localhost/admin/status", {
					headers: { cookie: adminCookie },
				}),
			);
			expect(status.status).toBe(200);
			const statusBody = (await status.json()) as {
				workspaces: Array<{
					workspace: { slug: string };
					user: { displayName: string };
				}>;
			};
			expect(
				statusBody.workspaces.find((entry) => entry.workspace.slug === "alice")
					?.user.displayName,
			).toBe("Alice Student");

			const cleared = await app.fetch(
				new Request(profileUrl, {
					method: "PATCH",
					headers: {
						cookie: studentCookie,
						"content-type": "application/json",
					},
					body: JSON.stringify({ rosterName: " \t " }),
				}),
			);
			expect(cleared.status).toBe(200);
			expect(await cleared.json()).toMatchObject({
				rosterName: null,
				displayName: "alice",
			});

			const sessionAfterClear = await app.fetch(
				new Request(sessionUrl, { headers: { cookie: studentCookie } }),
			);
			expect(await sessionAfterClear.json()).toMatchObject({
				user: { displayName: "alice", rosterName: null },
			});

			const reportAfterClear = await app.fetch(
				new Request(
					"http://localhost/admin/lesson-completions?page=1&pageSize=20",
					{ headers: { cookie: adminCookie } },
				),
			);
			expect(await reportAfterClear.json()).toMatchObject({
				rows: [{ user_name: "alice" }],
			});
		});
	});

	test("rejects oversized names and edits to another user's workspace", async () => {
		await withApp(async (app) => {
			const studentCookie = cookieFrom(await login(app, "alice"));

			const oversized = await app.fetch(
				new Request("http://localhost/u/alice/api/profile", {
					method: "PATCH",
					headers: {
						cookie: studentCookie,
						"content-type": "application/json",
					},
					body: JSON.stringify({ rosterName: "a".repeat(81) }),
				}),
			);
			expect(oversized.status).toBe(400);

			await login(app, "bob");
			const forbidden = await app.fetch(
				new Request("http://localhost/u/bob/api/profile", {
					method: "PATCH",
					headers: {
						cookie: studentCookie,
						"content-type": "application/json",
					},
					body: JSON.stringify({ rosterName: "Not Alice" }),
				}),
			);
			expect(forbidden.status).toBe(403);
		});
	});

	test("central browser profile editing is unavailable in desktop and demo modes", async () => {
		await withApp(
			async (app) => {
				const response = await app.fetch(
					new Request("http://localhost/u/demo/api/profile", {
						method: "PATCH",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ rosterName: "Local name" }),
					}),
				);
				expect(response.status).toBe(403);
			},
			{
				demo: true,
				localIdentity: {
					displayName: "Student Example",
					email: "student@example.test",
					avatarUrl: null,
					role: "student",
				},
			},
		);
	});
});
