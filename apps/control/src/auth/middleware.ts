/**
 * Auth middleware helpers — default-deny session gating.
 *
 * These replace the old per-route `authFromRequest` + `resolveWorkspaceRequest`
 * with centralized helpers backed by Better Auth.
 */

import type { WorkspaceSlug } from "@frc-coderunner/contracts";
import { getLogger } from "../logging";
import type { AppStorage, AuthContext } from "../storage";
import { getDemoSession } from "./demo";

const log = getLogger("auth");

export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const SESSION_ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000;

export type SessionPolicy = {
	idleExpiresAt: string;
	absoluteExpiresAt: string;
};

function sessionPolicyForToken(
	storage: AppStorage,
	token: string,
): SessionPolicy | null {
	const now = Date.now();
	let policy = storage.db
		.query(
			"SELECT idle_expires_at, absolute_expires_at FROM session_policy WHERE token = ?",
		)
		.get(token) as {
		idle_expires_at: string;
		absolute_expires_at: string;
	} | null;
	if (!policy) {
		const idleExpiresAt = new Date(now + SESSION_IDLE_TIMEOUT_MS).toISOString();
		const absoluteExpiresAt = new Date(
			now + SESSION_ABSOLUTE_TIMEOUT_MS,
		).toISOString();
		storage.db
			.query(
				"INSERT INTO session_policy (token, idle_expires_at, absolute_expires_at) VALUES (?, ?, ?)",
			)
			.run(token, idleExpiresAt, absoluteExpiresAt);
		policy = {
			idle_expires_at: idleExpiresAt,
			absolute_expires_at: absoluteExpiresAt,
		};
	}
	const result = {
		idleExpiresAt: policy.idle_expires_at,
		absoluteExpiresAt: policy.absolute_expires_at,
	};
	if (
		Date.parse(result.idleExpiresAt) <= now ||
		Date.parse(result.absoluteExpiresAt) <= now
	) {
		storage.db.query("DELETE FROM session_policy WHERE token = ?").run(token);
		return null;
	}
	return result;
}

export function touchSessionActivity(storage: AppStorage, token: string): void {
	const idleExpiresAt = new Date(
		Date.now() + SESSION_IDLE_TIMEOUT_MS,
	).toISOString();
	storage.db
		.query("UPDATE session_policy SET idle_expires_at = ? WHERE token = ?")
		.run(idleExpiresAt, token);
}

/** Resolve a Better Auth session from the incoming request. Returns null if no valid session. */
export async function getSessionFromRequest(
	storage: AppStorage,
	request: Request,
): Promise<{
	user: {
		id: string;
		email: string;
		name: string;
		image: string | null;
		role: string;
		slug: string;
	};
	session: { token: string };
	policy?: SessionPolicy;
} | null> {
	if (storage.config.demo || storage.config.localIdentity) {
		return getDemoSession(storage.config.localIdentity);
	}
	try {
		const session = await storage.auth.api.getSession({
			headers: request.headers,
		});
		if (!session) {
			log.trace("getSession: no session");
			return null;
		}

		const policy = sessionPolicyForToken(storage, session.session.token);
		if (!policy) {
			await storage.auth.api.signOut({
				headers: request.headers,
			});
			log.warn("session expired", { reason: "idle-or-absolute" });
			return null;
		}

		const user = session.user as {
			id: string;
			email: string;
			name: string;
			image?: string | null;
			role?: string;
			slug?: string;
		};
		if (storage.isAccountDisabled(user.id)) {
			log.warn("disabled account session rejected", { userId: user.id });
			return null;
		}
		log.trace("getSession: ok", { userId: user.id, role: user.role });
		return {
			user: {
				id: user.id,
				email: user.email,
				name: user.name,
				image: user.image ?? null,
				role: (user.role as string) ?? "student",
				slug: (user.slug as string) ?? "",
			},
			session: { token: session.session.token },
			policy,
		};
	} catch (err) {
		log.warn("getSession threw", {
			err: err instanceof Error ? err : new Error(String(err)),
		});
		return null;
	}
}

/** Require a valid session. Returns the session or a 401 Response. */
export async function requireSession(
	storage: AppStorage,
	request: Request,
): Promise<
	| {
			user: {
				id: string;
				email: string;
				name: string;
				image: string | null;
				role: string;
				slug: string;
			};
			session: { token: string };
			policy?: SessionPolicy;
	  }
	| Response
