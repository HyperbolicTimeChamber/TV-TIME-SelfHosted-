import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { expect, it } from "vitest";
import AsyncStorage from "../../src/platform/asyncStorage";
import { store } from "../../src/store";
import { addMovieToCalendarGlobal, useCalendarEpisodes } from "@app/hooks/useCalendarEpisodes";
import { CacheKey, MediaType } from "@app/enums";

const entry = (tmdbShowId: number, season: number, episode: number, airDate: string, mediaType = MediaType.TV) =>
	({ tmdbShowId, showTitle: "T", posterPath: null, season, episode, episodeTitle: "", airDate, runtime: null, mediaType });

it("every upcoming episode of an added show lands in a cached month, once each", async () => {
	await AsyncStorage.setItem(CacheKey.CALENDAR_MONTHS, JSON.stringify({ userId: "u1", months: { "2030-01": [] } }));
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		</Provider>
	);
	const { result } = renderHook(() => useCalendarEpisodes("u1"), { wrapper });
	await act(async () => {});
	await act(async () => {
		for (const e of [entry(7, 1, 1, "2030-01-03"), entry(7, 1, 2, "2030-01-10"), entry(7, 1, 2, "2030-01-10")])
			addMovieToCalendarGlobal(e);
		// A movie with the same TMDB number is another title
		addMovieToCalendarGlobal(entry(7, 0, 0, "2030-01-05", MediaType.MOVIE));
	});
	await waitFor(() =>
		expect(result.current.episodes.map((e) => `${e.airDate} ${e.mediaType}`)).toEqual([
			"2030-01-03 tv",
			"2030-01-05 movie",
			"2030-01-10 tv",
		]),
	);
});
