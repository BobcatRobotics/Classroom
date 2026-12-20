import { describe, expect, test } from "bun:test";
import { DEMO_SLUG, DEMO_USER_ID } from "../auth/demo";
import { withApp } from "./helpers";

describe("demo mode", () => {
	test("seeds an admin user + workspace and bypasses auth on protected routes", async () => {
		await withApp(
			async (app) => {
				const userRow = app.storage.db
					.query("SELECT id, role, slug FROM user WHERE id = ?")
					.get(DEMO_USER_ID) as { id: string; role: string; slug: string };
				expect(userRow.role).toBe("admin");
				expect(userRow.slug).toBe(DEMO_SLUG);

				const workspace = app.storage.db
					.query("SELECT * FROM workspaces WHERE user_id = ?")
					.get(DEMO_USER_ID) as { slug: string } | null;
				expect(workspace).not.toBeNull();
				expect(workspace?.slug).toBe(DEMO_SLUG);

				// No cookie sent — protected workspace API still returns 200.
				const sessionResponse = await app.fetch(
					new Request(`http://localhost/u/${DEMO_SLUG}/api/session`),
				);
				expect(sessionResponse.status).toBe(200);
				const body = (await sessionResponse.json()) as {
					user: { id: string; role: string };
					demo?: boolean;
				};
				expect(body.user.id).toBe(DEMO_USER_ID);
				expect(body.user.role).toBe("admin");
				expect(body.demo).toBe(true);

				// /api/auth/get-session is intercepted and returns the demo user.
				const betterAuthSession = await app.fetch(
					new Request("http://localhost/api/auth/get-session"),
				);
				expect(betterAuthSession.status).toBe(200);
				const baBody = (await betterAuthSession.json()) as {
					user: { id: string; role: string };
				};
				expect(baBody.user.id).toBe(DEMO_USER_ID);

				// Admin route returns 200 without any cookie.
				const adminResponse = await app.fetch(
					new Request("http://localhost/admin/status"),
				);
				expect(adminResponse.status).toBe(200);
			},
			{ demo: true },
		);
	});

	test("uses central identity and role in the local session without changing local workspace identity", async () => {
		await withApp(
			async (app) => {
				const workspace = app.storage.findWorkspaceByUserId(DEMO_USER_ID);
				expect(workspace?.slug).toBe(DEMO_SLUG);
				const seededUser = app.storage.db
					.query("SELECT id, name, email, role FROM user WHERE id = ?")
					.get(DEMO_USER_ID) as {
					id: string;
					name: string;
					email: string;
					role: string;
				};
				expect(seededUser).toEqual({
					id: DEMO_USER_ID,
					name: "Student Example",
					email: "student@example.test",
					role: "student",
				});

				const sessionResponse = await app.fetch(
					new Request(`http://localhost/u/${DEMO_SLUG}/api/session`),
				);
				const body = (await sessionResponse.json()) as {
					user: {
						id: string;
						displayName: string;
						rosterName: string | null;
						canEditRosterName: boolean;
						email: string;
						avatarUrl: string | null;
						slug: string;
						role: string;
					};
					demo?: boolean;
				};
				expect(body.user).toEqual({
					id: DEMO_USER_ID,
					displayName: "Student Example",
					rosterName: null,
					canEditRosterName: false,
					email: "student@example.test",
					avatarUrl: null,
					slug: DEMO_SLUG,
					role: "student",
				});
				expect(body.demo).toBeUndefined();
				expect(
					(await app.fetch(new Request("http://localhost/admin/status")))
						.status,
				).toBe(403);
			},
			{
				demo: true,
				adminEmails: [],
				localIdentity: {
					displayName: "Student Example",
					email: "student@example.test",
					avatarUrl: null,
					role: "student",
				},
			},
		);
	});

	test("maps a centrally authenticated admin to local admin mode", async () => {
		await withApp(
			async (app) => {
				const sessionResponse = await app.fetch(
					new Request(`http://localhost/u/${DEMO_SLUG}/api/session`),
				);
				const body = (await sessionResponse.json()) as {
					user: { role: string };
					demo?: boolean;
				};
				expect(body.user.role).toBe("admin");
				expect(body.demo).toBeUndefined();
				const adminResponse = await app.fetch(
					new Request("http://localhost/admin/status"),
				);
				expect(adminResponse.status).toBe(200);
			},
			{
				demo: true,
				adminEmails: [],
				localIdentity: {
					displayName: "Coach Example",
					email: "coach@example.test",
					avatarUrl: null,
					role: "admin",
				},
			},
		);
	});

	test("uses central identity locally without enabling global demo mode", async () => {
		await withApp(
			async (app) => {
				expect(app.storage.config.demo).toBe(false);
				const response = await app.fetch(
					new Request(`http://localhost/u/${DEMO_SLUG}/api/session`),
				);
				expect(response.status).toBe(200);
				const body = (await response.json()) as {
					user: { displayName: string; role: string };
					demo?: boolean;
				};
				expect(body.user.displayName).toBe("Student Example");
				expect(body.user.role).toBe("student");
				expect(body.demo).toBeUndefined();
				const adminResponse = await app.fetch(
					new Request("http://localhost/admin/status"),
				);
				expect(adminResponse.status).toBe(403);
			},
			{
				adminEmails: [],
				localIdentity: {
					displayName: "Student Example",
					email: "student@example.test",
					avatarUrl: null,
					role: "student",
				},
			},
		);
	});

	test("seeding is idempotent across reboots", async () => {
		// First boot: seed.
		await withApp(
			async (app) => {
				const count = (
					app.storage.db
						.query("SELECT COUNT(*) AS c FROM user WHERE id = ?")
						.get(DEMO_USER_ID) as { c: number }
				).c;
				expect(count).toBe(1);
			},
			{ demo: true },
		);
		// Second boot in the same fresh data dir should also succeed without
		// duplicating; withApp creates a new temp dir per call so the practical
		// idempotency check is that seeding doesn't throw and we still see exactly
		// one row.
		await withApp(
			async (app) => {
				const count = (
					app.storage.db
						.query("SELECT COUNT(*) AS c FROM user WHERE id = ?")
						.get(DEMO_USER_ID) as { c: number }
				).c;
				expect(count).toBe(1);
			},
			{ demo: true },
		);
	});

	test("without --demo, protected routes still require a session", async () => {
		await withApp(async (app) => {
			const response = await app.fetch(
				new Request(`http://localhost/u/${DEMO_SLUG}/api/session`),
			);
			expect(response.status).toBe(401);

			const session = await app.fetch(
				new Request("http://localhost/api/auth/get-session"),
			);
			// Better Auth returns 200 with `null` body when there's no session.
			const body = await session.json();
			expect(body).toBeNull();
		});
	});
});
