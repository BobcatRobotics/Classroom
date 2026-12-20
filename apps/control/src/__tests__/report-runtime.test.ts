import { describe, expect, test } from "bun:test";
import { cookieFrom, login, withApp } from "./helpers";

describe("session reporting metadata", () => {
	for (const runtime of [
		{ kind: "browser" as const, version: "v2027.0.8" },
		{ kind: "desktop" as const, version: "2027.0.8" },
		{ kind: "browser" as const, version: null },
	]) {
		test(`returns ${runtime.kind} version ${runtime.version ?? "unknown"}`, async () => {
			await withApp(
				async (app) => {
					const cookie = cookieFrom(await login(app, "alice"));
					const response = await app.fetch(
						new Request("http://localhost/u/alice/api/session", {
							headers: { cookie },
						}),
					);
					expect(response.status).toBe(200);
					expect(await response.json()).toMatchObject({ runtime });
				},
				{ runtimeKind: runtime.kind, runtimeVersion: runtime.version },
			);
		});
	}
});
