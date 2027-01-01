/** Show page marks while the same episode is still being saved from somewhere else */
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configureStore } from "@reduxjs/toolkit";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { Alert } from "react-native";
import { afterEach, expect, it, vi } from "vitest";
import { holdKey, savingMarks, writeKey } from "@app/utils/savingMarks";
import auth, { initialAuthState } from "../../src/store/authSlice";
import ui from "../../src/store/uiSlice";
import { testUser } from "../render";

const writes = vi.hoisted(() => ({
	markEpisodeWatched: vi.fn(async () => true),
	markSeasonWatchedCF: vi.fn(async () => {}),
}));
vi.mock("@app/services", async (original) => ({ ...(await original<object>()), ...writes }));
vi.mock("@app/hooks", async (original) => ({
	...(await original<object>()),
	useShowWatchedEpisodes: () => ({ episodes: [], loading: false }),
}));

import { useSeasonActions } from "@app/components/useSeasonActions";

const store = configureStore({
	reducer: { auth, ui },
	preloadedState: { auth: { ...initialAuthState, loading: false, user: testUser } },
});
const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
	<Provider store={store}>
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	</Provider>
);
const episodes = [1, 2, 3].map((n) => ({
	id: n,
	name: `Ep ${n}`,
	episode_number: n,
	season_number: 1,
	air_date: "2020-01-01",
	runtime: 40,
	still_path: null,
	overview: "",
}));
const props = {
	tmdbId: 7,
	season: { id: 1, name: "Season 1", season_number: 1, episode_count: 3 },
	showTitle: "Show",
	showPosterPath: null,
	showBackdropPath: null,
	isTracked: true,
	preloadedEpisodes: episodes,
} as unknown as Parameters<typeof useSeasonActions>[0];

afterEach(() => savingMarks.clear());

it("marking through an episode that's still saving says so and writes nothing", async () => {
	const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
	const { result } = renderHook(() => useSeasonActions(props), { wrapper });
	const release = holdKey(savingMarks, writeKey(7, 1, 2));
	let saved: unknown;
	await act(async () => {
		saved = await result.current.doMarkEpisodeRange(1, 3);
	});
	expect(saved).toBe(false);
	expect(alert).toHaveBeenCalledWith("Still Saving", expect.any(String));
	expect(writes.markSeasonWatchedCF).not.toHaveBeenCalled();
	// Nothing of the refused range is left held
	release(false);
	expect(savingMarks.size).toBe(0);
});

it("marking an episode the watch list is saving waits for that one", async () => {
	const { result } = renderHook(() => useSeasonActions(props), { wrapper });
	const release = holdKey(savingMarks, writeKey(7, 1, 1));
	let saved: unknown;
	await act(async () => {
		const mark = result.current.doMarkEpisodeWatched(episodes[0] as never);
		release(true);
		saved = await mark;
	});
	expect(saved).toBe(true);
	expect(writes.markEpisodeWatched).not.toHaveBeenCalled();
});
