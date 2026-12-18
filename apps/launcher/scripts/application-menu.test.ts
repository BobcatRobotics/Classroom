import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

interface MenuTemplateItem {
	label?: string;
	role?: string;
	accelerator?: string;
	submenu?: MenuTemplateItem[];
}

const {
	createApplicationMenuTemplate,
}: {
	createApplicationMenuTemplate: (options: {
		appTitle: string;
		onRepairRuntime: () => void;
		onCollectDiagnostics: () => void;
	}) => MenuTemplateItem[];
} = require("../application-menu.cjs");

describe("desktop application menu", () => {
	test("includes the native Edit menu for platform-standard editor shortcuts", () => {
		const template = createApplicationMenuTemplate({
			appTitle: "CodeRunner",
			onRepairRuntime: () => {},
			onCollectDiagnostics: () => {},
		});

		expect(template).toContainEqual({ role: "editMenu" });
	});

	test("does not override VS Code keybindings with custom accelerators", () => {
		const template = createApplicationMenuTemplate({
			appTitle: "CodeRunner",
			onRepairRuntime: () => {},
			onCollectDiagnostics: () => {},
		});

		const containsAccelerator = (items: MenuTemplateItem[]): boolean =>
			items.some(
				(item) =>
					item.accelerator !== undefined ||
					(item.submenu !== undefined && containsAccelerator(item.submenu)),
			);

		expect(containsAccelerator(template)).toBe(false);
	});

	test("includes the menu factory in desktop packages", async () => {
		const builderConfig = await readFile(
			new URL("../electron-builder.yml", import.meta.url),
			"utf8",
		);

		expect(builderConfig).toContain("- application-menu.cjs");
	});
});
