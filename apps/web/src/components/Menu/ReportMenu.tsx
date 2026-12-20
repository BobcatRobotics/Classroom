import { ChevronDown, MessageSquareWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SessionResponse } from "@/lib/contracts";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../ui/dropdown-menu";

type ReportKind = "lesson" | "coderunner";

function reportUrl(
	kind: ReportKind,
	runtime: SessionResponse["runtime"],
	currentModule: string | null,
): string {
	const category = kind === "lesson" ? "Lesson" : "CodeRunner";
	const body = [
		"## Description",
		"",
		"Describe the problem or feedback here.",
		"",
		"## Steps to reproduce",
		"",
		"1. ",
		"",
		"## Context",
		`- Category: ${category}`,
		...(kind === "lesson"
			? [`- Lesson: ${currentModule ?? "Please specify"}`]
			: []),
		`- CodeRunner environment: ${runtime?.kind ?? "Unknown"}`,
		`- CodeRunner version: ${runtime?.version ?? "Unknown"}`,
	].join("\n");
	const query = new URLSearchParams({ title: `[${category}] `, body });
	return `https://github.com/BobcatRobotics/Classroom/issues/new?${query}`;
}

export function ReportMenu({
	runtime,
	currentModule,
}: {
	runtime?: SessionResponse["runtime"];
	currentModule: string | null;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="outline"
						size="sm"
						className="h-8 gap-1.5 rounded-full border-border bg-card px-2"
					>
						<MessageSquareWarning className="size-4" aria-hidden="true" />
						<span>Report a problem</span>
						<ChevronDown className="size-3.5 text-muted-foreground" />
					</Button>
				}
			/>
			<DropdownMenuContent align="end" className="w-72 p-2">
				<DropdownMenuItem
					render={
						<a
							href={reportUrl("lesson", runtime, currentModule)}
							target="_blank"
							rel="noopener noreferrer"
						>
							A lesson
						</a>
					}
				/>
				<DropdownMenuItem
					render={
						<a
							href={reportUrl("coderunner", runtime, currentModule)}
							target="_blank"
							rel="noopener noreferrer"
						>
							CodeRunner
						</a>
					}
				/>
				<p className="px-1.5 pt-2 text-xs text-muted-foreground">
					Opens GitHub for review. Issues are public; no files or logs are
					included automatically.
				</p>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
