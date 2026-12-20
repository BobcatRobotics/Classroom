import { useEffect, useState } from "react";
import { signOutCodeRunner } from "@/lib/auth-client";
import type { SessionResponse } from "@/lib/contracts";

type LoadState =
	| { status: "loading" }
	| { status: "ready"; workspaceSlug: string; session: SessionResponse }
	| { status: "error"; workspaceSlug: string; message: string };

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		credentials: "same-origin",
		...init,
	});
	if (!response.ok) {
		let detail = `${response.status} ${response.statusText || "request failed"}`;
		try {
			const body = (await response.json()) as { error?: unknown };
			if (typeof body.error === "string") {
				detail = body.error;
			}
		} catch {
			// Preserve the HTTP status when the server did not return an API error body.
		}
		throw new Error(detail);
	}
	return (await response.json()) as T;
}

export function useSession(workspaceSlug: string | null, reloadKey = 0) {
	const [state, setState] = useState<LoadState>({ status: "loading" });

	// Load session on mount, and whenever `reloadKey` changes (e.g. after a
	// project swap, so currentModule / currentModuleKind / projectEmpty update).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `reloadKey` is a manual refetch trigger.
	useEffect(() => {
		if (!workspaceSlug) {
			return;
		}

		const slug = workspaceSlug;
		let cancelled = false;

		async function loadSession() {
			try {
				const session = await fetchJson<SessionResponse>(
					`/u/${slug}/api/session`,
				);
				if (!cancelled) {
					setState({ status: "ready", workspaceSlug: slug, session });
				}
			} catch (error) {
				const message =
					error instanceof Error ? error.message : "Unable to load workspace.";
				if (!cancelled) {
					setState({ status: "error", workspaceSlug: slug, message });
				}
			}
		}

		void loadSession();
		return () => {
			cancelled = true;
		};
	}, [workspaceSlug, reloadKey]);

	// Workspace activity heartbeat every 60s for idle-container accounting.
	const localLogout = state.status === "ready" && state.session.demo === true;
	const absoluteExpiresAt =
		state.status === "ready"
			? state.session.sessionPolicy?.absoluteExpiresAt
			: undefined;
	useEffect(() => {
		if (!workspaceSlug) return;
		let activityPending = false;
		let idleTimeout: number | undefined;
		let absoluteTimeout: number | undefined;
		const activityListeners: Array<{
			event: keyof WindowEventMap;
			listener: EventListener;
		}> = [];
		if (state.status === "ready") {
			const absoluteMs = absoluteExpiresAt
				? Date.parse(absoluteExpiresAt) - Date.now()
				: 8 * 60 * 60 * 1000;
			if (absoluteMs > 0) {
				absoluteTimeout = window.setTimeout(() => {
					void signOutCodeRunner(localLogout);
				}, absoluteMs);
			}

			const resetIdleTimer = () => {
				activityPending = true;
				if (idleTimeout !== undefined) window.clearTimeout(idleTimeout);
				idleTimeout = window.setTimeout(
					() => void signOutCodeRunner(localLogout),
					30 * 60 * 1000,
				);
			};
			const events = ["pointerdown", "keydown", "touchstart"] as const;
			for (const event of events) {
				const listener: EventListener = () => resetIdleTimer();
				activityListeners.push({ event, listener });
				window.addEventListener(event, listener, { passive: true });
			}
			resetIdleTimer();
		}

		const sendHeartbeat = (closing = false) => {
			void fetch(`/u/${workspaceSlug}/api/heartbeat`, {
				method: "POST",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ closing, active: activityPending }),
				keepalive: true,
			});
			activityPending = false;
		};

		const onPageHide = () => sendHeartbeat(true);

		sendHeartbeat();
		const interval = window.setInterval(() => sendHeartbeat(), 60_000);
		window.addEventListener("pagehide", onPageHide);
		return () => {
			window.clearInterval(interval);
			window.removeEventListener("pagehide", onPageHide);
			for (const { event, listener } of activityListeners) {
				window.removeEventListener(event, listener);
			}
			if (idleTimeout !== undefined) window.clearTimeout(idleTimeout);
			if (absoluteTimeout !== undefined) window.clearTimeout(absoluteTimeout);
		};
	}, [workspaceSlug, state.status, localLogout, absoluteExpiresAt]);

	if (!workspaceSlug) {
		return { status: "error", message: "Workspace route is invalid." } as const;
	}
	if (state.status !== "loading" && state.workspaceSlug !== workspaceSlug) {
		return { status: "loading" } as const;
	}
	return state;
}

export type { LoadState };
