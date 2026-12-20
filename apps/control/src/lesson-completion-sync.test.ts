import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { withApp } from "./__tests__/helpers";
import { DEMO_USER_ID } from "./auth/demo";
import { LessonCompletionSync } from "./lesson-completion-sync";
import type { AppStorage } from "./storage";

describe("LessonCompletionSync", () => {
	test("manual completion migration preserves queued desktop completions", async () => {
		const db = new Database(":memory:");
		try {
			db.exec(`
				CREATE TABLE user (id TEXT PRIMARY KEY);
				CREATE TABLE workspaces (id TEXT PRIMARY KEY);
				CREATE TABLE run_jobs (id TEXT PRIMARY KEY);
				CREATE TABLE lesson_completions (
					id TEXT PRIMARY KEY, run_job_id TEXT, student_id TEXT, workspace_id TEXT,
					module_id TEXT, lesson_title TEXT, completed_at TEXT, build_succeeded INTEGER,
					test_passed INTEGER, tests_total INTEGER, tests_passed INTEGER,
					tests_failed INTEGER, tests_skipped INTEGER, source TEXT, source_event_id TEXT
				);
				CREATE TABLE lesson_completion_sync_outbox (
					completion_id TEXT PRIMARY KEY REFERENCES lesson_completions(id) ON DELETE CASCADE,
					created_at TEXT NOT NULL
				);
				INSERT INTO user VALUES ('student');
				INSERT INTO lesson_completions VALUES
					('completion', NULL, 'student', NULL, 'lesson', 'Lesson', '2026-01-01',
					 1, 1, 1, 1, 0, 0, 'desktop', 'event');
				INSERT INTO lesson_completion_sync_outbox VALUES ('completion', '2026-01-01');
			`);
			db.exec(
				await Bun.file(
					new URL(
						"../migrations/016_manual_lesson_completions.sql",
						import.meta.url,
					),
				).text(),
			);
			db.exec("PRAGMA foreign_keys = ON");
			expect(
				db.query("SELECT source, tests_passed FROM lesson_completions").get(),
			).toEqual({ source: "desktop", tests_passed: 1 });
			expect(
				db
					.query("SELECT completion_id FROM lesson_completion_sync_outbox")
					.get(),
			).toEqual({ completion_id: "completion" });
			expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
		} finally {
			db.close();
		}
	});

	test("imports manual completions idempotently and isolates signed-in owners", async () => {
		const userId = "a".repeat(32);
		const completion = {
			id: `completion_${"b".repeat(32)}`,
			moduleId: "robot-starter",
			lessonTitle: "Robot Starter",
			completedAt: "2026-01-02T03:04:05.000Z",
			reason: "Verified by mentor",
		};
		await withApp(
			async (app) => {
				const sync = new LessonCompletionSync(
					app.storage,
					"x".repeat(43),
					"https://central.example",
					async () =>
						Response.json({ ok: true, userId, completions: [completion] }),
				);
				await sync.syncPending();
				await sync.syncPending();
				const row = app.storage.getLessonCompletion(
					DEMO_USER_ID as never,
					completion.moduleId,
				);
				expect(row).toMatchObject({
					source: "manual",
					manual_reason: completion.reason,
					completed_at: completion.completedAt,
				});
				expect(
					app.storage.db
						.query("SELECT count(*) AS count FROM lesson_completions")
						.get(),
				).toEqual({ count: 1 });
				app.storage.config.localIdentity = {
					...app.storage.config.localIdentity!,
					userId: "c".repeat(32),
				};
				expect(
					app.storage.getLessonCompletion(
						DEMO_USER_ID as never,
						completion.moduleId,
					),
				).toBeNull();
				await sync.syncPending();
				expect(
					app.storage.getLessonCompletion(
						DEMO_USER_ID as never,
						completion.moduleId,
					),
				).toBeNull();
			},
			{
				localIdentity: {
					userId,
					displayName: "Student",
					email: "student@example.test",
					avatarUrl: null,
					role: "student",
				},
			},
		);
	});

	test("keeps failed deliveries queued and removes successful deliveries", async () => {
		const pending = [
			{
				id: `completion_${"a".repeat(32)}`,
				module_id: "robot-starter",
				lesson_title: "Robot Starter",
				tests_total: 1,
				tests_passed: 1,
				tests_failed: 0,
				tests_skipped: 0,
				source_event_id: `completion_${"b".repeat(32)}`,
			},
		];
		const storage = {
			listPendingLessonCompletionSync: () => [...pending],
			markLessonCompletionSynced: (id: string) => {
				const index = pending.findIndex((item) => item.id === id);
				if (index !== -1) pending.splice(index, 1);
			},
		} as unknown as AppStorage;
		let failDelivery = true;
		const sync = new LessonCompletionSync(
			storage,
			"a".repeat(43),
			"https://central.example",
			async (input, init) => {
				expect(String(input)).toBe(
					"https://central.example/api/launcher/lesson-completions",
				);
				expect(new Headers(init?.headers).get("authorization")).toBe(
					`Bearer ${"a".repeat(43)}`,
				);
				return new Response(null, { status: failDelivery ? 503 : 200 });
			},
		);

		await sync.syncPending();
		expect(pending).toHaveLength(1);
		failDelivery = false;
		await sync.syncPending();
		expect(pending).toHaveLength(0);
	});
});
