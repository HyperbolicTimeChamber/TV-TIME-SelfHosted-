import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { expect, it, vi } from "vitest";

/** Writes, settled by hand */
const writes: Array<{ ok: () => void; fail: () => void }> = [];
const list = (id: string) => ({ id, name: id, items: [], createdAt: 1, updatedAt: 1 });
vi.mock("@app/services/customLists", () => ({
	loadCustomListsWithDefaults: async () => [list("a"), list("b")],
	saveListsCache: async () => {},
	addCustomListItem: () =>
		new Promise<void>((resolve, reject) => writes.push({ ok: () => resolve(), fail: () => reject(new Error("no")) })),
}));

import { store } from "../../src/store";
import { useCustomLists } from "@app/hooks/useCustomLists";
import { MediaType } from "@app/enums";

const entry = (tmdbId: number) => ({ tmdbId, mediaType: MediaType.TV, title: "t", posterPath: null });

const setup = async () => {
	writes.length = 0;
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		</Provider>
	);
	const { result } = renderHook(() => useCustomLists("u"), { wrapper });
	await waitFor(() => expect(result.current.lists).toHaveLength(2));
	const titles = () =>
		Object.fromEntries(result.current.lists.map((l) => [l.id, l.items.map((i) => i.tmdbId)]));
	const add = async (listId: string, tmdbId: number) => {
		await act(async () => void result.current.addToList(listId, entry(tmdbId)));
	};
	return { titles, add };
};

it("a failed add takes back only its own title", async () => {
	const { titles, add } = await setup();
	await add("a", 1);
	await add("b", 2);
	await add("a", 3);
	await act(async () => writes[1].ok());
	await act(async () => writes[0].fail());
	await waitFor(() => expect(titles()).toEqual({ a: [3], b: [2] }));
});

it("two failed adds leave neither title, whichever fails first", async () => {
	const { titles, add } = await setup();
	await add("a", 1);
	await add("a", 2);
	await act(async () => writes[0].fail());
	await act(async () => writes[1].fail());
	await act(() => new Promise((r) => setTimeout(r, 20))); // the cache notifies on a timer
	await waitFor(() => expect(titles()).toEqual({ a: [], b: [] }));
});
