import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { SimPanePanels } from "./SimPaneSwitcher";

const panes = {
	scope: <div>scope-pane</div>,
	pathplanner: <div>pathplanner-pane</div>,
	bline: <div>bline-pane</div>,
	preview: <div>preview-pane</div>,
};

function renderPanels(
	activeTool: "scope" | "pathplanner" | "bline" | "preview" | null,
) {
	return render(
		<SimPanePanels
			activeTool={activeTool}
			scope={panes.scope}
			pathplanner={panes.pathplanner}
			bline={panes.bline}
			preview={panes.preview}
		/>,
	);
}

describe("SimPaneSwitcher", () => {
	test("renders the pane for each active tool", () => {
		for (const [activeTool, paneText] of Object.entries({
			scope: "scope-pane",
			pathplanner: "pathplanner-pane",
			bline: "bline-pane",
			preview: "preview-pane",
		})) {
			const { unmount } = renderPanels(
				activeTool as "scope" | "pathplanner" | "bline" | "preview",
			);

			expect(screen.getByText(paneText)).toBeTruthy();
			unmount();
		}
	});

	test("renders no pane when there is no active tool", () => {
		renderPanels(null);

		expect(screen.queryByText("scope-pane")).toBeNull();
		expect(screen.queryByText("pathplanner-pane")).toBeNull();
		expect(screen.queryByText("bline-pane")).toBeNull();
		expect(screen.queryByText("preview-pane")).toBeNull();
	});

	test("keeps BLine mounted but hidden once opened, so its unsaved edits survive tab switches", () => {
		const { rerender } = renderPanels("bline");
		const slot = screen.getByText("bline-pane").parentElement as HTMLElement;
		expect(slot.className).not.toContain("hidden");

		rerender(
			<SimPanePanels
				activeTool="scope"
				scope={panes.scope}
				pathplanner={panes.pathplanner}
				bline={panes.bline}
				preview={panes.preview}
			/>,
		);

		expect(screen.getByText("scope-pane")).toBeTruthy();
		expect(screen.getByText("bline-pane").parentElement).toBe(slot);
		expect(slot.className).toContain("hidden");
	});

	test("does not mount BLine until it is first opened", () => {
		renderPanels("scope");
		expect(screen.queryByText("bline-pane")).toBeNull();
	});
});