> {
	const session = await getSessionFromRequest(storage, request);
	if (!session) {
		return new Response("Unauthorized", { status: 401 });
	}
	return session;
}

/** Require session + workspace ownership. Returns AuthContext or error Response. */
export async function requireWorkspaceOwnership(
	storage: AppStorage,
	request: Request,
	slug: string,
): Promise<AuthContext | Response> {
	const session = await getSessionFromRequest(storage, request);
	if (!session) {
		return new Response("Unauthorized", { status: 401 });
	}

	const workspace = storage.findWorkspaceBySlug(slug as WorkspaceSlug);
	if (!workspace || workspace.user_id !== session.user.id) {
		log.warn("workspace ownership rejected", {
			slug,
			userId: session.user.id,
			reason: !workspace ? "not-found" : "mismatch",
		});
		return new Response("Workspace is not available for this session.", {
			status: 403,
		});
	}

	storage.touchWorkspace(workspace.id);

	return {
		user: {
			...session.user,
			rosterName: storage.getRosterName(session.user.id),
		},
		workspace,
		...(session.policy
			? {
					session: {
						token: session.session.token,
						...session.policy,
					},
				}
			: {}),
	};
}

/** Require admin role. Returns session or error Response. Honors ADMIN_TOKEN as break-glass. */
export async function requireAdmin(
	storage: AppStorage,
	request: Request,
): Promise<
	| {
			user: {
				id: string;
				email: string;
				name: string;
				image: string | null;
				role: string;
				slug: string;
			};
	  }
	| Response
> {
	// Break-glass: ADMIN_TOKEN header
	const adminToken = storage.config.adminToken;
	if (adminToken) {
		const authHeader = request.headers.get("authorization");
		if (authHeader === `Bearer ${adminToken}`) {
			log.info("admin auth via break-glass token");
			return {
				user: {
					id: "<admin-token>",
					email: "<admin-token>",
					name: "Admin Token",
					image: null,
					role: "admin",
					slug: "",
				},
			};
		}
	}

	const session = await getSessionFromRequest(storage, request);
	if (session && session.user.role === "admin") {
		log.debug("admin auth via session", { userId: session.user.id });
		return session;
	}

	if (!session) {
		log.warn("admin route rejected: unauthorized");
		return new Response("Unauthorized", { status: 401 });
	}

	log.warn("admin route rejected: forbidden", {
		userId: session.user.id,
		role: session.user.role,
	});
	return new Response("Forbidden", { status: 403 });
}

function normalizeHost(host: string): string {
	return host
		.trim()
		.toLowerCase()
		.replace(/^\[(.*)\]$/u, "$1");
}

function isLoopbackHost(host: string): boolean {
	const normalized = normalizeHost(host);
	return (
		normalized === "localhost" ||
		normalized === "127.0.0.1" ||
		normalized === "::1"
	);
}

export function isAllowedWebSocketOrigin(
	request: Request,
	baseUrl: string,
): boolean {
	const origin = request.headers.get("origin");
	if (!origin) {
		// Non-browser clients often omit Origin. Browser WebSocket requests include it,
		// so cross-site hijacking is still blocked by the checks below.
		return true;
	}

	try {
		const originUrl = new URL(origin);
		const expectedUrl = new URL(baseUrl);
		if (normalizeHost(originUrl.host) === normalizeHost(expectedUrl.host)) {
			return true;
		}

		// Local development commonly mixes localhost and 127.0.0.1 while keeping
		// the same control plane; allow those loopback aliases only in loopback dev.
		return (
			isLoopbackHost(originUrl.hostname) && isLoopbackHost(expectedUrl.hostname)
		);
	} catch {
		return false;
	}
}

export function requireWebSocketOrigin(
	request: Request,
	baseUrl: string,
): Response | null {
	if (isAllowedWebSocketOrigin(request, baseUrl)) {
		return null;
	}
	log.warn("ws origin rejected", {
		origin: request.headers.get("origin"),
		baseUrl,
	});
	return new Response("WebSocket origin is not allowed.", { status: 403 });
}
