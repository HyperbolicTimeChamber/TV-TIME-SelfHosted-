/** The Home filter on the Watch List: an action does the same thing whichever filter it's made under */
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CacheKey, HoldSource, MediaFilter, MediaType } from "@app/enums";
import { useMediaFilterStore } from "@app/stores/mediaFilterStore";
import { watchlistHold } from "@app/utils/listHold";
import { emitShowAdded } from "@app/utils/watchlistEvents";

type Title = ReturnType<typeof show> | ReturnType<typeof movie>;
let items: Title[] = [];
/** Ids past the loaded pages: only a picked type's set holds them */
let offPages = new Set<string>();
const requested: string[] = [];
const none = { loading: false, loadMore: () => {}, loadingMore: false, hasMore: false };
const writes = vi.hoisted(() => ({
	markEpisodeWatched: vi.fn(async () => true),
	markMovieWatched: vi.fn(async () => {}),
	markSeasonWatchedCF: vi.fn(async () => {}),
	writeEpisodeWatchCount: vi.fn(async () => 0),
	stopWatching: vi.fn(async () => {}),
	removeFromTracking: vi.fn(async () => {}),
	skipRewatchEpisode: vi.fn(async () => {}),
}));
let pages: { of: Title[]; list: Title[] } | null = null;
const pageItems = () => {
	if (offPages.size === 0) return items;
	if (pages?.of !== items) pages = { of: items, list: items.filter((i) => !offPages.has(i.id)) };
	return pages.list;
};
vi.mock("@app/hooks", async (original) => ({
	...(await original<object>()),
	useWatchlist: () => ({
		...none,
		hasMore: offPages.size > 0,
		items,
		pageItems: pageItems(),
		typed: { tv: { ready: true }, movie: { ready: true } },
		requestType: (type: string) => requested.push(type),
		removeItem: () => {},
		healShown: () => {},
	}),
	useWatchedEpisodes: () => ({ ...none, episodes: [] }),
	useWatchedMovies: () => ({ ...none, movies: [] }),
	useUpcomingMutations: () => ({ removeShowFromUpcoming: () => {} }),
}));
vi.mock("@app/services", async (original) => ({ ...(await original<object>()), ...writes }));

import { useWatchlistData } from "@app/screens/HomeScreen/WatchlistTab/useWatchlistData";

const MARKED_FROM = Date.UTC(2024, 0, 1);
const base = (tmdbId: number, mediaType: MediaType, priority: number) => ({
	id: `${mediaType}_${tmdbId}`,
	tmdbId,
	mediaType,
	status: "watching",
	title: `Title ${tmdbId}`,
	posterPath: null,
	rewatchCount: 0,
	priorityDate: { toMillis: () => MARKED_FROM + priority },
});
function show(tmdbId: number, priority: number, episodes = 4, status = "watching") {
	return {
		...base(tmdbId, MediaType.TV, priority),
		status,
		nextEpisode: { season: 1, episode: 1 },
		nextEpisodeAirDate: "2020-01-01",
		catalogShow: {
			seasons: [
				{
					seasonNumber: 1,
					episodes: Array.from({ length: episodes }, (_, i) => ({
						episodeNumber: i + 1,
						title: `Ep ${i + 1}`,
						airDate: "2020-01-01",
						runtime: 40,
					})),
				},
			],
		},
	};
}
function movie(tmdbId: number, priority: number) {
	return {
		...base(tmdbId, MediaType.MOVIE, priority),
		nextEpisode: null,
		releaseDate: "2020-01-01",
		catalogShow: { releaseDate: "2020-01-01", seasons: [] },
	};
}

const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
	<QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const pick = (filter: MediaFilter) => act(() => useMediaFilterStore.getState().setFilter(filter));

