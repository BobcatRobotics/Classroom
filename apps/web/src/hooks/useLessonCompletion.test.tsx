import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { SimStatusResponse } from "@/lib/contracts";
import { useLessonCompletion } from "./useLessonCompletion";

function statusResponse(
	eligible: boolean,
	runId: string | null,
	completion: {
		id: string;
		completedAt: string;
		moduleId: string;
	} | null = null,
): Response {
	return new Response(
		JSON.stringify({
			ok: true,
			eligible,
			reason: eligible ? null : "Start the robot and pass all tests.",
			completion,
			run: runId
				? {
						id: runId,
						testsTotal: 2,
						testsPassed: eligible ? 2 : 1,
						testsFailed: eligible ? 0 : 1,
						testsSkipped: 0,
					}
				: null,
		}),
		{ headers: { "content-type": "application/json" } },
	);
}

function markResponse(): Response {
	return new Response(
		JSON.stringify({
			ok: true,
			completion: {
				id: "completion_1",
				completedAt: new Date(0).toISOString(),
				moduleId: "robot-starter",
			},
		}),
		{ headers: { "content-type": "application/json" } },
	);
}

const run = (runId: string, status: SimStatusResponse["run"]["status"]) => ({
	runId,
	status,
});

describe("useLessonCompletion", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	test("refreshes the completion when a manual update arrives", async () => {
		vi.useFakeTimers();
		let completed = false;
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				statusResponse(
					false,
					null,
					completed
						? {
								id: "manual",
								completedAt: new Date(0).toISOString(),
								moduleId: "robot-starter",
							}
						: null,
				),
			),
		);
		const { result } = renderHook(() =>
			useLessonCompletion("alice", "robot-starter", true, null, 0),
		);
		await act(async () => {});
		expect(result.current.completed).toBe(false);
		completed = true;
		await act(async () => {
			await vi.advanceTimersByTimeAsync(15_000);
		});
		expect(result.current.completed).toBe(true);
	});

	test("ignores a historical run and follows newer passing or failed attempts", async () => {
		let currentStatus = statusResponse(true, "old-run");
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => currentStatus),
		);
		const { result, rerender } = renderHook(
			({ currentRun }) =>
				useLessonCompletion("alice", "robot-starter", true, currentRun, 0),
			{
				initialProps: {
					currentRun: run("old-run", "stopped"),
				},
			},
		);

		await waitFor(() => expect(result.current.status?.eligible).toBe(true));
		expect(result.current.eligible).toBe(false);

		currentStatus = statusResponse(true, "new-run");
		rerender({ currentRun: run("new-run", "building") });
		await waitFor(() => expect(result.current.eligible).toBe(true));

		currentStatus = statusResponse(false, "failed-run");
		rerender({ currentRun: run("failed-run", "building") });
		await waitFor(() => expect(result.current.status?.eligible).toBe(false));
		expect(result.current.eligible).toBe(false);
	});

	test("persists completion across project switches and remounts", async () => {
		let reportedRunId = "old-run";
		let activeModuleId = "robot-starter";
		let persistedCompletion: {
			id: string;
			completedAt: string;
			moduleId: string;
		} | null = null;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: RequestInfo | URL) => {
				if (String(input).endsWith("/api/completion/mark")) {
					persistedCompletion = {
						id: "completion_1",
						completedAt: new Date(0).toISOString(),
						moduleId: "robot-starter",
					};
					return markResponse();
				}
				const completion =
					activeModuleId === "robot-starter" ? persistedCompletion : null;
				return statusResponse(completion === null, reportedRunId, completion);
			}),
		);
		const initialProps = {
			moduleId: "robot-starter",
			currentRun: run("old-run", "stopped"),
			sessionNonce: 0,
		};
		const { result, rerender, unmount } = renderHook(
			({ moduleId, currentRun, sessionNonce }) =>
				useLessonCompletion("alice", moduleId, true, currentRun, sessionNonce),
			{ initialProps },
		);

		await waitFor(() => expect(result.current.status?.eligible).toBe(true));
		reportedRunId = "new-run";
		rerender({
			moduleId: "robot-starter",
			currentRun: run("new-run", "running"),
			sessionNonce: 0,
		});
		await waitFor(() => expect(result.current.status?.run?.id).toBe("new-run"));
		await waitFor(() => expect(result.current.eligible).toBe(true));
		await act(async () => result.current.mark());
		expect(result.current.completed).toBe(true);
		activeModuleId = "other-robot";
		rerender({
			moduleId: "other-robot",
			currentRun: run("other-run", "running"),
			sessionNonce: 1,
		});
		await waitFor(() => expect(result.current.status?.completion).toBeNull());
		expect(result.current.completed).toBe(false);

		activeModuleId = "robot-starter";
		rerender({
			moduleId: "robot-starter",
			currentRun: run("new-run", "running"),
			sessionNonce: 2,
		});
		await waitFor(() => expect(result.current.completed).toBe(true));
		expect(result.current.eligible).toBe(false);

		unmount();
		const reopened = renderHook(() =>
			useLessonCompletion(
				"alice",
				initialProps.moduleId,
				true,
				initialProps.currentRun,
				initialProps.sessionNonce,
			),
		);
		await waitFor(() =>
			expect(reopened.result.current.status?.completion?.id).toBe(
				"completion_1",
			),
		);
		expect(reopened.result.current.completed).toBe(true);
		expect(reopened.result.current.eligible).toBe(false);
	});
});
