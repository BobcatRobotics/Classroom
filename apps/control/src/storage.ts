import { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type {
	ContainerRole,
	ContainerState,
	ManualLessonCompletion,
	UserId,
	WorkspaceId,
	WorkspaceSlug,
} from "@frc-coderunner/contracts";
import {
	addAllowlistEntry,
	loadAllowlist,
	setAllowlistPath,
} from "./auth/allowlist";
import { type Auth, createAuth } from "./auth/auth";
import type { ControlConfig, ControlConfigInput } from "./config";
import { loadControlConfig } from "./config";
import { getLogger } from "./logging";
import { applyMigrations } from "./migrations";

const log = getLogger("storage");

export type WorkspaceRow = {
	id: WorkspaceId;
	user_id: string;
	slug: WorkspaceSlug;
	project_path: string;
	created_at: string;
	last_accessed_at: string;
	current_module: string | null;
	current_module_kind: "plain-java" | "robot" | null;
};

export type ContainerLeaseRow = {
	workspace_id: WorkspaceId;
	nt4_port: number | null;
	halsim_port: number | null;
	vscode_container: string | null;
	vscode_port: number | null;
	code_state: ContainerState;
	last_used_at: string;
	created_at: string;
};

export type RunJobState = "building" | "running" | "failed" | "stopped";

export type RunJobRow = {
	id: string;
	workspace_id: WorkspaceId;
	state: RunJobState;
	requested_at: string;
	started_at: string | null;
	finished_at: string | null;
	exit_code: number | null;
	log_path: string | null;
	build_succeeded: 0 | 1;
	module_id: string | null;
	tests_total: number;
	tests_passed: number;
	tests_failed: number;
	tests_skipped: number;
};

export type LessonCompletionRow = {
	id: string;
	run_job_id: string | null;
	student_id: UserId;
	workspace_id: WorkspaceId | null;
	module_id: string;
	lesson_title: string;
	completed_at: string;
	build_succeeded: 1 | null;
	test_passed: 1 | null;
	tests_total: number | null;
	tests_passed: number | null;
	tests_failed: number | null;
	tests_skipped: number | null;
	source: "browser" | "desktop" | "manual";
	source_event_id: string | null;
	manual_reason: string | null;
	central_owner_id: string | null;
};

export type PendingLessonCompletionSync = {
	id: string;
	module_id: string;
	lesson_title: string;
	tests_total: number;
	tests_passed: number;
	tests_failed: number;
	tests_skipped: number;
	source_event_id: string;
};

/** Context returned by Better Auth session resolution + workspace lookup. */
export type AuthContext = {
	user: {
		id: string;
		email: string;
		name: string;
		rosterName: string | null;
		image: string | null;
		role: string;
		slug: string;
	};
	workspace: WorkspaceRow;
	session?: {
		token: string;
		idleExpiresAt: string;
		absoluteExpiresAt: string;
	};
};

export class SlugTakenError extends Error {
	constructor(slug: string) {
		super(`The coderunner name "${slug}" is already taken.`);
		this.name = "SlugTakenError";
	}
}

function randomId(prefix: "ws" | "run" | "completion"): string {
	return `${prefix}_${randomBytes(16).toString("hex")}`;
}

function nowIso(): string {
	return new Date().toISOString();
}

/** Canonical on-disk project path for a workspace. Single source of truth —
 * normalizeWorkspaceProjectPaths re-roots every DB row against it at boot. */
function projectPathFor(
	config: ControlConfig,
	workspaceId: WorkspaceId,
): string {
	return resolve(config.dataDir, "users", workspaceId, "project");
}

async function ensureWorkspaceFiles(
	config: ControlConfig,
	workspaceId: WorkspaceId,
): Promise<string> {
	const workspaceDir = resolve(config.dataDir, "users", workspaceId);
	const projectDir = projectPathFor(config, workspaceId);
	const homeDir = resolve(workspaceDir, "home");

	await mkdir(projectDir, { recursive: true });
	await mkdir(homeDir, { recursive: true, mode: 0o700 });
	await mkdir(resolve(workspaceDir, "logs", "runs"), { recursive: true });
	await mkdir(resolve(workspaceDir, "assets"), { recursive: true });

	try {
		await chmod(homeDir, 0o700);
	} catch {
		// Windows filesystems may ignore POSIX modes; the Linux Docker host enforces ownership at runtime.
	}

	// The project dir starts EMPTY: the student fills it from the lesson catalog
	// (or a GitHub import) via the picker on first login. No template seeding.
	return projectDir;
}

export class AppStorage {
	readonly config: ControlConfig;
	readonly db: Database;
	auth!: Auth;

	constructor(configInput: ControlConfigInput = {}) {
		this.config = loadControlConfig(configInput);
		mkdirSync(dirname(this.config.dbPath), { recursive: true });
		this.db = new Database(this.config.dbPath, { create: true });
		this.db.exec("PRAGMA foreign_keys = ON;");
	}

	async initialize(): Promise<void> {
		await mkdir(dirname(this.config.dbPath), { recursive: true });

		// 1. Run our migrations (including the Better Auth schema handoff).
		const applied = await applyMigrations(this.db, this.config.migrationsDir);
		log.info("storage initialized", {
			dbPath: this.config.dbPath,
			migrationsApplied: applied.length,
			migrationNames:
				applied.length > 0 ? applied.map((m) => m.name) : undefined,
		});

		// 2. Re-root persisted project paths under the current data directory.
		// project_path is always <dataDir>/users/<id>/project by construction, but
		// rows written by a differently-rooted deployment (host vs container, or a
		// restored backup) carry the old prefix. Docker mounts and file APIs use
		// the path the control plane sees now, so normalize eagerly.
		this.normalizeWorkspaceProjectPaths();

		// 3. Initialize allowlist
		setAllowlistPath(this.config.dataDir);
		await loadAllowlist();

		// 4. Create Better Auth instance and run its migrations
		this.auth = createAuth(this.db, this.config, {
			ensureWorkspace: async (userId, slug) => {
				await this.ensureWorkspaceForUser(userId, slug);
			},
			configureWorkspaceGitIdentity: async (userId, name, email) => {
				await this.configureWorkspaceGitIdentity(userId, name, email);
			},
		});
		const { getMigrations } = await import("better-auth/db/migration");
		const { runMigrations } = await getMigrations(this.auth.options);
		await runMigrations();

		// 5. Bootstrap admins from CODERUNNER_ADMIN_EMAIL. Runs after the allowlist
		// is loaded and the better-auth `user` table exists, so it can both seed
		// allowlist entries and promote an account that signed in before the env
		// was set. New accounts get the admin role via the user.create hook.
		await this.seedBootstrapAdmins();

		// 6. Warn if no auth providers are configured (skipped in demo mode).
		if (!this.config.demo) {
			const hasGitHub = Boolean(
				this.config.githubClientId && this.config.githubClientSecret,
			);
			const hasGoogle = Boolean(
				this.config.googleClientId && this.config.googleClientSecret,
			);
			if (!hasGitHub && !hasGoogle) {
				log.warn("no OAuth providers configured — login will not work", {
					baseUrl: this.config.baseUrl,
					hint: "Set GITHUB_CLIENT_ID/SECRET or GOOGLE_CLIENT_ID/SECRET in your .env",
				});
			} else {
				log.debug("oauth providers configured", {
					github: hasGitHub,
					google: hasGoogle,
				});
			}
		}
	}

	close(): void {
		this.db.close();
	}

	/**
	 * Seed the accounts named in CODERUNNER_ADMIN_EMAIL so a fresh deployment
	 * needs zero exec steps: each email is added to the allowlist (idempotent),
	 * and any existing non-admin account with that email is promoted. Accounts
	 * that have not signed in yet get the admin role from the user.create hook.
	 */
	private async seedBootstrapAdmins(): Promise<void> {
		for (const email of this.config.adminEmails) {
			await addAllowlistEntry("email", email);
			log.info("bootstrap admin allowlisted", { email });

			// config.adminEmails is lowercased; the stored email keeps whatever
			// case the OAuth provider returned, so match case-insensitively.
			const user = this.db
				.query("SELECT id, role FROM user WHERE lower(email) = ?")
				.get(email) as { id: string; role: string | null } | null;
			if (user && user.role !== "admin") {
				this.db
					.query("UPDATE user SET role = ?, updatedAt = ? WHERE id = ?")
					.run("admin", nowIso(), user.id);
				log.info("bootstrap admin promoted", { email });
			}
		}
	}

	private normalizeWorkspaceProjectPaths(): void {
		const rows = this.db
			.query("SELECT id, project_path FROM workspaces")
			.all() as Array<{ id: WorkspaceId; project_path: string }>;
		let updated = 0;
		for (const row of rows) {
			const canonical = projectPathFor(this.config, row.id);
			if (row.project_path !== canonical) {
				this.db
					.query("UPDATE workspaces SET project_path = ? WHERE id = ?")
					.run(canonical, row.id);
				updated += 1;
			}
		}
		if (updated > 0) {
			log.info("re-rooted workspace project paths", {
				updated,
				dataDir: this.config.dataDir,
			});
		}
	}

	findWorkspaceByUserId(userId: string): WorkspaceRow | null {
		return (
			(this.db
				.query("SELECT * FROM workspaces WHERE user_id = ?")
				.get(userId) as WorkspaceRow | null) ?? null
		);
	}

	findWorkspaceBySlug(slug: WorkspaceSlug): WorkspaceRow | null {
		return (
			(this.db
				.query("SELECT * FROM workspaces WHERE slug = ?")
				.get(slug) as WorkspaceRow | null) ?? null
		);
	}

	findWorkspaceById(workspaceId: WorkspaceId): WorkspaceRow | null {
		return (
			(this.db
				.query("SELECT * FROM workspaces WHERE id = ?")
				.get(workspaceId) as WorkspaceRow | null) ?? null
		);
	}

	isAccountDisabled(userId: string): boolean {
		const row = this.db
			.query("SELECT disabledAt FROM user WHERE id = ?")
			.get(userId) as { disabledAt: string | null } | null;
		return !row || row.disabledAt !== null;
	}

	getRosterName(userId: string): string | null {
		const row = this.db
			.query("SELECT rosterName FROM user WHERE id = ?")
			.get(userId) as { rosterName: string | null } | null;
		return row?.rosterName?.trim() || null;
	}

	setRosterName(userId: string, rosterName: string | null): void {
		const result = this.db
			.query("UPDATE user SET rosterName = ?, updatedAt = ? WHERE id = ?")
			.run(rosterName?.trim() || null, nowIso(), userId);
		if (result.changes !== 1) {
			throw new Error(`User ${userId} does not exist.`);
		}
	}

	/** Create a workspace for a Better Auth user (called on first login). */
	async ensureWorkspaceForUser(
		userId: string,
		slug: string,
	): Promise<WorkspaceRow> {
		const existing = this.findWorkspaceByUserId(userId);
		if (existing) {
			this.touchWorkspace(existing.id);
			return existing;
		}

		// Reserve the row first (slug uniqueness enforced by the DB), then
		// materialize project files. If two concurrent first-logins pick the
		// same base slug, the second INSERT loses the race on the UNIQUE
		// constraint and we retry with a suffix.
		const baseSlug = slug.slice(0, 40) || "student";
		const workspaceId = randomId("ws") as WorkspaceId;
		const timestamp = nowIso();
		const placeholderProjectPath = projectPathFor(this.config, workspaceId);

		let finalSlug: WorkspaceSlug | null = null;
		const MAX_ATTEMPTS = 16;
		for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
			const candidate =
				attempt === 0
					? (baseSlug as WorkspaceSlug)
					: (`${baseSlug.slice(0, 40 - `-${attempt}`.length)}-${attempt}` as WorkspaceSlug);

			if (this.findWorkspaceBySlug(candidate)) continue;

			try {
				const transaction = this.db.transaction(() => {
					this.db
						.query(
							"INSERT INTO workspaces (id, user_id, slug, project_path, created_at, last_accessed_at) VALUES (?, ?, ?, ?, ?, ?)",
						)
						.run(
							workspaceId,
							userId,
							candidate,
							placeholderProjectPath,
							timestamp,
							timestamp,
						);
					this.db
						.query("UPDATE user SET slug = ?, updatedAt = ? WHERE id = ?")
						.run(candidate, timestamp, userId);
				});
				transaction();
				finalSlug = candidate;
				break;
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				// Only retry on the slug uniqueness collision. Anything else (e.g.
				// a UNIQUE on user_id) means the caller is wrong, so rethrow.
				if (message.includes("workspaces.slug")) continue;
				throw error;
			}
		}

		if (!finalSlug) {
			throw new Error(
				`Could not allocate a unique workspace slug for base "${baseSlug}".`,
			);
		}

		try {
			const projectPath = await ensureWorkspaceFiles(this.config, workspaceId);
			if (projectPath !== placeholderProjectPath) {
				this.db
					.query("UPDATE workspaces SET project_path = ? WHERE id = ?")
					.run(projectPath, workspaceId);
			}
		} catch (error) {
			this.db.query("DELETE FROM workspaces WHERE id = ?").run(workspaceId);
			throw error;
		}

		const workspace = this.findWorkspaceById(workspaceId);
		if (!workspace) {
			throw new Error("Failed to reload newly created workspace.");
		}

		return workspace;
	}

	private async configureWorkspaceGitIdentity(
		userId: string,
		name: string,
		email: string,
	): Promise<void> {
		const workspace = this.findWorkspaceByUserId(userId);
		if (!workspace) throw new Error(`Workspace for user ${userId} not found.`);
		const homeDir = resolve(dirname(workspace.project_path), "home");
		const gitConfigPath = resolve(homeDir, ".gitconfig");
		const safeName = name.trim().replace(/[\r\n]+/gu, " ");
		const safeEmail = email.trim().replace(/[\r\n]+/gu, "");
		if (!safeName || !safeEmail) return;

		let existingName: string | null = null;
		let existingEmail: string | null = null;
		try {
			const existing = await readFile(gitConfigPath, "utf8");
			const userSection = existing.match(
				/(?:^|\n)\s*\[user\]\s*\n([\s\S]*?)(?=\n\s*\[[^\]]+\]|$)/i,
			)?.[1];
			existingName =
				userSection?.match(/^\s*name\s*=\s*(\S.*)$/im)?.[1]?.trim() ?? null;
			existingEmail =
				userSection?.match(/^\s*email\s*=\s*(\S.*)$/im)?.[1]?.trim() ?? null;
			if (
				existingName &&
				existingEmail?.toLowerCase() === safeEmail.toLowerCase()
			) {
				return;
			}
		} catch (error) {
			const code =
				error instanceof Error
					? (error as NodeJS.ErrnoException).code
					: undefined;
			if (code !== "ENOENT") throw error;
		}

		await writeFile(
			gitConfigPath,
			`[user]\n\tname = ${existingName ?? safeName}\n\temail = ${safeEmail}\n`,
			{ encoding: "utf8", mode: 0o600 },
		);
	}

	touchWorkspace(workspaceId: WorkspaceId): void {
		const timestamp = nowIso();
		this.db
			.query("UPDATE workspaces SET last_accessed_at = ? WHERE id = ?")
			.run(timestamp, workspaceId);
	}

	setCurrentModule(
		workspaceId: WorkspaceId,
		moduleId: string | null,
		kind: "plain-java" | "robot" | null,
	): void {
		this.db
			.query(
				"UPDATE workspaces SET current_module = ?, current_module_kind = ? WHERE id = ?",
			)
			.run(moduleId, kind, workspaceId);
	}

	getContainerLease(workspaceId: WorkspaceId): ContainerLeaseRow | null {
		return (
			(this.db
				.query("SELECT * FROM container_leases WHERE workspace_id = ?")
				.get(workspaceId) as ContainerLeaseRow | null) ?? null
		);
	}

	listLeasedPorts(
		role: ContainerRole,
		exceptWorkspaceId?: WorkspaceId,
	): number[] {
		const column =
			role === "sim"
				? "nt4_port"
				: role === "halsim"
					? "halsim_port"
					: "vscode_port";
		const rows = (
			exceptWorkspaceId
				? this.db
						.query(
							`SELECT ${column} AS port FROM container_leases WHERE ${column} IS NOT NULL AND workspace_id != ?`,
						)
						.all(exceptWorkspaceId)
				: this.db
						.query(
							`SELECT ${column} AS port FROM container_leases WHERE ${column} IS NOT NULL`,
						)
						.all()
		) as Array<{ port: number }>;
		return rows.map((row) => row.port);
	}

	clearReservedPort(
		role: ContainerRole,
		workspaceId: WorkspaceId,
		port: number,
	): void {
		const timestamp = nowIso();
		if (role === "sim") {
			this.db
				.query(
					`
            UPDATE container_leases
            SET nt4_port = NULL,
                code_state = ?,
                last_used_at = ?
            WHERE workspace_id = ?
              AND nt4_port = ?
          `,
				)
				.run("error", timestamp, workspaceId, port);
		} else if (role === "halsim") {
			this.db
				.query(
					`
            UPDATE container_leases
            SET halsim_port = NULL,
                code_state = ?,
                last_used_at = ?
            WHERE workspace_id = ?
              AND halsim_port = ?
          `,
				)
				.run("error", timestamp, workspaceId, port);
		} else {
			this.db
				.query(
					`
            UPDATE container_leases
            SET vscode_port = NULL,
                code_state = ?,
                last_used_at = ?
            WHERE workspace_id = ?
              AND vscode_port = ?
          `,
				)
				.run("error", timestamp, workspaceId, port);
		}
	}

	upsertCodeContainerLease(input: {
		workspaceId: WorkspaceId;
		containerName: string;
		simPort: number | null;
		vscodePort: number | null;
		halsimPort: number | null;
		state: ContainerState;
	}): ContainerLeaseRow {
		const timestamp = nowIso();
		this.db
			.query(
				`
          INSERT INTO container_leases (
            workspace_id,
            vscode_container,
            nt4_port,
            vscode_port,
            halsim_port,
            code_state,
            last_used_at,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(workspace_id) DO UPDATE SET
            vscode_container = excluded.vscode_container,
            nt4_port = excluded.nt4_port,
            vscode_port = excluded.vscode_port,
            halsim_port = excluded.halsim_port,
            code_state = excluded.code_state,
            last_used_at = excluded.last_used_at
        `,
			)
			.run(
				input.workspaceId,
				input.containerName,
				input.simPort,
				input.vscodePort,
				input.halsimPort,
				input.state,
				timestamp,
				timestamp,
			);

		const lease = this.getContainerLease(input.workspaceId);
		if (!lease) {
			throw new Error(
				`Failed to reload container lease for workspace ${input.workspaceId}.`,
			);
		}
		return lease;
	}

	touchContainerLeaseActivity(workspaceId: WorkspaceId): void {
		const timestamp = nowIso();
		this.db
			.query(
				"UPDATE container_leases SET last_used_at = ? WHERE workspace_id = ?",
			)
			.run(timestamp, workspaceId);
	}

	listAllWorkspacesWithLeases(): Array<{
		workspace: WorkspaceRow;
		user: {
			id: string;
			name: string;
			email: string;
			role: string;
			slug: string | null;
		};
		lease: ContainerLeaseRow | null;
	}> {
		const rows = this.db
			.query(
				`
          SELECT
            w.id AS w_id, w.user_id AS w_user_id, w.slug AS w_slug,
            w.project_path AS w_project_path, w.created_at AS w_created_at,
            w.last_accessed_at AS w_last_accessed_at,
            w.current_module AS w_current_module,
            w.current_module_kind AS w_current_module_kind,
            u.id AS u_id,
            COALESCE(NULLIF(TRIM(u.rosterName), ''), u.name) AS u_name,
            u.email AS u_email,
            u.role AS u_role, u.slug AS u_slug,
            cl.workspace_id AS cl_workspace_id, cl.nt4_port,
            cl.vscode_container, cl.vscode_port, cl.halsim_port, cl.code_state AS cl_code_state,
            cl.last_used_at AS cl_last_used_at, cl.created_at AS cl_created_at
          FROM workspaces w
          LEFT JOIN user u ON u.id = w.user_id
          LEFT JOIN container_leases cl ON cl.workspace_id = w.id
          ORDER BY w.last_accessed_at DESC
        `,
			)
			.all() as Array<{
			w_id: WorkspaceId;
			w_user_id: string;
			w_slug: WorkspaceSlug;
			w_project_path: string;
			w_created_at: string;
			w_last_accessed_at: string;
			w_current_module: string | null;
			w_current_module_kind: "plain-java" | "robot" | null;
			u_id: string | null;
			u_name: string | null;
			u_email: string | null;
			u_role: string | null;
			u_slug: string | null;
			cl_workspace_id: WorkspaceId | null;
			nt4_port: number | null;
			halsim_port: number | null;
			vscode_container: string | null;
			vscode_port: number | null;
			cl_code_state: ContainerState | null;
			cl_last_used_at: string | null;
			cl_created_at: string | null;
		}>;

		return rows.map((row) => ({
			workspace: {
				id: row.w_id,
				user_id: row.w_user_id,
				slug: row.w_slug,
				project_path: row.w_project_path,
				created_at: row.w_created_at,
				last_accessed_at: row.w_last_accessed_at,
				current_module: row.w_current_module,
				current_module_kind: row.w_current_module_kind,
			},
			user: {
				id: row.u_id ?? row.w_user_id,
				name: row.u_name ?? "Unknown",
				email: row.u_email ?? "",
				role: row.u_role ?? "student",
				slug: row.u_slug,
			},
			lease: row.cl_workspace_id
				? {
						workspace_id: row.cl_workspace_id,
						nt4_port: row.nt4_port,
						halsim_port: row.halsim_port,
						vscode_container: row.vscode_container,
						vscode_port: row.vscode_port,
						code_state: (row.cl_code_state ?? "missing") as ContainerState,
						last_used_at: row.cl_last_used_at!,
						created_at: row.cl_created_at!,
					}
				: null,
		}));
	}

	listIdleWorkspaceIds(idleMinutes: number): WorkspaceId[] {
		const cutoff = new Date(Date.now() - idleMinutes * 60_000).toISOString();
		const rows = this.db
			.query(
				`
          SELECT w.id
          FROM workspaces w
          JOIN container_leases cl ON cl.workspace_id = w.id
          WHERE w.last_accessed_at < ?
            AND cl.code_state IN ('running', 'starting')
        `,
			)
			.all(cutoff) as Array<{ id: WorkspaceId }>;
		return rows.map((row) => row.id);
	}

	createRunJob(input: {
		workspaceId: WorkspaceId;
		logPath: string;
		moduleId?: string | null;
		id?: string;
	}): RunJobRow {
		const id = input.id ?? randomId("run");
		const timestamp = nowIso();
		this.db
			.query(
				`
          INSERT INTO run_jobs (
            id,
            workspace_id,
						module_id,
            state,
            requested_at,
            log_path
          )
					VALUES (?, ?, ?, ?, ?, ?)
        `,
			)
			.run(
				id,
				input.workspaceId,
				input.moduleId ?? null,
				"building",
				timestamp,
				input.logPath,
			);

		const row = this.getRunJob(id);
		if (!row) {
			throw new Error(`Failed to reload run job ${id}.`);
		}
		return row;
	}

	getRunJob(id: string): RunJobRow | null {
		return (
			(this.db
				.query("SELECT * FROM run_jobs WHERE id = ?")
				.get(id) as RunJobRow | null) ?? null
		);
	}

	getLatestRunJobForWorkspace(workspaceId: WorkspaceId): RunJobRow | null {
		return (
			(this.db
				.query(
					`
            SELECT *
            FROM run_jobs
            WHERE workspace_id = ?
            ORDER BY requested_at DESC
            LIMIT 1
          `,
				)
				.get(workspaceId) as RunJobRow | null) ?? null
		);
	}

	listOrphanableRunJobs(): RunJobRow[] {
		return this.db
			.query(
				`
          SELECT *
          FROM run_jobs
          WHERE state IN ('building', 'running')
            AND finished_at IS NULL
          ORDER BY requested_at ASC
        `,
			)
			.all() as RunJobRow[];
	}

	updateRunJob(input: {
		id: string;
		state: RunJobState;
		started?: boolean;
		finished?: boolean;
		exitCode?: number | null;
	}): RunJobRow {
		const timestamp = nowIso();
		const existing = this.getRunJob(input.id);
		if (!existing) {
			throw new Error(`Run job ${input.id} does not exist.`);
		}

		this.db
			.query(
				`
          UPDATE run_jobs
          SET
            state = ?,
            started_at = ?,
            finished_at = ?,
            exit_code = ?
          WHERE id = ?
        `,
			)
			.run(
				input.state,
				input.started
					? (existing.started_at ?? timestamp)
					: existing.started_at,
				input.finished
					? (existing.finished_at ?? timestamp)
					: existing.finished_at,
				input.exitCode === undefined ? existing.exit_code : input.exitCode,
				input.id,
			);

		const row = this.getRunJob(input.id);
		if (!row) {
			throw new Error(`Failed to reload run job ${input.id}.`);
		}
		return row;
	}

	setRunTestResults(
		runId: string,
		results: {
			total: number;
			passed: number;
			failed: number;
			skipped: number;
		},
	): void {
		this.db
			.query(
				`
          UPDATE run_jobs
          SET build_succeeded = 1, tests_total = ?, tests_passed = ?,
              tests_failed = ?, tests_skipped = ?
          WHERE id = ?
        `,
			)
			.run(
				results.total,
				results.passed,
				results.failed,
				results.skipped,
				runId,
			);
	}

	getLatestQualifyingRun(input: {
		workspaceId: WorkspaceId;
		moduleId: string;
	}): RunJobRow | null {
		return (
			(this.db
				.query(
					`
							WITH latest_run AS (
								SELECT r.*
								FROM run_jobs r
								WHERE r.workspace_id = ? AND r.module_id = ?
								ORDER BY r.requested_at DESC, r.rowid DESC
								LIMIT 1
							)
							SELECT *
							FROM latest_run
							WHERE build_succeeded = 1
								AND tests_failed = 0 AND tests_skipped = 0
								AND tests_passed = tests_total
								AND state IN ('running', 'stopped')
            `,
				)
				.get(input.workspaceId, input.moduleId) as RunJobRow | null) ?? null
		);
	}

	getLessonCompletion(
		studentId: UserId,
		moduleId: string,
	): LessonCompletionRow | null {
		return (
			(this.db
				.query(
					`SELECT * FROM lesson_completions
					 WHERE student_id = ? AND module_id = ?
					   AND (central_owner_id IS NULL OR central_owner_id = ?)
					 ORDER BY (source = 'manual') DESC, completed_at ASC LIMIT 1`,
				)
				.get(
					studentId,
					moduleId,
					this.config.localIdentity?.userId ?? null,
				) as LessonCompletionRow | null) ?? null
		);
	}

	createManualLessonCompletion(input: {
		studentId: UserId;
		moduleId: string;
		lessonTitle: string;
		reason: string | null;
	}): LessonCompletionRow | null {
		return this.db.transaction(() => {
			if (this.getLessonCompletion(input.studentId, input.moduleId))
				return null;
			return this.db
				.query(
					`INSERT INTO lesson_completions
					 (id, student_id, module_id, lesson_title, completed_at, source, manual_reason)
					 VALUES (?, ?, ?, ?, ?, 'manual', ?) RETURNING *`,
				)
				.get(
					randomId("completion"),
					input.studentId,
					input.moduleId,
					input.lessonTitle,
					nowIso(),
					input.reason,
				) as LessonCompletionRow;
		})();
	}

	importManualLessonCompletions(
		studentId: UserId,
		centralUserId: string,
		completions: ManualLessonCompletion[],
	): void {
		this.db.transaction(() => {
			for (const completion of completions) {
				this.db
					.query(
						`INSERT INTO lesson_completions
						 (id, student_id, module_id, lesson_title, completed_at, source,
						  source_event_id, manual_reason, central_owner_id)
						 VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?)
						 ON CONFLICT (central_owner_id, source_event_id)
						   WHERE source = 'manual' AND central_owner_id IS NOT NULL
						 DO UPDATE SET lesson_title = excluded.lesson_title,
						   completed_at = excluded.completed_at, manual_reason = excluded.manual_reason`,
					)
					.run(
						randomId("completion"),
						studentId,
						completion.moduleId,
						completion.lessonTitle,
						completion.completedAt,
						completion.id,
						completion.reason,
						centralUserId,
					);
			}
		})();
	}

	createLessonCompletion(input: {
		studentId: UserId;
		workspaceId: WorkspaceId;
		moduleId: string;
		lessonTitle: string;
	}): LessonCompletionRow | null {
		const create = this.db.transaction(() => {
			const existing = this.getLessonCompletion(
				input.studentId,
				input.moduleId,
			);
			if (existing) return existing;

			const run = this.getLatestQualifyingRun({
				workspaceId: input.workspaceId,
				moduleId: input.moduleId,
			});
			if (!run) return null;

			const id = randomId("completion");
			const completedAt = nowIso();
			const source = this.config.centralRuntimeTicket ? "desktop" : "browser";
			this.db
				.query(
					`
              INSERT INTO lesson_completions (
                id, run_job_id, student_id, workspace_id, module_id,
                lesson_title, completed_at, build_succeeded, test_passed,
								tests_total, tests_passed, tests_failed, tests_skipped,
								source, source_event_id
              )
							VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?)
            `,
				)
				.run(
					id,
					run.id,
					input.studentId,
					input.workspaceId,
					input.moduleId,
					input.lessonTitle,
					completedAt,
					run.tests_total,
					run.tests_passed,
					run.tests_failed,
					run.tests_skipped,
					source,
					source === "desktop" ? id : null,
				);
			if (source === "desktop") {
				this.db
					.query(
						"INSERT INTO lesson_completion_sync_outbox (completion_id, created_at) VALUES (?, ?)",
					)
					.run(id, completedAt);
			}
			return this.db
				.query("SELECT * FROM lesson_completions WHERE id = ?")
				.get(id) as LessonCompletionRow;
		});
		return create();
	}

	createDesktopLessonCompletion(input: {
		studentId: UserId;
		eventId: string;
		moduleId: string;
		lessonTitle: string;
		testsTotal: number;
		testsPassed: number;
		testsFailed: number;
		testsSkipped: number;
	}): LessonCompletionRow {
		const create = this.db.transaction(() => {
			const existing = this.db
				.query(
					"SELECT * FROM lesson_completions WHERE student_id = ? AND source = 'desktop' AND source_event_id = ?",
				)
				.get(input.studentId, input.eventId) as LessonCompletionRow | null;
			if (existing) return existing;

			const existingForModule = this.getLessonCompletion(
				input.studentId,
				input.moduleId,
			);
			if (existingForModule) return existingForModule;

			const id = randomId("completion");
			const completedAt = nowIso();
			const completion = this.db
				.query(
					`INSERT INTO lesson_completions (
					id, student_id, module_id, lesson_title, completed_at,
					build_succeeded, test_passed, tests_total, tests_passed,
					tests_failed, tests_skipped, source, source_event_id
					) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, 'desktop', ?)
					RETURNING *`,
				)
				.get(
					id,
					input.studentId,
					input.moduleId,
					input.lessonTitle,
					completedAt,
					input.testsTotal,
					input.testsPassed,
					input.testsFailed,
					input.testsSkipped,
					input.eventId,
				) as LessonCompletionRow | null;
			if (!completion) throw new Error("Unable to store desktop completion.");
			return completion;
		});
		return create();
	}

	listPendingLessonCompletionSync(): PendingLessonCompletionSync[] {
		return this.db
			.query(
				`SELECT c.id, c.module_id, c.lesson_title, c.tests_total,
					c.tests_passed, c.tests_failed, c.tests_skipped,
					c.source_event_id
				 FROM lesson_completion_sync_outbox o
				 JOIN lesson_completions c ON c.id = o.completion_id
				 ORDER BY o.created_at ASC LIMIT 50`,
			)
			.all() as PendingLessonCompletionSync[];
	}

	markLessonCompletionSynced(completionId: string): void {
		this.db
			.query(
				"DELETE FROM lesson_completion_sync_outbox WHERE completion_id = ?",
			)
			.run(completionId);
	}

	// --- Runtime config ---

	getRuntimeConfig(key: string): string | null {
		const row = this.db
			.query("SELECT value FROM runtime_config WHERE key = ?")
			.get(key) as { value: string } | null;
		return row?.value ?? null;
	}

	setRuntimeConfig(key: string, value: string): void {
		this.db
			.query(
				`INSERT INTO runtime_config (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
			)
			.run(key, value, nowIso());
	}

	getEffectiveMaxActiveContainers(): number {
		const override = this.getRuntimeConfig("max_active_containers");
		if (override !== null) {
			const parsed = Number(override);
			if (Number.isInteger(parsed) && parsed >= 1) {
				return parsed;
			}
		}
		return this.config.maxActiveContainers;
	}
}

export async function createStorage(
	configInput: ControlConfigInput = {},
): Promise<AppStorage> {
	const storage = new AppStorage(configInput);
	await storage.initialize();
	return storage;
}
