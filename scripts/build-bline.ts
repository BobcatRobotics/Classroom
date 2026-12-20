import { cp, rm, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { applyBLinePatches, blineRoot } from "./apply-bline-patches";

const repoRoot = resolve(import.meta.dirname, "..");
const buildOutputDir = resolve(blineRoot, "dist");
const distDir = resolve(repoRoot, "dist", "bline");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

/** Served path prefix; the control plane mounts the editor at /bline/. */
const BASE_PATH = "/bline/";

/**
 * Upstream's offline-PWA files. CodeRunner never registers the service worker
 * (a worker would cache stale editor builds across logins), so they are dead
 * weight in the image.
 */
const PWA_ONLY_ENTRIES = ["sw.js", "offline", "_headers"];

async function exists(path: string): Promise<boolean> {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

async function run(
	command: string,
	args: string[],
	options: { cwd?: string } = {},
): Promise<void> {
	console.log(`\n> ${command} ${args.join(" ")}`);
	const subprocess = Bun.spawn([command, ...args], {
		...(options.cwd === undefined ? {} : { cwd: options.cwd }),
		stdout: "inherit",
		stderr: "inherit",
		stdin: "ignore",
	});
	const exitCode = await subprocess.exited;
	if (exitCode !== 0) {
		throw new Error(
			`${command} ${args.join(" ")} failed with exit ${exitCode}.`,
		);
	}
}

/** Copies a Vite build into the serve directory, dropping the PWA-only files. */
export async function stageBLineDist(
	source = buildOutputDir,
	target = distDir,
): Promise<void> {
	if (!(await exists(resolve(source, "index.html")))) {
		throw new Error(`Expected a BLine build with index.html at ${source}.`);
	}
	await rm(target, { recursive: true, force: true });
	await cp(source, target, { recursive: true });
	await Promise.all(
		PWA_ONLY_ENTRIES.map((entry) =>
			rm(resolve(target, entry), { recursive: true, force: true }),
		),
	);
}

async function main(): Promise<void> {
	if (!(await exists(resolve(blineRoot, "package.json")))) {
		throw new Error(
			"vendor/BLine-Web/package.json not found. Run git submodule update --init --recursive.",
		);
	}
	await applyBLinePatches();

	console.log(`Building BLine editor from ${blineRoot}`);
	if (Bun.env.BLINE_SKIP_NPM_INSTALL === "1") {
		console.log("Skipping npm ci because BLINE_SKIP_NPM_INSTALL=1.");
	} else {
		await run(npmCommand, ["ci", "--no-audit", "--no-fund"], {
			cwd: blineRoot,
		});
	}
	// `npm run build` is `tsc -b && vite build`; the flag reaches `vite build`.
	await run(npmCommand, ["run", "build", "--", "--base", BASE_PATH], {
		cwd: blineRoot,
	});
	await stageBLineDist();
	console.log(`\nBLine editor staged at ${distDir}`);
}

if (import.meta.main) {
	try {
		await main();
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
