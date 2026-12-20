import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { ProjectMenu } from "./ProjectMenu";

describe("ProjectMenu completion action", () => {
	test("allows switching projects when completion is unavailable", () => {
		const onSwitchProject = vi.fn();
		render(<ProjectMenu onSwitchProject={onSwitchProject} />);
		fireEvent.click(screen.getByRole("button", { name: /projects/i }));
		fireEvent.click(screen.getByRole("menuitem", { name: /switch project/i }));
		expect(onSwitchProject).toHaveBeenCalledOnce();
	});

	test("is disabled until completion eligibility is confirmed", () => {
		render(
			<ProjectMenu
				onSwitchProject={() => {}}
				completion={{
					eligible: false,
					completed: false,
					loading: false,
					marking: false,
					message: "Start the robot and pass all tests.",
					onMark: () => {},
				}}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: /projects/i }));
		const markItem = screen.getByRole("menuitem", {
			name: "Mark lesson completed",
		});
		expect(markItem.getAttribute("aria-disabled")).toBe("true");
	});

	test("shows the completed state and keeps it disabled", () => {
		render(
			<ProjectMenu
				onSwitchProject={() => {}}
				completion={{
					eligible: true,
					completed: true,
					loading: false,
					marking: false,
					message: "Lesson marked complete.",
					onMark: () => {},
				}}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: /projects/i }));
		const markItem = screen.getByRole("menuitem", {
			name: "Lesson marked completed",
		});
		expect(markItem.getAttribute("aria-disabled")).toBe("true");
	});

	test("shows the completion date and manual reason", () => {
		const completedAt = "2026-01-02T03:04:05.000Z";
		render(
			<ProjectMenu
				onSwitchProject={() => {}}
				completion={{
					eligible: false,
					completed: true,
					completedAt,
					manual: true,
					manualReason: "Verified with mentor",
					loading: false,
					marking: false,
					message: null,
					onMark: () => {},
				}}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /projects/i }));
		expect(
			screen.getByRole("menuitem", {
				name: `Lesson marked completed — ${new Date(completedAt).toLocaleString()}`,
			}),
		).toBeTruthy();
		expect(
			screen.getByText("Manually completed: Verified with mentor"),
		).toBeTruthy();
	});
});
