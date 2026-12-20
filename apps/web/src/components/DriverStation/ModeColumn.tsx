import type { DsMode, OpMode } from "@/lib/contracts";
import { cn } from "@/lib/utils";

const MODE_LABELS: Record<DsMode, string> = {
	teleop: "Teleop",
	auto: "Auto",
	test: "Test",
};

const MODE_CLASSES: Record<DsMode, { active: string }> = {
	teleop: {
		active: "border-blue-400/60 bg-blue-500/20 text-blue-100",
	},
	auto: {
		active: "border-orange-400/60 bg-orange-500/20 text-orange-100",
	},
	test: {
		active: "border-purple-400/60 bg-purple-500/20 text-purple-100",
	},
};

interface ModeColumnProps {
	mode: DsMode;
	onSelect: (mode: DsMode) => void;
	opMode: string;
	opModes: OpMode[];
	onSelectOpMode: (opMode: OpMode) => void;
}

export function ModeColumn({
	mode,
	onSelect,
	opMode,
	opModes,
	onSelectOpMode,
}: ModeColumnProps) {
	const grouped = [
		{ robotMode: 1, label: "Autonomous" },
		{ robotMode: 2, label: "Teleop" },
		{ robotMode: 3, label: "Utility" },
	] as const;

	return (
		<div className="flex min-h-0 flex-[2.3] flex-col gap-1 overflow-hidden">
			<span className="px-1 pt-0.5 text-[9.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
				Mode
			</span>
			{(Object.keys(MODE_LABELS) as DsMode[]).map((m) => {
				const active = mode === m;
				return (
					<button
						key={m}
						type="button"
						onClick={() => onSelect(m)}
						data-testid={`ds-mode-${m}`}
						data-active={active}
						className={cn(
							"min-h-[18px] flex-1 rounded-md border px-2 py-1 text-[11px] font-semibold uppercase leading-none tracking-[0.12em] transition-colors",
							active
								? MODE_CLASSES[m].active
								: "border-border bg-white/[0.02] text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
						)}
					>
						{MODE_LABELS[m]}
					</button>
				);
			})}
			<div className="mt-1 flex min-h-0 flex-col gap-1">
				<span className="px-1 text-[9.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
					OpMode
				</span>
				<select
					value={opMode}
					onChange={(event) => {
						const selected = opModes.find(
							(candidate) => candidate.id === event.target.value,
						);
						if (selected) onSelectOpMode(selected);
					}}
					disabled={opModes.length === 0}
					data-testid="ds-opmode-select"
					className="min-h-[28px] w-full truncate rounded-md border border-border bg-zinc-800 px-2 py-1 text-[11px] text-white disabled:opacity-50"
				>
					<option value="">
						{opModes.length === 0
							? "No OpModes available"
							: "No OpMode selected"}
					</option>
					{grouped.map(({ robotMode, label }) => {
						const entries = opModes
							.filter((candidate) => candidate.robotMode === robotMode)
							.sort(
								(left, right) =>
									(left.group || "").localeCompare(right.group || "") ||
									left.name.localeCompare(right.name),
							);
						if (entries.length === 0) return null;
						return (
							<optgroup key={robotMode} label={label}>
								{entries.map((candidate) => (
									<option
										key={candidate.id}
										value={candidate.id}
										title={candidate.description || undefined}
									>
										{candidate.group
											? `${candidate.group}: ${candidate.name}`
											: candidate.name}
									</option>
								))}
							</optgroup>
						);
					})}
				</select>
			</div>
		</div>
	);
}
