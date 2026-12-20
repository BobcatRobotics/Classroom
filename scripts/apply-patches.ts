import { readdir } from "node:fs/promises";
import { resolve } from "node:path";

type CommandResult = {
	exitCode: number;
	stdout: string;
	stderr: string;
};

async function git(
	root: string,
	args: string[],
	allowFailure = false,
): Promise<CommandResult> {
	const subprocess = Bun.spawn(["git", "-C", root, ...args], {
		stdout: "pipe",
		stderr: "pipe",
	});
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(subprocess.stdout).text(),
		new Response(subprocess.stderr).text(),
		subprocess.exited,
	]);

	if (!allowFailure && exitCode !== 0) {
		const detail = stderr.trim() || stdout.trim() || `exit ${exitCode}`;
		throw new Error(`git -C ${root} ${args.join(" ")} failed: ${detail}`);
	}

	return { exitCode, stdout, stderr };
}

async function patchFiles(patchDir: string): Promise<string[]> {
	const entries = await readdir(patchDir, { withFileTypes: true });
	return entries
		.filter((entry) => entry.isFile() && entry.name.endsWith(".patch"))
		.map((entry) => resolve(patchDir, entry.name))
		.sort((left, right) => left.localeCompare(right));
}

/**
 * Applies every `*.patch` in `patchDir`, in name order, to the git checkout at
 * `root`. A patch that is already applied is skipped, so this is idempotent.
 */
export async function applyPatches(
	root: string,
	patchDir: string,
	label: string,
): Promise<void> {
	const patches = await patchFiles(patchDir);
	if (patches.length === 0) {
		throw new Error(`No ${label} patches found in ${patchDir}.`);
	}

	for (const patch of patches) {
		const check = await git(root, ["apply", "--check", patch], true);
		if (check.exitCode === 0) {
			await git(root, ["apply", patch]);
			console.log(`Applied ${patch}`);
			continue;
		}

		const reverseCheck = await git(
			root,
			["apply", "--reverse", "--check", patch],
			true,
		);
		if (reverseCheck.exitCode === 0) {
			console.log(`Already applied ${patch}`);
			continue;
		}

		const detail =
			check.stderr.trim() ||
			reverseCheck.stderr.trim() ||
			"patch did not apply cleanly";
		throw new Error(`Unable to apply ${patch}: ${detail}`);
	}
}
