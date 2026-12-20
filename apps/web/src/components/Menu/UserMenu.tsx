import { ChevronDown, LogOut, Pencil, ShieldUser } from "lucide-react";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutCodeRunner } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

interface UserMenuProps {
	workspaceSlug: string | null;
	displayName: string;
	rosterName: string | null;
	canEditRosterName: boolean;
	email: string;
	avatarUrl: string | null;
	isAdmin: boolean;
	localLogout?: boolean;
	layoutMenu?: ReactNode;
	onRosterNameSaved: () => void;
}

function initialsOf(name: string) {
	return (
		name
			.split(/\s+/)
			.map((part) => part[0])
			.filter(Boolean)
			.slice(0, 2)
			.join("")
			.toUpperCase() || "?"
	);
}

function Avatar({
	name,
	src,
	size = 24,
	className,
}: {
	name: string;
	src: string | null;
	size?: number;
	className?: string;
}) {
	const initials = useMemo(() => initialsOf(name), [name]);
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	const showImage = src !== null && src !== failedSrc;

	return (
		<span
			style={{ width: size, height: size }}
			className={cn(
				"inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-[11px] font-semibold text-white ring-1 ring-white/10",
				className,
			)}
		>
			{showImage ? (
				<img
					src={src}
					alt=""
					className="h-full w-full object-cover"
					referrerPolicy="no-referrer"
					onError={() => setFailedSrc(src)}
				/>
			) : (
				initials
			)}
		</span>
	);
}

async function signOut(localLogout: boolean) {
	await signOutCodeRunner(localLogout);
}

function navigateToAdmin() {
	window.location.assign("/admin");
}

export function UserMenu({
	workspaceSlug,
	displayName,
	rosterName,
	canEditRosterName,
	email,
	avatarUrl,
	isAdmin,
	localLogout = false,
	layoutMenu,
	onRosterNameSaved,
}: UserMenuProps) {
	const [editOpen, setEditOpen] = useState(false);
	const [rosterNameInput, setRosterNameInput] = useState("");
	const [savingRosterName, setSavingRosterName] = useState(false);
	const [rosterNameError, setRosterNameError] = useState<string | null>(null);

	function openRosterNameEditor() {
		setRosterNameInput(rosterName ?? "");
		setRosterNameError(null);
		setEditOpen(true);
	}

	async function saveRosterName(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!workspaceSlug) {
			setRosterNameError("Workspace is unavailable. Reload and try again.");
			return;
		}

		setSavingRosterName(true);
		setRosterNameError(null);
		try {
			const response = await fetch(`/u/${workspaceSlug}/api/profile`, {
				method: "PATCH",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ rosterName: rosterNameInput }),
			});
			const body = (await response.json()) as { error?: unknown };
			if (!response.ok) {
				setRosterNameError(
					typeof body.error === "string"
						? body.error
						: `Unable to save roster name (${response.status}).`,
				);
				return;
			}
			setEditOpen(false);
			onRosterNameSaved();
		} catch (error) {
			setRosterNameError(
				error instanceof Error ? error.message : "Unable to save roster name.",
			);
		} finally {
			setSavingRosterName(false);
		}
	}

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							type="button"
							variant="outline"
							className="h-8 gap-1.5 rounded-full border-border bg-card pl-1 pr-2"
							aria-label="User menu"
						/>
					}
				>
					<Avatar name={displayName} src={avatarUrl} size={24} />
					<ChevronDown className="size-3.5 text-muted-foreground" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-64 p-0">
					<div className="flex items-center gap-2.5 border-b border-border px-3 py-3">
						<Avatar name={displayName} src={avatarUrl} size={36} />
						<div className="min-w-0">
							<div
								data-testid="user-menu-name"
								className="truncate text-[13px] font-medium text-foreground"
							>
								{displayName}
							</div>
							<div className="truncate text-[11.5px] text-muted-foreground">
								{email}
							</div>
						</div>
					</div>
					<div className="p-1">
						{canEditRosterName && (
							<DropdownMenuItem
								onClick={openRosterNameEditor}
								className="gap-2.5 px-2.5 py-2 text-[12.5px]"
							>
								<Pencil className="size-[15px] text-muted-foreground" />
								Edit roster name
							</DropdownMenuItem>
						)}
						{isAdmin ? (
							<>
								<DropdownMenuItem
									onClick={navigateToAdmin}
									className="gap-2.5 px-2.5 py-2 text-[12.5px]"
								>
									<ShieldUser className="size-[15px] text-muted-foreground" />
									Admin
								</DropdownMenuItem>
								<DropdownMenuSeparator />
							</>
						) : null}
						{layoutMenu}
						<DropdownMenuItem
							onClick={() => void signOut(localLogout)}
							className="gap-2.5 px-2.5 py-2 text-[12.5px]"
						>
							<LogOut className="size-[15px] text-muted-foreground" />
							Logout
						</DropdownMenuItem>
					</div>
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog open={editOpen} onOpenChange={setEditOpen}>
				<DialogContent>
					<form
						className="space-y-4"
						onSubmit={(event) => void saveRosterName(event)}
					>
						<DialogHeader>
							<DialogTitle>Edit roster name</DialogTitle>
							<DialogDescription>
								This name is used in lesson-completion, workspace, and container
								reports. Leave it blank to use your sign-in name.
							</DialogDescription>
						</DialogHeader>
						<label className="grid gap-1.5 text-sm">
							<span>Roster name</span>
							<input
								autoFocus
								className="h-9 rounded-md border border-input bg-background px-3 text-sm"
								maxLength={80}
								value={rosterNameInput}
								onChange={(event) => setRosterNameInput(event.target.value)}
								aria-invalid={rosterNameError !== null}
							/>
						</label>
						{rosterNameError && (
							<p role="alert" className="text-sm text-destructive">
								{rosterNameError}
							</p>
						)}
						<DialogFooter className="mt-4">
							<Button
								type="button"
								variant="outline"
								disabled={savingRosterName}
								onClick={() => setEditOpen(false)}
							>
								Cancel
							</Button>
							<Button type="submit" disabled={savingRosterName}>
								{savingRosterName ? "Saving…" : "Save"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</>
	);
}
