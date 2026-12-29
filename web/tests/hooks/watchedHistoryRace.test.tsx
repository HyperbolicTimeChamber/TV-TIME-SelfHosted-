import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

/** Previously Watched's page loads, answered by hand: a mark made while one runs must survive it */
const loads: Array<(ids: number[]) => void> = [];
const millis = (ms: number) => ({ seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6, toMillis: () => ms });
vi.mock("firebase/firestore", async (original) => ({
	...(await original<typeof import("firebase/firestore")>()),
	getFirestore: () => ({}),
	collection: () => ({}),
	doc: () => ({}),
	query: () => ({}),
	orderBy: () => ({}),
	where: () => ({}),
	limit: () => ({}),
	startAfter: () => ({}),
	getDocs: () =>
		new Promise((resolve) =>
			loads.push((ids) =>
				resolve({
					docs: ids.map((n) => ({
						id: `${n}_S01E01`,
						data: () => ({ tmdbShowId: n, season: 1, episode: 1, watchCount: 1, lastWatchedAt: millis(n * 1000) }),
					})),
				}),
			),
		),
}));

import AsyncStorage from "../../src/platform/asyncStorage";
import { insertWatchedEpisodeCache, useWatchedEpisodes } from "@app/hooks/useWatchedEpisodes";
import { stopHistoryLoad } from "@app/hooks/watchedHistoryCache";
import { QueryKey } from "@app/enums";

// Own user per test: changes are remembered per user
let UID = "";
let run = 0;
const mark = (n: number, at = Date.now()) =>
	({ id: `${n}_S01E01`, tmdbShowId: n, season: 1, episode: 1, episodeTitle: "", runtime: 40, watchCount: 1, lastWatchedAt: millis(at), watchedAt: millis(at) }) as never;
const setup = () => {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	return { client, ...renderHook(() => useWatchedEpisodes(UID), { wrapper }) };
};
const shows = (r: { current: ReturnType<typeof useWatchedEpisodes> }) => r.current.episodes.map((e) => e.tmdbShowId);

beforeEach(async () => {
	loads.length = 0;
	UID = `u${++run}`;
	await AsyncStorage.clear();
});

it("a mark made while the first page loads stays, with the rest of the page", async () => {
	const { client, result } = setup();
	await waitFor(() => expect(loads).toHaveLength(1));
	act(() => void insertWatchedEpisodeCache(client, UID, mark(99)));
	await act(async () => loads[0]([5, 4, 3, 2, 1])); // read before the mark was written
	await waitFor(() => expect(result.current.loading).toBe(false));
	await waitFor(() => expect(shows(result)).toEqual([99, 5, 4, 3, 2, 1]));
	await waitFor(() => expect(result.current.hasMore).toBe(true));
});

it("a mark the load already read isn't counted twice", async () => {
	const { client, result } = setup();
	await waitFor(() => expect(loads).toHaveLength(1));
	act(() => void insertWatchedEpisodeCache(client, UID, mark(5, 4000)));
	await act(async () => loads[0]([5, 4]));
	await waitFor(() => expect(result.current.loading).toBe(false));
	await waitFor(() => expect(shows(result)).toEqual([5, 4]));
	await waitFor(() => expect(result.current.episodes[0].watchCount).toBe(1));
});

it("a failed mark takes only its own row out", async () => {
	const { client, result } = setup();
	await waitFor(() => expect(loads).toHaveLength(1));
	await act(async () => loads[0]([3, 2]));
	await waitFor(() => expect(result.current.loading).toBe(false));
	let undo = () => {};
	act(() => {
		undo = insertWatchedEpisodeCache(client, UID, mark(98, 98_000));
		insertWatchedEpisodeCache(client, UID, mark(99, 99_000));
	});
	await waitFor(() => expect(shows(result)).toEqual([99, 98, 3, 2]));
	act(() => undo());
	await waitFor(() => expect(shows(result)).toEqual([99, 3, 2]));
});

it("a failed mark made during the first load doesn't come back with it", async () => {
	const { client, result } = setup();
	await waitFor(() => expect(loads).toHaveLength(1));
	act(() => insertWatchedEpisodeCache(client, UID, mark(99))());
	await act(async () => loads[0]([3, 2]));
	await waitFor(() => expect(result.current.loading).toBe(false));
	await waitFor(() => expect(shows(result)).toEqual([3, 2]));
});

it("a short page brought up to full length by marks offers no older page", async () => {
	const { client, result } = setup();
	await waitFor(() => expect(loads).toHaveLength(1));
	await act(async () => loads[0]([3, 2]));
	await waitFor(() => expect(result.current.loading).toBe(false));
	act(() => [11, 12, 13].forEach((n) => insertWatchedEpisodeCache(client, UID, mark(n))));
	await waitFor(() => expect(result.current.episodes).toHaveLength(5));
	await waitFor(() => expect(result.current.hasMore).toBe(false));
});

it("a mark made while older pages load stays", async () => {
	const { client, result } = setup();
	await waitFor(() => expect(loads).toHaveLength(1));
	await act(async () => loads[0]([9, 8, 7, 6, 5]));
	await waitFor(() => expect(result.current.hasMore).toBe(true));
	act(() => result.current.loadMore());
	await waitFor(() => expect(loads).toHaveLength(2));
	await act(async () => {
		await stopHistoryLoad(client, [QueryKey.WATCHED_EPISODES, UID, undefined]);
		insertWatchedEpisodeCache(client, UID, mark(99));
	});
	await act(async () => loads[1]([4, 3]));
	await waitFor(() => expect(shows(result)).toEqual([99, 9, 8, 7, 6, 5]));
});
