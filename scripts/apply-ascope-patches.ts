import { resolve } from "node:path";
import { applyPatches } from "./apply-patches";

const repoRoot = resolve(import.meta.dirname, "..");
const ascopeRoot = resolve(repoRoot, "vendor", "AdvantageScope");
const patchDir = resolve(repoRoot, "patches", "advantagescope");

export async function applyAdvantageScopePatches(): Promise<void> {
	await applyPatches(ascopeRoot, patchDir, "AdvantageScope");
}

if (import.meta.main) {
	try {
		await applyAdvantageScopePatches();
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
