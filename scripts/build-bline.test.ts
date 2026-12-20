import { describe, expect, test } from "bun:test";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageBLineDist } from "./build-bline";

async function exists(path: string): Promise<boolean> {
	return access(path).then(
		() => true,
		() => false,
	);
}

describe("BLine dist staging", () => {
	test("copies the build and drops the PWA-only files", async () => {
		const root = await mkdtemp(join(tmpdir(), "coderunner-bline-"));
		try {
			const source = join(root, "build");
			await mkdir(join(source, "assets"), { recursive: true });
			await mkdir(join(source, "offline"), { recursive: true });
			for (const file of [
				"index.html",
				"assets/app.js",
				"sw.js",
				"_headers",
				"offline/manifest.json",
			]) {
				await writeFile(join(source, file), "x");
			}

			const target = join(root, "dist", "bline");
			await mkdir(target, { recursive: true });
			await writeFile(join(target, "stale.js"), "x");
			await stageBLineDist(source, target);

			expect(await exists(join(target, "index.html"))).toBe(true);
			expect(await exists(join(target, "assets", "app.js"))).toBe(true);
			expect(await exists(join(target, "stale.js"))).toBe(false);
			for (const dropped of ["sw.js", "_headers", "offline"]) {
				expect(await exists(join(target, dropped))).toBe(false);
			}
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	test("rejects a build directory without index.html", async () => {
		const root = await mkdtemp(join(tmpdir(), "coderunner-bline-"));
		try {
			await expect(
				stageBLineDist(join(root, "missing"), join(root, "out")),
			).rejects.toThrow("index.html");
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});
});
