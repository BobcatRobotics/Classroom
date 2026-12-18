/**
 * Better Auth instance — the single source of truth for authentication.
 *
 * Creates and configures the betterAuth instance with:
 * - SQLite database (shared with AppStorage)
 * - GitHub + Google OAuth providers
 * - Custom user fields: role, slug
 * - Email allowlist enforcement via hooks
 * - 14-day session expiry with daily refresh
 */

import type { Database } from "bun:sqlite";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import type { ControlConfig } from "../config";
import { getLogger } from "../logging";
import { isEmailAllowed, reloadAllowlist } from "./allowlist";
import { buildSocialProviders } from "./providers";

const log = getLogger("auth");

/**
 * Reload allowlist.json from disk before enforcing it, so CLI edits
 * (`coderunner allowlist add`) take effect on the next sign-in attempt
 * without requiring the admin-panel Reload button or a restart. A stale
 * cache is an acceptable fallback for a malformed file — a hard sign-in
 * crash is not.
 */
async function refreshAllowlistBeforeCheck(): Promise<void> {
	try {
		await reloadAllowlist();
	} catch (error) {
		log.warn("allowlist reload failed, using cached allowlist", {
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

export function slugFromEmail(email: string): string {
	const local = email.split("@")[0] ?? "student";
	return (
		local
			.toLowerCase()
			.normalize("NFKD")
			.replace(/[\u0300-\u036f]/gu, "")
			.replace(/[^a-z0-9_-]+/gu, "-")
			.replace(/-+/gu, "-")
			.replace(/^[-_]+|[-_]+$/gu, "")
			.slice(0, 40) || "student"
	);
}

export type AuthCallbacks = {
	/** Called after OAuth callback for new users to create their workspace. */
	ensureWorkspace: (userId: string, slug: string) => Promise<void>;
	configureWorkspaceGitIdentity: (
		userId: string,
		name: string,
		email: string,
	) => Promise<void>;
};

function hasGithubAccount(db: Database, userId: string): boolean {
	const account = db
		.query("SELECT 1 FROM account WHERE userId = ? AND providerId = ? LIMIT 1")
		.get(userId, "github");
	return Boolean(account);
}

async function githubPrimaryEmail(
	db: Database,
	userId: string,
	fallback: string,
): Promise<string> {
	const account = db
		.query(
			"SELECT accessToken FROM account WHERE userId = ? AND providerId = ? LIMIT 1",
		)
		.get(userId, "github") as { accessToken: string | null } | null;
	if (!account?.accessToken) return fallback;

	try {
		const response = await fetch("https://api.github.com/user/emails", {
			headers: {
				Accept: "application/vnd.github+json",
				Authorization: `Bearer ${account.accessToken}`,
				"X-GitHub-Api-Version": "2022-11-28",
				"User-Agent": "CodeRunner",
			},
		});
		if (!response.ok) throw new Error(`GitHub returned ${response.status}.`);
		const emails = (await response.json()) as Array<{
			email?: string;
			primary?: boolean;
			verified?: boolean;
		}>;
		return (
			emails.find((entry) => entry.primary && entry.verified && entry.email)
				?.email ?? fallback
		);
	} catch (error) {
		log.warn("could not resolve GitHub primary email", {
			userId,
			err: error instanceof Error ? error.message : String(error),
		});
		return fallback;
	}
}

export function createAuth(
	db: Database,
	config: ControlConfig,
	callbacks: AuthCallbacks,
) {
	const socialProviders = config.demo ? {} : buildSocialProviders(config);

	const options: BetterAuthOptions = {
		database: db,
		baseURL: config.baseUrl,
		basePath: "/api/auth",
		secret: config.sessionSecret,
		socialProviders,
		session: {
			expiresIn: 14 * 24 * 60 * 60, // 14 days in seconds
			updateAge: 24 * 60 * 60, // refresh session expiry daily
			cookieCache: {
				enabled: true,
				maxAge: 5 * 60, // 5 minutes
			},
		},
		user: {
			additionalFields: {
				role: {
					type: "string",
					required: false,
					defaultValue: "student",
					input: false,
				},
				disabledAt: {
					type: "string",
					required: false,
					input: false,
				},
				slug: {
					type: "string",
					required: false,
					input: false,
				},
				rosterName: {
					type: "string",
					required: false,
					input: false,
				},
			},
		},
		advanced: {
			cookiePrefix: "frc",
			cookies: {
				session_token: {
					name: "coderunner_session",
				},
			},
		},
		databaseHooks: {
			user: {
				create: {
					before: async (user) => {
						// Enforce allowlist on new user creation
						await refreshAllowlistBeforeCheck();
						if (!isEmailAllowed(user.email)) {
							log.warn("new user rejected: not on allowlist", {
								email: user.email,
							});
							throw new APIError("FORBIDDEN", {
								message:
									"Your email is not on the roster. Ask your coach to add you.",
							});
						}
						const slug = slugFromEmail(user.email);
						const role = config.adminEmails.includes(user.email.toLowerCase())
							? "admin"
							: "student";
						log.info("creating new user", { email: user.email, slug, role });
						return {
							data: {
								...user,
								slug,
								role,
							},
						};
					},
				},
			},
		},
		hooks: {
			after: createAuthMiddleware(async (ctx) => {
				// Enforce account disablement on returning users. The allowlist is
				// checked when a user is created, not on every later sign-in.
				if (ctx.path === "/callback/:id") {
					const newSession = ctx.context.newSession;
					if (
						newSession &&
						(newSession.user as { disabledAt?: string | null }).disabledAt
					) {
						log.warn("oauth callback rejected: account disabled", {
							userId: newSession.user.id,
						});
						// Revoke the session that was just created
						await ctx.context.internalAdapter.deleteSession(
							newSession.session.token,
						);
						throw new APIError("FORBIDDEN", {
							message: "This CodeRunner account has been disabled.",
						});
					}

					// Create workspace if this is the user's first login
					if (newSession) {
						const user = newSession.user as {
							id: string;
							slug?: string;
						};
						const slug = user.slug ?? slugFromEmail(newSession.user.email);
						log.info("oauth callback ok", {
							userId: user.id,
							email: newSession.user.email,
							slug,
						});
						await callbacks.ensureWorkspace(user.id, slug);
						if (hasGithubAccount(db, user.id)) {
							try {
								const gitEmail = await githubPrimaryEmail(
									db,
									user.id,
									newSession.user.email,
								);
								await callbacks.configureWorkspaceGitIdentity(
									user.id,
									newSession.user.name,
									gitEmail,
								);
							} catch (error) {
								log.warn("could not configure workspace Git identity", {
									userId: user.id,
									err: error instanceof Error ? error.message : String(error),
								});
							}
						}
					}
				}
			}),
		},
	};

	return betterAuth(options);
}

export type Auth = ReturnType<typeof createAuth>;
