import { type ReactNode, useState } from "react";

// type SimPaneTab = "scope" | "pathplanner";
export type WorkspaceTool = "scope" | "pathplanner" | "bline" | "preview";
export type ActiveTool = WorkspaceTool | null;

export const workspaceTools = [
	{
		id: "scope",
		label: "AdvantageScope",
	},
	{
		id: "pathplanner",
		label: "PathPlanner",
	},
	{
		id: "bline",
		label: "BLine",
	},
	{
		id: "preview",
		label: "Preview",
	},
] as const;

/**
 * The sim panes plus Preview. Only the active tool renders, except BLine: it
 * holds unsaved path edits in memory, so once opened it stays mounted behind
 * the other tools instead of being torn down on every tab switch.
 */
export function SimPanePanels({
	activeTool,
	scope,
	pathplanner,
	bline,
	preview,
}: {
	activeTool: ActiveTool;
	scope: ReactNode;
	pathplanner: ReactNode;
	bline: ReactNode;
	preview: ReactNode;
}) {
	const [blineOpened, setBlineOpened] = useState(activeTool === "bline");
	if (activeTool === "bline" && !blineOpened) {
		setBlineOpened(true);
	}

	const active =
		activeTool === "scope"
			? scope
			: activeTool === "pathplanner"
				? pathplanner
				: activeTool === "preview"
					? preview
					: null;

	return (
		<>
			{active}
			{blineOpened && bline !== null && (
				<div
					data-pane="bline-slot"
					className={activeTool === "bline" ? "h-full min-h-0" : "hidden"}
				>
					{bline}
				</div>
			)}
		</>
	);
}
