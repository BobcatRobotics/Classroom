import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ModeColumn } from "./ModeColumn";

test("groups and selects announced OpModes", () => {
	const onSelectOpMode = vi.fn();
	render(
		<ModeColumn
			mode="teleop"
			onSelect={vi.fn()}
			opMode="900719925474099312345"
			opModes={[
				{
					id: "900719925474099312345",
					name: "Drive Straight",
					group: "Drive",
					description: "Drive forward",
					robotMode: 1,
				},
				{
					id: "42",
					name: "Tank",
					group: "Demo",
					description: "Tank drive",
					robotMode: 2,
				},
				{
					id: "43",
					name: "Check Mechanisms",
					group: "Utility",
					description: "Check mechanisms",
					robotMode: 3,
				},
			]}
			onSelectOpMode={onSelectOpMode}
		/>,
	);

	const select = screen.getByTestId("ds-opmode-select");
	expect(screen.getByRole("group", { name: "Autonomous" })).toBeDefined();
	expect(screen.getByRole("group", { name: "Teleop" })).toBeDefined();
	expect(screen.getByRole("group", { name: "Utility" })).toBeDefined();

	fireEvent.change(select, { target: { value: "42" } });
	expect(onSelectOpMode).toHaveBeenCalledWith(
		expect.objectContaining({ id: "42", name: "Tank" }),
	);
});

test("shows when no OpModes are available", () => {
	render(
		<ModeColumn
			mode="teleop"
			onSelect={vi.fn()}
			opMode=""
			opModes={[]}
			onSelectOpMode={vi.fn()}
		/>,
	);

	expect(
		screen.getByRole("option", { name: "No OpModes available" }),
	).toBeDefined();
	expect(screen.getByTestId("ds-opmode-select")).toHaveProperty(
		"disabled",
		true,
	);
});
