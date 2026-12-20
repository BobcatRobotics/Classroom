import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { ReportMenu } from "./ReportMenu";

describe("problem reporting menu", () => {
	test("prefills a lesson issue with desktop version and lesson ID", () => {
		render(
			<ReportMenu
				runtime={{ kind: "desktop", version: "2027.0.8" }}
				currentModule="robot-starter"
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /report a problem/i }));
		const link = screen.getByRole("menuitem", { name: "A lesson" });
		const url = new URL(link.getAttribute("href") ?? "");
		expect(url.origin + url.pathname).toBe(
			"https://github.com/BobcatRobotics/Classroom/issues/new",
		);
		expect(url.searchParams.get("title")).toBe("[Lesson] ");
		expect(url.searchParams.get("body")).toContain("- Lesson: robot-starter");
		expect(url.searchParams.get("body")).toContain(
			"- CodeRunner environment: desktop",
		);
		expect(url.searchParams.get("body")).toContain(
			"- CodeRunner version: 2027.0.8",
		);
		expect(link).toHaveAttribute("target", "_blank");
		expect(screen.getByText(/no files or logs/i)).toBeInTheDocument();
	});

	test("distinguishes CodeRunner issues and handles missing version or lesson", () => {
		render(
			<ReportMenu
				runtime={{ kind: "browser", version: null }}
				currentModule={null}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /report a problem/i }));
		const appUrl = new URL(
			screen
				.getByRole("menuitem", { name: "CodeRunner" })
				.getAttribute("href") ?? "",
		);
		expect(appUrl.searchParams.get("title")).toBe("[CodeRunner] ");
		expect(appUrl.searchParams.get("body")).toContain(
			"- CodeRunner environment: browser",
		);
		expect(appUrl.searchParams.get("body")).toContain(
			"- CodeRunner version: Unknown",
		);
		expect(appUrl.searchParams.get("body")).not.toContain("- Lesson:");
		const lessonUrl = new URL(
			screen.getByRole("menuitem", { name: "A lesson" }).getAttribute("href") ??
				"",
		);
		expect(lessonUrl.searchParams.get("body")).toContain(
			"- Lesson: Please specify",
		);
	});
});
