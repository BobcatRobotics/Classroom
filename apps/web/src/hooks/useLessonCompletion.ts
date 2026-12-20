import { useCallback, useEffect, useRef, useState } from "react";
import {
	type LessonCompletionStatusResponse,
	lessonCompletionResponseSchema,
	lessonCompletionStatusResponseSchema,
	type SimStatusResponse,
} from "@/lib/contracts";

type CompletionState = {
	status: LessonCompletionStatusResponse | null;
	eligible: boolean;
	completed: boolean;
	loading: boolean;
	marking: boolean;
	message: string | null;
	mark: () => Promise<void>;
};

export function useLessonCompletion(
	workspaceSlug: string | null,
	moduleId: string | null,
	enabled: boolean,
	currentRun: SimStatusResponse["run"] | null,
	sessionNonce: number,
): CompletionState {
	const [loadedStatus, setLoadedStatus] = useState<{
		sessionKey: string;
		status: LessonCompletionStatusResponse;
	} | null>(null);
	const [loading, setLoading] = useState(false);
	const [marking, setMarking] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const loadRequestRef = useRef(0);
	const [freshRun, setFreshRun] = useState<{
		sessionKey: string;
		runId: string;
	} | null>(null);
	const sessionKeyRef = useRef<string | null>(null);
	const lastSeenRun = useRef<{
		sessionKey: string;
		runId: string | null;
	} | null>(null);
	const sessionKey =
		enabled && workspaceSlug && moduleId
			? `${workspaceSlug}:${moduleId}:${sessionNonce}`
			: null;
	const runId = currentRun?.runId ?? null;
	const runStatus = currentRun?.status ?? "idle";
	const refreshKey = `${sessionKey ?? ""}:${runId ?? ""}:${runStatus}`;
	sessionKeyRef.current = sessionKey;
	const status =
		loadedStatus?.sessionKey === sessionKey ? loadedStatus.status : null;

	useEffect(() => {
		if (!sessionKey) {
			lastSeenRun.current = null;
			setFreshRun(null);
			return;
		}
		if (!currentRun) return;

		if (lastSeenRun.current?.sessionKey !== sessionKey) {
			lastSeenRun.current = { sessionKey, runId };
			setFreshRun(null);
			return;
		}

		if (lastSeenRun.current.runId !== runId) {
			lastSeenRun.current = { sessionKey, runId };
			setFreshRun(runId ? { sessionKey, runId } : null);
		}
	}, [currentRun, runId, sessionKey]);

	const load = useCallback(async () => {
		const requestId = ++loadRequestRef.current;
		if (!workspaceSlug || !enabled || !sessionKey) {
			setLoadedStatus(null);
			setLoading(false);
			return;
		}
		const requestSessionKey = sessionKey;
		setLoading(true);
		try {
			const response = await fetch(
				`/u/${workspaceSlug}/api/completion/status`,
				{ credentials: "same-origin" },
			);
			if (!response.ok) throw new Error("Unable to check lesson completion.");
			const result = lessonCompletionStatusResponseSchema.parse(
				await response.json(),
			);
			if (
				requestId === loadRequestRef.current &&
				sessionKeyRef.current === requestSessionKey
			) {
				setLoadedStatus({ sessionKey: requestSessionKey, status: result });
			}
		} catch (error) {
			if (
				requestId === loadRequestRef.current &&
				sessionKeyRef.current === requestSessionKey
			) {
				setMessage(
					error instanceof Error
						? error.message
						: "Unable to check completion.",
				);
			}
		} finally {
			if (requestId === loadRequestRef.current) setLoading(false);
		}
	}, [enabled, sessionKey, workspaceSlug]);

	useEffect(() => {
		void refreshKey;
		setMessage(null);
		void load();
	}, [load, refreshKey]);

	useEffect(() => {
		if (!sessionKey) return;
		const timer = setInterval(() => void load(), 15_000);
		return () => clearInterval(timer);
	}, [load, sessionKey]);

	const eligible =
		freshRun?.sessionKey === sessionKey &&
		freshRun.runId === runId &&
		status?.eligible === true &&
		status.run?.id === freshRun.runId;
	const completed =
		status?.completion !== null && status?.completion !== undefined;

	const mark = useCallback(async () => {
		if (!workspaceSlug || !sessionKey || !eligible || completed) return;
		setMarking(true);
		setMessage(null);
		try {
			const response = await fetch(`/u/${workspaceSlug}/api/completion/mark`, {
				method: "POST",
				credentials: "same-origin",
			});
			if (!response.ok) {
				const body = (await response.json().catch(() => null)) as {
					error?: string;
				} | null;
				throw new Error(body?.error ?? "Unable to mark lesson complete.");
			}
			const result = lessonCompletionResponseSchema.parse(
				await response.json(),
			);
			loadRequestRef.current += 1;
			setLoading(false);
			setLoadedStatus({
				sessionKey,
				status: {
					ok: true,
					eligible: false,
					reason: null,
					completion: result.completion,
					run: status?.run ?? null,
				},
			});
			setMessage("Lesson marked complete.");
		} catch (error) {
			setMessage(
				error instanceof Error
					? error.message
					: "Unable to mark lesson complete.",
			);
		} finally {
			setMarking(false);
		}
	}, [completed, eligible, sessionKey, status?.run, workspaceSlug]);

	return { status, eligible, completed, loading, marking, message, mark };
}
