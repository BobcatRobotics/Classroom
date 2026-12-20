import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { BLinePane } from "./BLinePane";

describe("BLinePane", () => {
	test("renders the iframe pointed at the workspace's BLine URL", () => {
		render(<BLinePane workspaceSlug="alice" />);
		const frame = screen.getByTitle<HTMLIFrameElement>("BLine");
		expect(frame.getAttribute("src")).toBe("/bline/?ws=alice");
	});

	test("encodes the slug and shows the loading overlay until the iframe loads", () => {
		render(<BLinePane workspaceSlug="a b&c" />);
		expect(screen.getByTitle("BLine").getAttribute("src")).toBe(
			"/bline/?ws=a%20b%26c",
		);
		expect(screen.getByText(/Loading BLine/)).toBeInTheDocument();

		fireEvent.load(screen.getByTitle("BLine"));
		expect(screen.queryByText(/Loading BLine/)).toBeNull();
	});

	// A project swap rewrites the autos folder on disk. WorkspacePage remounts
	// this pane by bumping its `key`, so the editor re-reads it instead of
	// writing its stale in-memory copy back over the new project.
	test("remounting gives a fresh iframe so the autos folder is re-read", () => {
		const { rerender } = render(<BLinePane key={0} workspaceSlug="alice" />);
		const first = screen.getByTitle<HTMLIFrameElement>("BLine");
		fireEvent.load(first);

		rerender(<BLinePane key={1} workspaceSlug="alice" />);

		expect(screen.getByTitle("BLine")).not.toBe(first);
		expect(screen.getByText(/Loading BLine/)).toBeInTheDocument();
	});

	test("renders a calm empty state without a slug, not a stuck spinner", () => {
		render(<BLinePane workspaceSlug={null} />);
		expect(screen.queryByTitle("BLine")).toBeNull();
		expect(screen.queryByText(/Loading BLine/)).toBeNull();
		expect(
			screen.getByText(/BLine is not available for this module/),
		).toBeInTheDocument();
	});
});
