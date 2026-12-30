import { test } from "node:test";
import assert from "node:assert/strict";
import { MediaFilter, MediaType, WatchStatus } from "../src/enums";
import { filterSavedList, matchesFilter, narrowHistory } from "../src/utils/mediaFilter";
import { applyTypeChanges, docsBeyondPages, isTypeSetValid } from "../src/utils/typeSet";
import { firstUpcomingRow, upcomingRows } from "../src/utils/upcomingList";
import { funnelMorphPath, growXPath, pillMotion, typeIconMotion } from "../src/utils/filterMorph";
import { withCaughtUp } from "../src/utils/watchlistList";
import { historyToLoad, safeHistory } from "../src/utils/watchedHistory";
import type { TrackingChange } from "../src/utils/trackingSync";
import type { UpcomingEpisode } from "../src/types/tmdb";
import type { WatchlistListItem } from "../src/types/watchlist";

test("a title with no type counts as TV; All matches everything", () => {
	assert.ok(matchesFilter(undefined, MediaFilter.TV));
	assert.ok(!matchesFilter(undefined, MediaFilter.MOVIE));
	assert.ok(matchesFilter(MediaType.MOVIE, MediaFilter.ALL));
	assert.ok(!matchesFilter(MediaType.TV, MediaFilter.MOVIE));
});

test("a saved list cut to one type drops the other's rows and any heading left empty", () => {
	const list = [
		{ type: "sectionHeader", title: "Previously Watched" },
		{ type: "watchedEpisode" },
		{ type: "sectionHeader", title: "What's Up Next" },
		{ type: "show", card: { mediaType: MediaType.TV } },
		{ type: "show", card: { mediaType: MediaType.MOVIE } },
	];
	assert.equal(filterSavedList(list, MediaFilter.ALL), list);
	assert.deepEqual(
		filterSavedList(list, MediaFilter.MOVIE).map((r) => r.type),
		["sectionHeader", "show"],
	);
	assert.deepEqual(
		filterSavedList(list, MediaFilter.TV).map((r) => r.type),
		["sectionHeader", "watchedEpisode", "sectionHeader", "show"],
	);
});

test("one type's history neither waits for nor loads the other", () => {
	const eps = [{ time: 30 }, { time: 20 }];
	const movies = [{ time: 10 }, { time: 5 }];
	// All: episodes older than 20 may still come, so the movies below that can't be placed yet
	assert.equal(safeHistory(eps, movies, true, false).length, 2);
	const movie = narrowHistory(eps, movies, true, true, MediaFilter.MOVIE);
	assert.deepEqual(movie, { eps: [], movies, hasMoreEps: false, hasMoreMovies: true });
	assert.equal(
		safeHistory(movie.eps, movie.movies, movie.hasMoreEps, movie.hasMoreMovies).length,
		2,
	);
	assert.deepEqual(historyToLoad(movie.eps, movie.movies, movie.hasMoreEps, movie.hasMoreMovies), {
		episodes: false,
		movies: true,
	});
});

const stamp = (seconds: number) => ({ seconds, nanoseconds: 0 });
type Doc = {
	id: string;
	mediaType: MediaType;
	status: WatchStatus;
	priorityDate: ReturnType<typeof stamp>;
	updatedAt: ReturnType<typeof stamp>;
};
const doc = (id: string, o: Partial<Doc> = {}): Doc => ({
	id,
	mediaType: MediaType.MOVIE,
	status: WatchStatus.WATCHING,
	priorityDate: stamp(1),
	updatedAt: stamp(1),
	...o,
});
const upsert = (d: Doc): TrackingChange<Doc> => ({ kind: "upsert", doc: d }) as TrackingChange<Doc>;

test("a type's set takes its active titles, and keeps one that then leaves", () => {
	const held = new Set<string>();
	let docs = applyTypeChanges<Doc>(
		[],
		[
			upsert(doc("a")),
			upsert(doc("b", { status: WatchStatus.COMPLETED })),
			upsert(doc("c", { mediaType: MediaType.TV })),
		],
		MediaType.MOVIE,
		held,
	);
	assert.deepEqual(
		docs.map((d) => d.id),
		["a"],
	);
	docs = applyTypeChanges(
		docs,
		[upsert(doc("a", { status: WatchStatus.COMPLETED, updatedAt: stamp(2) }))],
		MediaType.MOVIE,
		held,
	);
	assert.equal(docs[0].status, WatchStatus.COMPLETED);
	docs = applyTypeChanges(
		docs,
		[{ kind: "delete", id: "a" } as TrackingChange<Doc>],
		MediaType.MOVIE,
		held,
	);
	assert.deepEqual(docs, []);
});

