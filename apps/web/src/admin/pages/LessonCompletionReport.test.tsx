import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { LessonCompletionReport } from "./LessonCompletionReport";

describe("manual lesson completion", () => {
	afterEach(() => vi.unstubAllGlobals());

	test("submits a student, lesson and reason and displays the saved date", async () => {
		const completedAt = "2026-01-02T03:04:05.000Z";
		const fetchMock = vi.fn(
			async (input: RequestInfo | URL, init?: RequestInit) => {
				if (String(input).endsWith("/manual-options")) {
					return Response.json({
						users: [{ id: "student", name: "Student", slug: "student" }],
						lessons: [{ module_id: "lesson", lesson_title: "Lesson" }],
					});
				}
				expect(init?.method).toBe("POST");
				expect(JSON.parse(String(init?.body))).toEqual({
					studentId: "student",
					moduleId: "lesson",
					reason: "Verified in person",
				});
				return Response.json({ ok: true, completedAt }, { status: 201 });
			},
		);
		vi.stubGlobal("fetch", fetchMock);
		render(<LessonCompletionReport />);

		await screen.findByRole("option", { name: "Student (student)" });
		fireEvent.change(screen.getByLabelText("Student"), {
			target: { value: "student" },
		});
		fireEvent.change(screen.getByLabelText("Lesson"), {
			target: { value: "lesson" },
		});
		fireEvent.change(screen.getByLabelText(/Reason/), {
			target: { value: "Verified in person" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Mark complete" }));
		await waitFor(() =>
			expect(screen.getByRole("status").textContent).toContain(
				new Date(completedAt).toLocaleString(),
			),
		);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	test("shows a server rejection", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: RequestInfo | URL) =>
				String(input).endsWith("/manual-options")
					? Response.json({
							users: [{ id: "student", name: "Student", slug: null }],
							lessons: [{ module_id: "lesson", lesson_title: "Lesson" }],
						})
					: Response.json({ error: "Already completed." }, { status: 409 }),
			),
		);
		render(<LessonCompletionReport />);
		await screen.findByRole("option", { name: "Student" });
		fireEvent.change(screen.getByLabelText("Student"), {
			target: { value: "student" },
		});
		fireEvent.change(screen.getByLabelText("Lesson"), {
			target: { value: "lesson" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Mark complete" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Already completed.",
		);
	});
});
