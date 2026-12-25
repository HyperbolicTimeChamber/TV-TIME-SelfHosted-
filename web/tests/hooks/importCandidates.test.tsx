import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { expect, it, vi } from "vitest";

const match = (tmdbId: number) => ({ tmdbId, mediaType: "tv", name: `${tmdbId}`, tvTimeName: "x" });
let answer: (ids: number[]) => void = () => {};
vi.mock("@app/services/tvtimeImport", async (original) => ({
	...(await original<typeof import("@app/services/tvtimeImport")>()),
	parseGdprZip: async () => ({ shows: [], movies: [], watchedEpisodes: [], rewatchedEpisodes: [] }),
	matchShowsAndMovies: async () => ({
		matched: [],
		unmatched: [],
		ambiguous: [
			{ tvTimeName: "Office", mediaType: "tv", candidates: [match(1), match(2)] },
			{ tvTimeName: "Lost", mediaType: "tv", candidates: [match(10), match(11)] },
		],
	}),
	searchTMDBPage: () =>
		new Promise((resolve) => {
			answer = (ids) => resolve({ results: ids.map(match), totalPages: 3 });
		}),
}));

import { store } from "../../src/store";
import { useImportData } from "@app/screens/ImportDataScreen/useImportData";
import { loadAppConfig } from "../../src/store/authSlice";

it("more candidates asked for one title don't show up under the next", async () => {
	// Only the key is needed: the matching itself is faked
	store.dispatch({ type: loadAppConfig.fulfilled.type, payload: { appTmdbApiKey: "k" } });
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		</Provider>
	);
	const { result } = renderHook(() => useImportData(() => {}), { wrapper });
	await act(async () => void result.current.processFile("blob:x"));
	await waitFor(() => expect(result.current.disambigCandidates).toHaveLength(2));
	act(() => void result.current.loadMoreCandidates());
	act(() => result.current.handleSkipDisambig());
	await act(async () => answer([3, 4]));
	expect(result.current.disambigCandidates.map((c) => c.tmdbId)).toEqual([10, 11]);
	expect(result.current.loadingMore).toBe(false);
});