test("a change to the other type leaves the set untouched", () => {
	const docs = [doc("a")];
	const next = applyTypeChanges(
		docs,
		[upsert(doc("c", { mediaType: MediaType.TV }))],
		MediaType.MOVIE,
		new Set(),
	);
	assert.equal(next, docs);
});

test("a saved set is good only when brought up to the pages' sync point", () => {
	assert.ok(isTypeSetValid(stamp(5), stamp(5)));
	assert.ok(isTypeSetValid(stamp(6), stamp(5)));
	assert.ok(!isTypeSetValid(stamp(4), stamp(5)));
	assert.ok(!isTypeSetValid(null, stamp(5)));
});

test("beyond the pages: a page's copy of a title is the one used", () => {
	const extra = docsBeyondPages(
		[doc("a")],
		[
			[doc("a"), doc("b")],
			[doc("b"), doc("c")],
		],
	);
	assert.deepEqual(
		extra.map((d) => d.id),
		["b", "c"],
	);
});

const ep = (id: number, mediaType: MediaType, airDate: string) =>
	({
		tmdbShowId: id,
		mediaType,
		airDate,
		season: 1,
		episode: 1,
		title: "",
	}) as unknown as UpcomingEpisode;

test("Upcoming: a date with none of the type has no heading; past days stay; the list opens at today", () => {
	const episodes = [
		ep(1, MediaType.TV, "2026-03-09"),
		ep(2, MediaType.MOVIE, "2026-03-08"),
		ep(3, MediaType.TV, "2026-03-10"),
		ep(4, MediaType.MOVIE, "2026-03-12"),
	];
	const headers = (filter: MediaFilter) =>
		upcomingRows(episodes, filter).flatMap((r) => (r.type === "header" ? [r.date] : []));
	assert.deepEqual(headers(MediaFilter.ALL), [
		"2026-03-08",
		"2026-03-09",
		"2026-03-10",
		"2026-03-12",
	]);
	assert.deepEqual(headers(MediaFilter.MOVIE), ["2026-03-08", "2026-03-12"]);
	assert.deepEqual(headers(MediaFilter.TV), ["2026-03-09", "2026-03-10"]);
	const movies = upcomingRows(episodes, MediaFilter.MOVIE);
	assert.equal(firstUpcomingRow(movies, "2026-03-10"), 2);
	assert.equal(firstUpcomingRow(movies, "2026-04-01"), movies.length - 1);
	assert.equal(firstUpcomingRow([], "2026-03-10"), 0);
});

test("a type with nothing up next gets the caught-up card, unless the account has nothing at all", () => {
	const history = [{ type: "sectionHeader", title: "Previously Watched" }] as WatchlistListItem[];
	const card = withCaughtUp(history, true, MediaFilter.MOVIE, true).at(-1);
	assert.deepEqual(card, { type: "caughtUp", filter: MediaFilter.MOVIE });
	assert.equal(withCaughtUp([], true, MediaFilter.MOVIE, true).length, 2);
	assert.deepEqual(withCaughtUp([], true, MediaFilter.MOVIE, false), []);
	assert.equal(
		withCaughtUp([], false, MediaFilter.TV, true).some((r) => r.type === "caughtUp"),
		false,
	);
});

test("the morph runs from the funnel to the X, the same whichever way", () => {
	assert.ok(funnelMorphPath(0).startsWith("M12.02 4.00"));
	const open = funnelMorphPath(1);
	assert.ok(open.startsWith("M6.00 6.00"));
	assert.ok(open.includes("L18.00 18.00M18.00 6.00"));
	assert.equal(growXPath(0.4), "M0 0");
	assert.equal(growXPath(1), "M6.00 6.00L18.00 18.00M18.00 6.00L6.00 18.00");
	assert.equal(typeIconMotion(0).opacity, 1);
	assert.equal(typeIconMotion(0.5).opacity, 0);
});

test("pills rise from the button, the nearest first", () => {
	for (let i = 0; i < 3; i++) {
		const closed = pillMotion(0, i);
		assert.equal(closed.opacity, 0);
		assert.ok(Math.abs(closed.translateY - (3 - i) * 58) < 1e-9);
		const open = pillMotion(1, i);
		assert.equal(open.opacity, 1);
		assert.ok(Math.abs(open.translateY) < 1e-9);
		assert.ok(Math.abs(open.scale - 1) < 1e-9);
	}
	assert.ok(pillMotion(0.3, 2).scale > pillMotion(0.3, 0).scale);
});
