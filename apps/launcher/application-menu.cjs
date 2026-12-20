function createApplicationMenuTemplate({
	appTitle,
	onRepairRuntime,
	onCollectDiagnostics,
}) {
	return [
		{
			label: appTitle,
			submenu: [
				{ label: "Repair runtime", click: onRepairRuntime },
				{ label: "Collect diagnostics", click: onCollectDiagnostics },
				{ type: "separator" },
				{ role: "quit", label: "Quit CodeRunner" },
			],
		},
		// Electron supplies Command shortcuts on macOS and Control shortcuts on Windows.
		{ role: "editMenu" },
	];
}

module.exports = { createApplicationMenuTemplate };
