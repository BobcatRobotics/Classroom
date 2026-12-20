import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { UserMenu } from "./UserMenu";

describe("UserMenu roster name editor", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	test("saves a roster name and allows it to be cleared", async () => {
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			json: async () => ({ ok: true, rosterName: null }),
		});
		vi.stubGlobal("fetch", fetchMock);
		const onRosterNameSaved = vi.fn();
		render(
			<UserMenu
				workspaceSlug="alice"
				displayName="Alice Student"
				rosterName="Alice Student"
				canEditRosterName={true}
				email="alice@example.test"
				avatarUrl={null}
				isAdmin={false}
				onRosterNameSaved={onRosterNameSaved}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "User menu" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Edit roster name" }));
		const input = screen.getByLabelText("Roster name");
		fireEvent.change(input, { target: { value: "" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => {
			expect(fetchMock).toHaveBeenCalledWith(
				"/u/alice/api/profile",
				expect.objectContaining({
					method: "PATCH",
					body: JSON.stringify({ rosterName: "" }),
				}),
			);
			expect(onRosterNameSaved).toHaveBeenCalledOnce();
		});
	});

	test("does not show the editor for desktop sessions", () => {
		render(
			<UserMenu
				workspaceSlug="alice"
				displayName="Alice"
				rosterName={null}
				canEditRosterName={false}
				email="alice@example.test"
				avatarUrl={null}
				isAdmin={false}
				onRosterNameSaved={() => {}}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "User menu" }));
		expect(
			screen.queryByRole("menuitem", { name: "Edit roster name" }),
		).not.toBeInTheDocument();
	});
});
