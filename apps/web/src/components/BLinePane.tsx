import { Loader2 } from "lucide-react";
import { forwardRef, useCallback, useState } from "react";

interface BLinePaneProps {
	workspaceSlug: string | null;
}

/**
 * Iframe host for the BLine path editor served at /bline/. The editor reads
 * `?ws=<slug>` to address the deploy-files API for the project's
 * `src/main/deploy/autos` folder; the session cookie (same origin)
 * authenticates those calls. Edits made in VSCodium show up only after the
 * pane reloads.
 */
export const BLinePane = forwardRef<HTMLIFrameElement, BLinePaneProps>(
	function BLinePane({ workspaceSlug }, ref) {
		const [iframeLoaded, setIframeLoaded] = useState(false);
		const handleLoad = useCallback(() => setIframeLoaded(true), []);

		return (
			<aside className="relative flex h-full min-h-0 min-w-0 flex-col border-l border-border bg-card">
				{workspaceSlug !== null && (
					<iframe
						ref={ref}
						title="BLine"
						data-pane="bline"
						src={`/bline/?ws=${encodeURIComponent(workspaceSlug)}`}
						className="min-h-0 w-full flex-1 border-0 bg-white"
						onLoad={handleLoad}
					/>
				)}
				{workspaceSlug !== null && !iframeLoaded && (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card">
						<Loader2 className="size-8 animate-spin text-muted-foreground" />
						<span className="font-mono text-sm text-muted-foreground">
							Loading BLine…
						</span>
					</div>
				)}
				{workspaceSlug === null && (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card">
						<span className="font-mono text-sm text-muted-foreground">
							BLine is not available for this module.
						</span>
					</div>
				)}
			</aside>
		);
	},
);
