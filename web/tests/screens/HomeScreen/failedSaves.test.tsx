/** A save that fails: said once, and no row, count or card says otherwise */
import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MediaType, QueryKey } from "@app/enums";
import { Alert } from "react-native";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import auth, { initialAuthState } from "../../../src/store/authSlice";
import ui from "../../../src/store/uiSlice";
import { renderWithProviders, testUser } from "../../render";

const SHOW = 1;
const MOVIE = 2;
const season = (seasonNumber: number) => ({
	seasonNumber,
	episodes: [1, 2].map((episodeNumber) => ({
		episodeNumber,
		title: `Ep ${episodeNumber}`,
		airDate: "2020-01-01",
		runtime: 40,
	})),
});
const items = [
	{
		id: "tv_1",
		tmdbId: SHOW,
		mediaType: MediaType.TV,
		status: "watching",
		title: "Show",
		posterPath: null,
		rewatchCount: 0,
		priorityDate: { toMillis: () => 1 },
		nextEpisode: { season: 1, episode: 1 },
		nextEpisodeAirDate: "2020-01-01",
		catalogShow: { seasons: [season(1), season(2)] },
	},
];
const none = { loading: false, loadMore: () => {}, loadingMore: false, hasMore: false };
const inserted = vi.hoisted(() => ({
	insertWatchedEpisodeCache: vi.fn(() => () => {}),
	insertWatchedMovieCache: vi.fn(() => () => {}),
	setWatchedMovieCount: vi.fn(),
	incrementDailyWatch: vi.fn(),
	decrementDailyWatch: vi.fn(),
}));
const writes = vi.hoisted(() => ({
	markEpisodeWatched: vi.fn(async () => true),
	markMovieWatched: vi.fn(async () => {}),
	markSeasonWatchedCF: vi.fn(async () => {}),
	writeEpisodeWatchCount: vi.fn(async () => 0),
	writeMovieWatchCount: vi.fn(async () => 0),
}));
vi.mock("@app/hooks", async (original) => ({
	...(await original<object>()),
	...inserted,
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
vi.mock("@app/services", async (original) => ({ ...(await original<object>()), ...writes }));

vi.mock("@app/services/warmup", () => ({ warmupFirestoreWrite: () => {} }));

import { useWatchlistScreen } from "@app/screens/HomeScreen/WatchlistTab/useWatchlistScreen";
import EpisodeDetailModal from "../../../src/components/EpisodeDetailModal";

const client = new QueryClient();
const store = configureStore({
	reducer: { auth, ui },
	preloadedState: { auth: { ...initialAuthState, loading: false, user: testUser } },
});
const wrapper = ({ children }: { children: ReactNode }) => (
	<Provider store={store}>
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	</Provider>
);
const failOnce = (fn: { mockRejectedValueOnce: (e: Error) => unknown }) =>
	fn.mockRejectedValueOnce(new Error("write failed"));
const movie = (watchCount: number) =>
	({ id: "2_watched", tmdbId: MOVIE, runtime: 90, watchCount, title: "Movie" }) as never;

describe("Watch List saves that fail", () => {
	const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
	beforeEach(() => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		client.setQueryData([QueryKey.WATCHED_EPISODES, "u1", SHOW], []);
	});
	afterEach(() => {
		for (const fn of [...Object.values(writes), ...Object.values(inserted), alert]) fn.mockClear();
	});
	const open = () => renderHook(() => useWatchlistScreen(() => {}), { wrapper }).result;
	const run = async (action: () => Promise<unknown> | undefined) => {
		let result: unknown;
		await act(async () => {
			result = await action();
		});
		return result;
	};
	const untouched = () => {
		expect(alert).toHaveBeenCalledTimes(1);
		for (const fn of Object.values(inserted)) expect(fn).not.toHaveBeenCalled();
	};

	it("carousel mark", async () => {
		const view = open();
		failOnce(writes.markEpisodeWatched);
		expect(await run(() => view.current.handleCarouselMarkWatched(SHOW, 1, 1))).toBe(false);
		untouched();
		expect(await run(() => view.current.handleCarouselMarkWatched(SHOW, 1, 1))).not.toBe(false);
		expect(inserted.insertWatchedEpisodeCache).toHaveBeenCalledTimes(1);
	});

	it("carousel unwatch", async () => {
		const view = open();
		failOnce(writes.writeEpisodeWatchCount);
		expect(await run(() => view.current.handleUnmarkEpisode(SHOW, 1, 1))).toBe(false);
		untouched();
	});

	const seasonsWritten = () =>
		(writes.markSeasonWatchedCF.mock.calls as unknown as [string, number, number][]).map(
			([, , season]) => season,
		);

	it("mark through two seasons, the second failing: the first's are reported; a retry writes only the second", async () => {
		const view = open();
		writes.markSeasonWatchedCF.mockResolvedValueOnce(undefined);
		failOnce(writes.markSeasonWatchedCF);
		const saved = await run(() => view.current.handleMarkWatchedThrough(SHOW, 2, 2));
		expect(saved).toEqual([
			{ season: 1, episode: 1 },
			{ season: 1, episode: 2 },
		]);
		expect(alert).toHaveBeenCalledTimes(1);
		const rows = inserted.insertWatchedEpisodeCache.mock.calls as unknown as [
			unknown,
			unknown,
			{ season: number },
		][];
		expect(rows.map(([, , row]) => row.season)).toEqual([1, 1]);

		writes.markSeasonWatchedCF.mockClear();
		const rest = await run(() =>
			view.current.handleMarkWatchedThrough(SHOW, 2, 2, new Set(["S01E01", "S01E02"])),
		);
		expect(seasonsWritten()).toEqual([2]);
		expect(rest).toEqual([
			{ season: 2, episode: 1 },
			{ season: 2, episode: 2 },
		]);
	});

	/** A single mark that stays saving until the returned call */
	const heldMark = () => {
		let finish: (counted: boolean) => void = () => {};
		writes.markEpisodeWatched.mockImplementationOnce(
			() =>
				new Promise<boolean>((resolve) => {
					finish = resolve;
				}),
		);
		return () => finish(true);
	};

	it("a repeat while a mark saves (card reopened, the list's own mark) writes once", async () => {
		const view = open();
		const finish = heldMark();
		const results = await run(() => {
			const all = Promise.all([
				view.current.handleCarouselMarkWatched(SHOW, 1, 1),
				view.current.handleCarouselMarkWatched(SHOW, 1, 1),
				view.current.handleMarkWatched(items[0] as never),
			]);
			finish();
			return all;
		});
		expect(writes.markEpisodeWatched).toHaveBeenCalledTimes(1);
		expect(results).toEqual([true, true, true]);
	});

	it("the card opened again while a mark saves shows the watch once it's saved", async () => {
		const view = open();
		const finish = heldMark();
		let marking: Promise<unknown> = Promise.resolve();
		await run(async () => {
			marking = view.current.handleCarouselMarkWatched(SHOW, 1, 1);
			await view.current.handleCardPress(SHOW, MediaType.TV);
		});
		expect(view.current.epModalData?.watchedKeys.get("S01E01")).toBeUndefined();
		await run(() => {
			client.setQueryData(
				[QueryKey.WATCHED_EPISODES, "u1", SHOW],
				[{ id: "1_S01E01", tmdbShowId: SHOW, season: 1, episode: 1, watchCount: 1 }],
			);
			finish();
			return marking;
		});
		expect(view.current.epModalData?.watchedKeys.get("S01E01")).toBe(1);
	});

	it("mark through waits for a mark still saving and doesn't write it again", async () => {
		const view = open();
		const finish = heldMark();
		const saved = await run(() => {
			void view.current.handleCarouselMarkWatched(SHOW, 1, 1);
			const through = view.current.handleMarkWatchedThrough(SHOW, 1, 2);
			expect(writes.markSeasonWatchedCF).not.toHaveBeenCalled();
			finish();
			return through;
		});
		const [call] = writes.markSeasonWatchedCF.mock.calls as unknown as [
			string,
			number,
			number,
			{ episodeNumber: number }[],
		][];
		expect(call[3].map((e) => e.episodeNumber)).toEqual([2]);
		expect(saved).toEqual([
			{ season: 1, episode: 1 },
			{ season: 1, episode: 2 },
		]);
	});

	it("mark through with two marks saving that settle together writes neither again", async () => {
		const view = open();
		const finishFirst = heldMark();
		const finishSecond = heldMark();
		await run(() => {
			void view.current.handleCarouselMarkWatched(SHOW, 1, 1);
			void view.current.handleCarouselMarkWatched(SHOW, 1, 2);
			const through = view.current.handleMarkWatchedThrough(SHOW, 2, 1);
			finishSecond();
			finishFirst();
			return through;
		});
		expect(seasonsWritten()).toEqual([2]);
	});

	it("movie rewatch swipe", async () => {
		const view = open();
		failOnce(writes.markMovieWatched);
		expect(await run(() => view.current.handleMovieSwipeLeft(movie(1)))).toBe(false);
		untouched();
	});

	it("movie unwatch swipe: the row isn't taken for one that left", async () => {
		const view = open();
		failOnce(writes.writeMovieWatchCount);
		expect(await run(() => view.current.handleMovieSwipeRight(movie(1)))).toBe(false);
		untouched();
		expect(view.current.isSwipedOff("movie_2_watched")).toBe(false);
	});
});

describe("Episode card", () => {
	const card = (over: object) =>
		renderWithProviders(
			<EpisodeDetailModal
				visible
				tmdbId={SHOW}
				showTitle="Show"
				showPosterPath={null}
				showBackdropPath={null}
				episodes={[
					{
						season: 1,
						episode: 1,
						title: "Ep 1",
						airDate: "2020-01-01",
						runtime: 40,
						stillPath: null,
						overview: "x",
					},
				]}
				initialIndex={0}
				watchedKeys={NONE_WATCHED}
				currentNextEpisode={{ season: 1, episode: 1 }}
				onMarkWatched={async () => {}}
				onMarkWatchedThrough={async () => {}}
				onUnmarkWatched={async () => {}}
				onClose={() => {}}
				{...over}
			/>,
		);

	it("stays unwatched when the mark failed, and turns watched when it saved", async () => {
		const onMarkWatched = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false);
		onMarkWatched.mockResolvedValue(true);
		card({ onMarkWatched });
		fireEvent.click(await screen.findByText("Mark as Watched"));
		await waitFor(() => expect(screen.getByText("Mark as Watched")).toBeEnabled());
		fireEvent.click(screen.getByText("Mark as Watched"));
		await waitFor(() => expect(screen.queryByText("Mark as Watched")).toBeNull());
		expect(onMarkWatched).toHaveBeenCalledTimes(2);
	});

	it("a card still saving can't be marked again while another card is acted on", async () => {
		// jsdom has no element scrolling (the second card's click brings it to the centre)
		Element.prototype.scrollTo = () => {};
		const onMarkWatched = vi.fn(() => new Promise<boolean>(() => {}));
		card({
			onMarkWatched,
			currentNextEpisode: null,
			episodes: [1, 2].map((episode) => ({
				season: 1,
				episode,
				title: `Ep ${episode}`,
				airDate: "2020-01-01",
				runtime: 40,
				stillPath: null,
				overview: null,
			})),
		});
		fireEvent.click((await screen.findAllByText("Mark as Watched"))[0]);
		fireEvent.click(screen.getByText("Mark as Watched"));
		await act(async () => {});
		expect(screen.queryByText("Mark as Watched")).toBeNull();
		expect(onMarkWatched).toHaveBeenCalledTimes(2);
	});

	it("stays watched when the unwatch failed", async () => {
		const onUnmarkWatched = vi.fn(async () => false);
		card({ onUnmarkWatched, watchedKeys: WATCHED_ONCE });
		fireEvent.click(await screen.findByText("Unwatch"));
		await act(async () => {});
		expect(onUnmarkWatched).toHaveBeenCalledTimes(1);
		expect(screen.getByText("Unwatch")).toBeInTheDocument();
	});
});
const NONE_WATCHED = new Map<string, number>();
const WATCHED_ONCE = new Map([["S01E01", 1]]);