async function open(filter: MediaFilter) {
	useMediaFilterStore.getState().setFilter(filter);
	const view = renderHook(() => useWatchlistData("u1"), { wrapper });
	await act(() => vi.advanceTimersByTimeAsync(5000));
	const data = () => view.result.current;
	const cards = () => data().listData.flatMap((i) => (i.type === "show" ? [i.item.tmdbId] : []));
	const card = (tmdbId: number) => {
		const row = data().listData.find((i) => i.type === "show" && i.item.tmdbId === tmdbId);
		return row?.type === "show" ? row.item : null;
	};
	return { ...view, data, cards, card };
}
type View = Awaited<ReturnType<typeof open>>;

/** The title as the saved (unfiltered) Watch List holds it */
function savedCard(tmdbId: number) {
	const raw = localStorage.getItem(CacheKey.WATCHLIST_ACTIVE);
	const list = raw ? (JSON.parse(raw).list as { type: string; card?: { tmdbId: number } }[]) : [];
	return list.find((i) => i.type === "show" && i.card?.tmdbId === tmdbId)?.card ?? null;
}

const SHOW = 1;
const MOVIE = 2;
const titles = () => [show(SHOW, 100), movie(MOVIE, 200), show(3, 300), movie(4, 400)];

const ACTIONS: {
	name: string;
	type: MediaType;
	before?: () => void;
	run: (view: View) => Promise<unknown> | undefined;
}[] = [
	{
		name: "mark an episode",
		type: MediaType.TV,
		run: (v) => v.data().handleMarkWatched(v.card(SHOW)!),
	},
	{
		name: "mark the last episode",
		type: MediaType.TV,
		before: () => (items = [show(SHOW, 100, 1), ...titles().slice(1)]),
		run: (v) => v.data().handleMarkWatched(v.card(SHOW)!),
	},
	{
		name: "mark a movie",
		type: MediaType.MOVIE,
		run: (v) => v.data().handleMarkWatched(v.card(MOVIE)!),
	},
	{
		name: "pause a show",
		type: MediaType.TV,
		run: (v) => v.data().handleStopWatching(v.card(SHOW)!),
	},
	{
		name: "remove a movie",
		type: MediaType.MOVIE,
		run: (v) => v.data().handleRemoveFromWatchlist(v.card(MOVIE)!),
	},
	{
		name: "mark through an episode",
		type: MediaType.TV,
		run: (v) => v.data().handleMarkWatchedThrough(SHOW, 1, 3),
	},
	{
		name: "unwatch an episode",
		type: MediaType.TV,
		run: (v) => v.data().handleUnmarkEpisode(SHOW, 1, 1),
	},
	{
		name: "carousel mark",
		type: MediaType.TV,
		run: (v) => v.data().handleCarouselMarkWatched(SHOW, 1, 1),
	},
	{
		name: "skip a rewatch episode",
		type: MediaType.TV,
		before: () => (items = [show(SHOW, 100, 4, "rewatching"), ...titles().slice(1)]),
		run: (v) => v.data().handleSkipEpisode(SHOW, 1, 1),
	},
];

async function outcome(action: (typeof ACTIONS)[number], filter: MediaFilter) {
	localStorage.clear();
	items = titles();
	action.before?.();
	const view = await open(filter);
	const id = action.type === MediaType.TV ? SHOW : MOVIE;
	await act(async () => {
		const done = action.run(view);
		await vi.advanceTimersByTimeAsync(500);
		await done;
	});
	await act(() => vi.advanceTimersByTimeAsync(2000));
	const written = Object.entries(writes).flatMap(([name, fn]) =>
		fn.mock.calls.map((args) => `${name} ${JSON.stringify(args)}`),
	);
	const result = {
		card: JSON.stringify(view.card(id)),
		updating: view.data().updatingShows.get(id) ?? null,
		written,
		saved: JSON.stringify(savedCard(id)),
	};
	view.unmount();
	for (const fn of Object.values(writes)) fn.mockClear();
	return result;
}

