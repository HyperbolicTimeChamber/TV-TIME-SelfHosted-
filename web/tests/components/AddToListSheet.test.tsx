import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders, testUser } from "../render";

const film = { tmdbId: 7, mediaType: "movie", title: "Paper Lanterns", posterPath: null };
const list = (id: string, items: unknown[]) => ({ id, name: id, items, createdAt: 1, updatedAt: 1 });
let lists: unknown[] = [];
vi.mock("@app/hooks/useCustomLists", () => ({
	useCustomLists: () => ({ lists, loading: false, createList: vi.fn(), addToList: vi.fn(), removeFromList: vi.fn() }),
}));

import AddToListSheet from "../../src/components/AddToListSheet";

const open = () => renderWithProviders(<AddToListSheet entry={film as never} onClose={() => {}} />, { user: testUser });
const newListButtons = () => screen.getAllByRole("button", { name: /^New List/ });

describe("AddToListSheet", () => {
	beforeEach(() => {
		lists = [];
	});

	it("New List sits above the lists as well as below them, title in a list or not", () => {
		for (const items of [[], [film]]) {
			lists = [list("Weekend", items), list("Later", [])];
			const { unmount } = open();
			const [top, bottom] = newListButtons();
			expect(newListButtons()).toHaveLength(2);
			const row = screen.getByRole("checkbox", { name: "Weekend" });
			expect(top.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			expect(bottom.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
			unmount();
		}
	});

	it("the top button opens the name popup", async () => {
		lists = [list("Weekend", [])];
		open();
		fireEvent.click(newListButtons()[0]);
		expect(await screen.findByRole("button", { name: "Create & Add" })).toBeInTheDocument();
	});
});
