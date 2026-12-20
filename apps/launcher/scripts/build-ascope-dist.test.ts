import { describe, expect, test } from "bun:test";
import { assertAscopeReleaseTag } from "./build-ascope-dist";

describe("desktop AdvantageScope source pin", () => {
	test("accepts a tag matching the checked-out submodule version", () => {
		expect(() =>
			assertAscopeReleaseTag("27.0.0-beta-1", "v27.0.0-beta-1"),
		).not.toThrow();
	});

	test("rejects a tag that does not match the checked-out submodule version", () => {
		expect(() =>
			assertAscopeReleaseTag("27.0.0-beta-1", "v27.0.0-alpha-6"),
		).toThrow("vendor/AdvantageScope is 27.0.0-beta-1");
	});
});