describe("Watch List under the Home filter", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
		localStorage.clear();
		items = titles();
		offPages = new Set();
		requested.length = 0;
	});
	afterEach(() => {
		useMediaFilterStore.getState().reset();
		for (const source of Object.values(HoldSource)) watchlistHold.end(source);
		vi.useRealTimers();
		for (const fn of Object.values(writes)) fn.mockClear();
	});

	it("shows one type, and All again as before", async () => {
		const view = await open(MediaFilter.ALL);
		expect(view.cards()).toEqual([4, 3, 2, 1]);
		pick(MediaFilter.MOVIE);
		expect(view.cards()).toEqual([4, 2]);
		pick(MediaFilter.TV);
		expect(view.cards()).toEqual([3, 1]);
		pick(MediaFilter.ALL);
		expect(view.cards()).toEqual([4, 3, 2, 1]);
		expect(requested).toEqual(["movie", "tv"]);
	});

	it.each(ACTIONS)(
		"$name: same row, writes and saved copy under All and its type",
		async (action) => {
			const type = action.type === MediaType.TV ? MediaFilter.TV : MediaFilter.MOVIE;
			const all = await outcome(action, MediaFilter.ALL);
			const filtered = await outcome(action, type);
			expect(all.written.length).toBeGreaterThan(0);
			expect(filtered).toEqual(all);
		},
	);

	it("a filtered session leaves the saved Watch List with both types", async () => {
		const view = await open(MediaFilter.MOVIE);
		await act(() => vi.advanceTimersByTimeAsync(2000));
		for (const id of [1, 2, 3, 4]) expect(savedCard(id)).not.toBeNull();
		view.unmount();
	});

	it("a title past the loaded pages shows only under its type", async () => {
		offPages = new Set(["movie_2"]);
		const view = await open(MediaFilter.ALL);
		expect(view.cards()).toEqual([4, 3, 1]);
		pick(MediaFilter.MOVIE);
		expect(view.cards()).toEqual([4, 2]);
		await act(async () => {
			void view.data().handleMarkWatched(view.card(2)!);
			await vi.advanceTimersByTimeAsync(500);
		});
		expect(writes.markMovieWatched).toHaveBeenCalledTimes(1);
		expect(view.cards()).toEqual([4]);
	});

	it("switching filters while a mark saves shows one state of the title", async () => {
		let fail!: (e: Error) => void;
		writes.markMovieWatched.mockImplementationOnce(() => new Promise<void>((_, no) => (fail = no)));
		const view = await open(MediaFilter.MOVIE);
		await act(async () => {
			void view.data().handleMarkWatched(view.card(MOVIE)!);
			await vi.advanceTimersByTimeAsync(500);
		});
		expect(view.cards()).toEqual([4]);
		pick(MediaFilter.ALL);
		expect(view.cards()).toEqual([4, 3, 1]);
		pick(MediaFilter.MOVIE);
		expect(view.cards()).toEqual([4]);
		await act(async () => {
			fail(new Error("offline"));
			await vi.advanceTimersByTimeAsync(500);
		});
		expect(view.cards()).toEqual([4, 2]);
		pick(MediaFilter.ALL);
		expect(view.cards()).toEqual([4, 3, 2, 1]);
	});

	it("adding a title of the other type goes back to All; the same type keeps the filter", async () => {
		const view = await open(MediaFilter.MOVIE);
		act(() => emitShowAdded(movie(9, 900) as never));
		expect(useMediaFilterStore.getState().filter).toBe(MediaFilter.MOVIE);
		act(() => emitShowAdded(show(8, 900) as never));
		expect(useMediaFilterStore.getState().filter).toBe(MediaFilter.ALL);
		view.unmount();
	});

	it("a sync from another device never changes the filter", async () => {
		const view = await open(MediaFilter.MOVIE);
		items = [show(7, 900), ...items];
		view.rerender();
		await act(() => vi.advanceTimersByTimeAsync(1000));
		expect(useMediaFilterStore.getState().filter).toBe(MediaFilter.MOVIE);
		expect(view.cards()).toEqual([4, 2]);
	});
});
