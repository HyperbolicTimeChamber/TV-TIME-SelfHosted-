import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { expect, it, vi } from "vitest";

const calls: unknown[] = [];
vi.mock("firebase/functions", async (original) => ({
	...(await original<typeof import("firebase/functions")>()),
	getFunctions: () => ({}),
	httpsCallable: () => async (data: unknown) => (calls.push(data), { data: {} }),
}));
vi.mock("@app/services/customLists", () => ({
	loadCustomListsWithDefaults: async () => {
		throw new Error("unavailable");
	},
	saveListsCache: async () => {},
	newCustomListId: () => "l1",
}));

import { store } from "../../src/store";
import { userChanged } from "../../src/store/authSlice";
import { useImportData } from "@app/screens/ImportDataScreen/useImportData";
import { ACCOUNT_EXPORT_FORMAT } from "@app/enums";

const file = JSON.stringify({
	format: ACCOUNT_EXPORT_FORMAT,
	version: 1,
	tracking: [{ id: "tv_1", status: "watching" }],
	customLists: [{ name: "Mine", items: [{ tmdbId: 1, mediaType: "tv" }] }],
});

it("a backup's titles are still restored when the lists can't be loaded", async () => {
	store.dispatch(userChanged({ uid: "u1", email: null, displayName: null, photoURL: null, providerData: [] }));
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		</Provider>
	);
	const done = vi.fn();
	const { result } = renderHook(() => useImportData(done), { wrapper });
	await act(async () => {
		await result.current.restoreAccount(file).catch(() => {});
	});
	expect(calls).toHaveLength(1);
	expect(done).toHaveBeenCalled();
});
