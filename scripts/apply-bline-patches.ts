import { resolve } from "node:path";
import { applyPatches } from "./apply-patches";

const repoRoot = resolve(import.meta.dirname, "..");
export const blineRoot = resolve(repoRoot, "vendor", "BLine-Web");
const patchDir = resolve(repoRoot, "patches", "bline");

export async function applyBLinePatches(): Promise<void> {
	await applyPatches(blineRoot, patchDir, "BLine-Web");
}

if (import.meta.main) {
	try {
		await applyBLinePatches();
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
