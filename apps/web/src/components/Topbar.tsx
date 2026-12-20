import coderunnerHeaderImg from "@/assets/coderunner-header.png";
import { ProjectMenu } from "@/components/Menu/ProjectMenu";
import { ReportMenu } from "@/components/Menu/ReportMenu";
import { ToolsMenu } from "@/components/Menu/ToolsMenu";
import { UserMenu } from "@/components/Menu/UserMenu";
import type { WorkspaceTool } from "@/components/SimPaneSwitcher";
import type { SessionResponse } from "@/lib/contracts";

interface TopbarProps {
	workspaceSlug: string | null;
	displayName: string;
	rosterName: string | null;
	canEditRosterName: boolean;
	email: string;
	avatarUrl: string | null;
	isAdmin: boolean;
	localLogout?: boolean;
	runtime?: SessionResponse["runtime"];
	currentModule: string | null;
	onSwitchProject: () => void;
	onSelectTool: (tool: WorkspaceTool) => void;
	onCloseTool: () => void;
	onRosterNameSaved: () => void;
	showTools?: boolean;
	completion?: React.ComponentProps<typeof ProjectMenu>["completion"];
}

export function Topbar({
	workspaceSlug,
	displayName,
	rosterName,
	canEditRosterName,
	email,
	avatarUrl,
	isAdmin,
	localLogout,
	runtime,
	currentModule,
	onSwitchProject,
	onSelectTool,
	onCloseTool,
	onRosterNameSaved,
	showTools,
	completion,
}: TopbarProps) {
	return (
		<header className="flex h-[48px] shrink-0 items-center border-b border-border px-4">
			<div className="flex items-center gap-2.5">
				<img src={coderunnerHeaderImg} alt="" className="h-6 w-auto" />
				<strong className="whitespace-nowrap text-[13.5px] font-semibold tracking-tight">
					Bobcat Robotics CodeRunner
				</strong>
			</div>
			<div className="ml-auto flex items-center gap-5">
				{showTools && (
					<ToolsMenu onSelectTool={onSelectTool} onCloseTool={onCloseTool} />
				)}
				<ProjectMenu
					onSwitchProject={onSwitchProject}
					completion={completion}
				/>
				<ReportMenu runtime={runtime} currentModule={currentModule} />
				<UserMenu
					workspaceSlug={workspaceSlug}
					displayName={displayName}
					rosterName={rosterName}
					canEditRosterName={canEditRosterName}
					email={email}
					avatarUrl={avatarUrl}
					isAdmin={isAdmin}
					localLogout={localLogout}
					onRosterNameSaved={onRosterNameSaved}
				/>
			</div>
		</header>
	);
}
