import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HoldSource, LIST_QUIET_MS } from "@app/enums";
import { watchlistHold } from "@app/utils/listHold";
import { emitShowAdded } from "@app/utils/watchlistEvents";

let items: unknown[] = [];
const none = { loading: false, loadMore: () => {}, loadingMore: false, hasMore: false };
const markEpisodeWatched = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@app/hooks", async (original) => ({
	...(await original<object>()),
	useWatchlist: () => ({
		...none,
		items,
		pageItems: items,
		typed: {},
		requestType: () => {},
		removeItem: () => {},
		healShown: () => {},
	}),
	useWatchedEpisodes: () => ({ ...none, episodes: [] }),
	useWatchedMovies: () => ({ ...none, movies: [] }),
	useUpcomingMutations: () => ({ removeShowFromUpcoming: () => {} }),
}));
vi.mock("@app/services", async (original) => ({
	...(await original<object>()),
	markEpisodeWatched,
}));

import { useWatchlistData } from "@app/screens/HomeScreen/WatchlistTab/useWatchlistData";

/** Later than the episodes' air date: the marks decide the order */
const MARKED_FROM = Date.UTC(2024, 0, 1);
const show = (tmdbId: number, priority: number, episode = 1) => ({
	id: `tv_${tmdbId}`,
	tmdbId,
	mediaType: "tv",
	status: "watching",
	title: `Show ${tmdbId}`,
	posterPath: null,
	rewatchCount: 0,
	nextEpisode: { season: 1, episode },
	nextEpisodeAirDate: "2020-01-01",
	priorityDate: { toMillis: () => MARKED_FROM + priority },
	catalogShow: {
		seasons: [
			{
				seasonNumber: 1,
				episodes: [1, 2, 3, 4].map((n) => ({
					episodeNumber: n,
					name: `Ep ${n}`,
					airDate: "2020-01-01",
					runtime: 40,
				})),
			},
		],
	},
});
const cardOf = (row: unknown) => (row as { item: never }).item;
const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
	<QueryClientProvider client={client}>{children}</QueryClientProvider>
);

describe("Watch List held still while it's used", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		localStorage.clear();
		items = [show(1, 300), show(2, 200), show(3, 100)];
	});
	afterEach(() => {
		for (const source of Object.values(HoldSource)) watchlistHold.end(source);
		vi.useRealTimers();
		markEpisodeWatched.mockClear();
	});
	const open = async () => {
		const view = renderHook(() => useWatchlistData("u1"), { wrapper });
		await act(() => vi.advanceTimersByTimeAsync(5000));
		const cards = () =>
			view.result.current.listData.flatMap((i) => (i.type === "show" ? [i.item.tmdbId] : []));
		return { ...view, cards };
	};
	const sync = async (next: unknown[], view: { rerender: () => void }) => {
		items = next;
		view.rerender();
		await act(() => vi.advanceTimersByTimeAsync(100));
	};

	it("a sync's new order waits for the swipe to end, then lands", async () => {
		const view = await open();
		expect(view.cards()).toEqual([1, 2, 3]);
		watchlistHold.start(HoldSource.SWIPE);
		await sync([show(9, 900), show(3, 800), show(1, 300), show(2, 200)], view);
		await act(() => vi.advanceTimersByTimeAsync(3000));
		expect(view.cards()).toEqual([1, 2, 3]);
		watchlistHold.end(HoldSource.SWIPE);
		await act(() => vi.advanceTimersByTimeAsync(LIST_QUIET_MS * 2 + 100));
		expect(view.cards()).toEqual([9, 3, 1, 2]);
	});

	it("untouched, it lands at once", async () => {
		const view = await open();
		await sync([show(3, 800), show(1, 300), show(2, 200)], view);
		expect(view.cards()).toEqual([3, 1, 2]);
	});

	it("the user's own mark still shows at once, without the sync's changes", async () => {
		const view = await open();
		watchlistHold.start(HoldSource.TOUCH);
		await sync([show(9, 900), show(1, 300), show(2, 200), show(3, 100)], view);
		const card = view.result.current.listData.find(
			(i) => i.type === "show" && i.item.tmdbId === 3,
		)!;
		await act(async () => {
			void view.result.current.handleMarkWatched(cardOf(card));
			await vi.advanceTimersByTimeAsync(200);
		});
		expect(markEpisodeWatched).toHaveBeenCalledTimes(1);
		expect(view.cards()).toEqual([3, 1, 2]);
	});

	it("a card that left meanwhile stays put, but marking it does nothing", async () => {
		const view = await open();
		watchlistHold.start(HoldSource.TOUCH);
		await sync([show(1, 300), show(3, 100)], view);
		expect(view.cards()).toEqual([1, 2, 3]);
		const card = view.result.current.listData.find(
			(i) => i.type === "show" && i.item.tmdbId === 2,
		)!;
		await act(async () => {
			expect(await view.result.current.handleMarkWatched(cardOf(card))).toBe(false);
		});
		expect(markEpisodeWatched).not.toHaveBeenCalled();
	});

	/** Added on another screen: the event, then the tracking doc it wrote */
	const add = async (tmdbId: number, view: { rerender: () => void }) => {
		const added = show(tmdbId, 900);
		act(() => emitShowAdded(added as never));
		await sync([added, ...items], view);
	};

	it("a title the user just added shows at once, even while the list is scrolled", async () => {
		const view = await open();
		watchlistHold.start(HoldSource.SCROLL);
		await add(9, view);
		expect(view.cards()).toEqual([9, 1, 2, 3]);
		expect(view.result.current.lastAdded?.tmdbId).toBe(9);
	});
});
