import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { expect, it, vi } from "vitest";

/** View pages, answered by hand, newest request last */
const pages: Array<(ids: number[]) => void> = [];
vi.mock("@app/services/historyApi", async (original) => ({
	...(await original<typeof import("@app/services/historyApi")>()),
	fetchHistoryViewPage: () =>
		new Promise((resolve) =>
			pages.push((ids) =>
				resolve({
					entries: ids.map((n) => ({ id: `tv_${n}`, tmdbId: n, mediaType: "tv", historyAt: n })),
					cursor: null,
					hasMore: false,
				}),
			),
		),
	fetchHistoryPage: async () => ({ entries: [], hasMore: false }),
	fetchHistoryDelta: async () => [],
	fetchCatalogShows: async () => [],
}));

import { store } from "../../src/store";
import { userChanged } from "../../src/store/authSlice";
import { useWatchHistory } from "@app/hooks/useWatchHistory";
import { HistoryFilter, HistorySort, MediaType } from "@app/enums";

it("a slow answer for the previous filter doesn't replace the current one", async () => {
	store.dispatch(userChanged({ uid: "view1", email: null, displayName: null, photoURL: null, providerData: [] }));
	const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const [first, second] = Object.values(HistoryFilter).map((f) => new Set([f]));
	const { result, rerender } = renderHook(({ filters }) => useWatchHistory(MediaType.TV, HistorySort.TIME_SPENT, filters), {
		wrapper,
		initialProps: { filters: first },
	});
	await waitFor(() => expect(pages).toHaveLength(1));
	rerender({ filters: second });
	await waitFor(() => expect(pages).toHaveLength(2));
	await act(async () => pages[1]([2]));
	await waitFor(() => expect(result.current.entries.map((e) => e.tmdbId)).toEqual([2]));
	await act(async () => pages[0]([1]));
	expect(result.current.loading).toBe(false);
	expect(result.current.entries.map((e) => e.tmdbId)).toEqual([2]);
});
