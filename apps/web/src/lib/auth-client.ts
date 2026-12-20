import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
	baseURL: window.location.origin,
});

export function clearPersistedAuthState(): void {
	try {
		window.localStorage.clear();
	} catch {}
	try {
		window.sessionStorage.clear();
	} catch {}
}

export async function signOutCodeRunner(localLogout = false): Promise<void> {
	try {
		await authClient.signOut();
	} finally {
		clearPersistedAuthState();
		window.location.assign(localLogout ? "/login?logout=1" : "/login");
	}
}
