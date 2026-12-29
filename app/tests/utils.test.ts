import { test } from "node:test";
import assert from "node:assert/strict";
import {
	isGenericEpisodeTitle,
	pickEpisodeTitle,
	isIncompleteCatalog,
	hasMissingDisplayData,
	needsTmdbHeal,
	selectStaleCatalogItems,
	patchCatalogSeason,
	catalogNextEpisodeTitle,
	trimPastQueue,
	placeholderTargets,
	recentTitleChecks,
	titlesFromCatalog,
	applyTitles,
	todayStr,
} from "../src/utils";
import { isShowVisible } from "../src/hooks/useVisibleTracking";
import { MediaType, WatchStatus } from "../src/enums";
import type { CatalogShow, UpcomingEpisode } from "../src/types";

// ---------- episode titles ----------
test("placeholder episode names are detected", () => {
	for (const t of ["Episode 1", "episode 12", " Episode 3 ", "", null, undefined]) {
		assert.equal(isGenericEpisodeTitle(t), true, String(t));
	}
	for (const t of ["Pilot", "Episode One", "The Episode 1 Story", "1st Quarter"]) {
		assert.equal(isGenericEpisodeTitle(t), false, t);
	}
});

test("pickEpisodeTitle prefers a real title", () => {
	assert.equal(pickEpisodeTitle("Episode 1", "Pilot"), "Pilot");
	assert.equal(pickEpisodeTitle("Pilot", "Episode 1"), "Pilot");
	assert.equal(pickEpisodeTitle("Episode 1", null), "Episode 1");
	assert.equal(pickEpisodeTitle(null, undefined), null);
});

// ---------- cache → Firestore → TMDB ----------
const cat = (o: Partial<CatalogShow> = {}) =>
	({
		title: "Show",
		posterPath: "/p.jpg",
		status: "Returning Series",
		seasons: [
			{
				seasonNumber: 1,
				episodes: [
					{ episodeNumber: 1, title: "Pilot", airDate: "2025-01-01" },
					{ episodeNumber: 2, title: "Episode 2", airDate: "2025-01-08" },
					{ episodeNumber: 3, title: "Episode 3", airDate: "2099-01-01" },
					{ episodeNumber: 4, title: "Episode 4" },
				],
			},
		],
		...o,
	}) as unknown as CatalogShow;
const item = (o: Record<string, unknown> = {}) => ({
	id: "tv_1",
	mediaType: MediaType.TV,
	nextEpisode: { season: 1, episode: 1 },
	nextEpisodeName: "Pilot",
	catalogShow: cat() as CatalogShow | null,
	...o,
});

test("complete cached catalog → no Firestore read, no TMDB call", () => {
	const i = item();
	assert.equal(hasMissingDisplayData(i, i.catalogShow!), false);
	assert.equal(needsTmdbHeal(i, false), false);
	assert.equal(needsTmdbHeal(i, true), false);
});

test("missing poster → Firestore first; TMDB only after Firestore was tried", () => {
	const i = item({ catalogShow: cat({ posterPath: null }) });
	assert.equal(hasMissingDisplayData(i, i.catalogShow!), true);
	assert.equal(needsTmdbHeal(i, false), false);
	assert.equal(needsTmdbHeal(i, true), true);
});

test("placeholder next-episode name triggers refresh once the episode has aired", () => {
	const i = item({ nextEpisode: { season: 1, episode: 2 }, nextEpisodeName: "Episode 2" });
	assert.equal(hasMissingDisplayData(i, i.catalogShow!), true);
});

test("placeholder name on an episode still to come (or undated) is TMDB's real name: no heal", () => {
	const future = item({ nextEpisode: { season: 1, episode: 3 }, nextEpisodeName: "Episode 3" });
	assert.equal(hasMissingDisplayData(future, future.catalogShow!), false);
	const undated = item({ nextEpisode: { season: 1, episode: 4 }, nextEpisodeName: "Episode 4" });
	assert.equal(hasMissingDisplayData(undated, undated.catalogShow!), false);
});

test("doc refreshed by anyone inside the cooldown: no refreshShow call", () => {
	const i = item({ catalogShow: cat({ posterPath: null, lastTmdbCheckAt: Date.now() - 60_000 }) });
	assert.equal(needsTmdbHeal(i, true), false);
});

// ---------- season heal from fresh TMDB data ----------
const tmdbEp = (n: number, name: string, o: Record<string, unknown> = {}) => ({
	episode_number: n,
	name,
	overview: "",
	air_date: null,
	runtime: null,
	still_path: null,
	...o,
});

test("corrected TMDB title patches the cached season (stale real title never looked missing)", () => {
	const c = cat({
		seasons: [
			{
				seasonNumber: 1,
				episodeCount: 3,
				airDate: null,
				episodes: [
					{
						episodeNumber: 3,
						title: "Tori's Magic Locker",
						overview: "",
						airDate: null,
						runtime: null,
						stillPath: null,
					},
				],
			},
		],
	});
	const i = item({
		nextEpisode: { season: 1, episode: 3 },
		nextEpisodeName: "Tori's Magic Locker",
		catalogShow: c,
	});
	assert.equal(hasMissingDisplayData(i, c), false);
	const patched = patchCatalogSeason(c, 1, [
		tmdbEp(3, "Underworld Understudy", { still_path: "/s.jpg", runtime: 22 }),
	]);
	assert.ok(patched);
	const ep = patched!.seasons[0].episodes[0];
	assert.equal(ep.title, "Underworld Understudy");
	assert.equal(ep.stillPath, "/s.jpg");
	assert.equal(ep.runtime, 22);
	assert.equal(
		catalogNextEpisodeTitle(patched, { season: 1, episode: 3 }),
		"Underworld Understudy",
	);
	// Input untouched (cache entries are shared)
	assert.equal(c.seasons[0].episodes[0].title, "Tori's Magic Locker");
});

test("season heal: no diff → null; blanks / placeholders never overwrite real data", () => {
	const c = cat();
	assert.equal(patchCatalogSeason(c, 1, [tmdbEp(1, "Pilot")]), null);
	assert.equal(patchCatalogSeason(c, 1, [tmdbEp(1, "Episode 1")]), null);
	assert.equal(patchCatalogSeason(c, 1, [tmdbEp(1, "")]), null);
	assert.equal(patchCatalogSeason(c, 2, [tmdbEp(1, "Other")]), null);
	assert.equal(patchCatalogSeason(c, 1, []), null);
	// Placeholder → real is a fix
	assert.equal(
		patchCatalogSeason(c, 1, [tmdbEp(2, "The Real Two")])!.seasons[0].episodes[1].title,
		"The Real Two",
	);
});

test("season heal keeps TVMaze-localized air days, patches plain ones", () => {
	const c = cat({
		seasons: [
			{
				seasonNumber: 1,
				episodeCount: 2,
				airDate: null,
				episodes: [
					{
						episodeNumber: 1,
						title: "A",
						overview: "",
						airDate: "2026-01-02",
						airStamp: "2026-01-02T01:00:00Z",
						runtime: null,
						stillPath: null,
					},
					{
						episodeNumber: 2,
						title: "B",
						overview: "",
						airDate: "2026-01-08",
						runtime: null,
						stillPath: null,
					},
				],
			},
		],
	});
	assert.equal(patchCatalogSeason(c, 1, [tmdbEp(1, "A", { air_date: "2026-01-01" })]), null);
	const p = patchCatalogSeason(c, 1, [tmdbEp(2, "B", { air_date: "2026-01-09" })]);
	assert.equal(p!.seasons[0].episodes[1].airDate, "2026-01-09");
	assert.equal(p!.seasons[0].episodes[0], c.seasons[0].episodes[0]);
});

test("catalogNextEpisodeTitle ignores placeholders / missing", () => {
	assert.equal(catalogNextEpisodeTitle(cat(), { season: 1, episode: 2 }), null);
	assert.equal(catalogNextEpisodeTitle(cat(), { season: 1, episode: 1 }), "Pilot");
	assert.equal(catalogNextEpisodeTitle(null, { season: 1, episode: 1 }), null);
	assert.equal(catalogNextEpisodeTitle(cat(), null), null);
});

test("movie credits: missing → refresh, present → none", () => {
	const m = item({ mediaType: MediaType.MOVIE });
	assert.equal(hasMissingDisplayData(m, m.catalogShow!), true);
	const m2 = item({
		mediaType: MediaType.MOVIE,
		catalogShow: cat({ credits: { directors: [], writers: [], producers: [] } }),
	});
	assert.equal(hasMissingDisplayData(m2, m2.catalogShow!), false);
});

test("no catalog / search stand-in → TMDB only after Firestore was tried", () => {
	assert.equal(needsTmdbHeal(item({ catalogShow: null }), false), false);
	assert.equal(needsTmdbHeal(item({ catalogShow: null }), true), true);
	assert.equal(isIncompleteCatalog(cat({ partial: true })), true);
	assert.equal(isIncompleteCatalog(cat({ title: "" })), true);
});

test("after a server sync only changed shows are re-read", () => {
	const items = [
		item({ id: "tv_1" }),
		item({ id: "tv_2" }),
		item({ id: "tv_3", catalogShow: cat({ status: "Ended" }) }),
		item({ id: "movie_9", mediaType: MediaType.MOVIE }),
	];
	const ids = (r: typeof items) => r.map((i) => i.id);
	assert.deepEqual(ids(selectStaleCatalogItems(items, "S1", "S1", ["tv_2"])), ["tv_2"]);
	assert.deepEqual(ids(selectStaleCatalogItems(items, "S1", "S1", [])), []);
	assert.deepEqual(ids(selectStaleCatalogItems(items, "S0", "S1", ["tv_2"])), ["tv_1", "tv_2"]);
	assert.deepEqual(ids(selectStaleCatalogItems(items, null, "S1", ["tv_2"])), ["tv_1", "tv_2"]);
	assert.deepEqual(ids(selectStaleCatalogItems(items, "S1", "S1", null)), ["tv_1", "tv_2"]);
});

// ---------- upcoming past-days queue ----------
const ep = (date: string, id = 1, e = 1): UpcomingEpisode => ({
	tmdbShowId: id,
	showTitle: "S",
	posterPath: null,
	season: 1,
	episode: e,
	episodeTitle: `Episode ${e}`,
	airDate: date,
	runtime: null,
});
const day = (n: number) => `2026-10-${String(n).padStart(2, "0")}`;

test("past queue keeps only aired episodes, sorted and deduped", () => {
	const r = trimPastQueue(
		[ep(day(9)), ep(day(5), 2), ep(day(3), 3), ep(day(5), 2), ep(day(12), 4)],
		day(9),
	);
	assert.deepEqual(
		r.map((e) => e.airDate),
		[day(3), day(5)],
	);
});

test("past queue: the 21st day pushes out the oldest", () => {
	let q: UpcomingEpisode[] = [];
	for (let d = 1; d <= 20; d++) q = trimPastQueue([...q, ep(day(d), d)], day(d + 1));
	assert.equal(new Set(q.map((e) => e.airDate)).size, 20);
	q = trimPastQueue([...q, ep(day(21), 21)], day(22));
	const dates = [...new Set(q.map((e) => e.airDate))];
	assert.equal(dates.length, 20);
	assert.equal(dates[0], day(2));
	assert.equal(dates[dates.length - 1], day(21));
});

test("past queue: several episodes on one day count as one day", () => {
	assert.equal(trimPastQueue([ep(day(1), 1), ep(day(1), 2), ep(day(1), 3)], day(2)).length, 3);
});

test("placeholder titles: targets, cache lookup, patch", () => {
	const eps: UpcomingEpisode[] = [
		ep(day(10), 5, 1),
		ep(day(11), 5, 2),
		{ ...ep(day(10), 6, 1), episodeTitle: "Real" },
		{ ...ep(day(10), 7, 1), mediaType: MediaType.MOVIE },
	];
	assert.deepEqual([...placeholderTargets(eps, new Set()).keys()], ["5_1"]);
	assert.equal(placeholderTargets(eps, new Set(["5_1"])).size, 0);
	const titles = titlesFromCatalog(cat(), 5, 1);
	assert.deepEqual([...titles], [["5_1_1", "Pilot"]]);
	const patched = applyTitles(eps, titles);
	assert.equal(patched[0].episodeTitle, "Pilot");
	assert.equal(patched[1].episodeTitle, "Episode 2");
	assert.equal(applyTitles(patched, titles), patched, "unchanged → same reference");
	assert.equal(
		applyTitles([eps[2]], new Map([["6_1_1", "Other"]]))[0].episodeTitle,
		"Real",
		"never overwrites a real title",
	);
});

// ---------- watchlist visibility ----------
test("unreleased show without catalog or air date stays off the watchlist", () => {
	const base = {
		status: WatchStatus.WATCHING,
		mediaType: MediaType.TV,
		nextEpisode: { season: 1, episode: 1 },
		nextEpisodeAirDate: null as string | null,
		catalogShow: null as CatalogShow | null,
	} as any;
	assert.equal(isShowVisible(base), false);
	assert.equal(isShowVisible({ ...base, nextEpisodeAirDate: "2020-01-01" }), true);
	assert.equal(isShowVisible({ ...base, nextEpisodeAirDate: "2999-01-01" }), false);
	const withEp = (airDate: string | null) =>
		({ seasons: [{ seasonNumber: 1, episodes: [{ episodeNumber: 1, airDate }] }] }) as any;
	assert.equal(isShowVisible({ ...base, catalogShow: withEp(todayStr()) }), true);
	assert.equal(isShowVisible({ ...base, catalogShow: withEp(null) }), false);
	assert.equal(
		isShowVisible({ ...base, status: WatchStatus.COMPLETED, nextEpisodeAirDate: "2020-01-01" }),
		false,
	);
});

test("share URLs point at the web show page", async () => {
	const { showShareUrl } = await import("../src/utils");
	assert.equal(showShareUrl(MediaType.TV, 1399), "https://example.web.app/show/tv/1399");
	assert.equal(showShareUrl(MediaType.MOVIE, 550), "https://example.web.app/show/movie/550");
});

test("profile formatters", async () => {
	const { formatCount, formatTime, scaledPhotoURL } = await import("../src/utils");
	assert.equal(formatCount(999), "999");
	assert.equal(formatCount(1200), "1.2K");
	assert.equal(formatCount(2000), "2K");
	assert.equal(formatCount(2_500_000), "2.5M");
	assert.equal(formatTime(40), "40m");
	assert.equal(formatTime(312), "5h 12m");
	assert.equal(formatTime(3 * 1440 + 240), "3d 4h");
	assert.equal(formatTime(380 * 1440), "1y 15d");
	assert.equal(scaledPhotoURL("https://x/photo=s96-c", 100, 2), "https://x/photo=s200-c");
});

test("load errors map to not found / offline / server copy", async () => {
	const { describeLoadError } = await import("../src/utils");
	const { LoadErrorKind } = await import("../src/enums");
	const nf = describeLoadError({ response: { status: 404 } }, MediaType.MOVIE);
	assert.equal(nf.kind, LoadErrorKind.NOT_FOUND);
	assert.equal(nf.title, "You might be lost");
	assert.equal(nf.canRetry, false);
	assert.equal(nf.code, "404");
	assert.equal(describeLoadError(null, MediaType.TV).kind, LoadErrorKind.NOT_FOUND, "no data = not found");
	const off = describeLoadError({ code: "ERR_NETWORK", message: "Network Error" }, MediaType.TV);
	assert.deepEqual([off.kind, off.canRetry, off.code], [LoadErrorKind.OFFLINE, true, "NETWORK"]);
	const srv = describeLoadError({ response: { status: 500 } }, MediaType.TV);
	assert.deepEqual([srv.kind, srv.canRetry, srv.code], [LoadErrorKind.SERVER, true, "500"]);
	assert.match(srv.message, /this show/);
});

test("ordinal + markWatchedLabel: rewatch runs get an ordinal label", async () => {
	const { ordinal, markWatchedLabel } = await import("../src/utils/format");
	assert.deepEqual(
		[1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal),
		["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"],
	);
	assert.equal(markWatchedLabel(0), "Mark as Watched");
	assert.equal(markWatchedLabel(2), "Mark 2nd Rewatch");
});

test("groupCalendarDay: one card per show, episodes sorted; movies stay single", async () => {
	const { groupCalendarDay, episodeCountLabel } = await import("../src/utils/calendarGroups");
	const { MediaType } = await import("../src/enums");
	const ep = (id: number, season: number, episode: number, mediaType = MediaType.TV) => ({
		tmdbShowId: id,
		mediaType,
		season,
		episode,
	});
	const groups = groupCalendarDay([ep(1, 1, 3), ep(2, 0, 0, MediaType.MOVIE), ep(1, 1, 1), ep(3, 2, 5), ep(1, 1, 2)]);
	assert.deepEqual(
		groups.map((g) => [g.key, g.episodes.map((e) => e.episode)]),
		[
			["tv_1", [1, 2, 3]],
			["movie_2", [0]],
			["tv_3", [5]],
		],
	);
	assert.equal(groups[0].first.episode, 1);

	// Air-time order; a group goes by its first episode's time; untimed cards last
	const at = (id: number, episode: number, airStamp?: string) => ({ ...ep(id, 1, episode), airStamp });
	const timed = groupCalendarDay([
		at(9, 1),
		at(7, 2, "2026-04-09T03:00:00Z"),
		at(7, 1, "2026-04-09T01:00:00Z"),
		at(8, 4, "2026-04-09T02:00:00Z"),
	]);
	assert.deepEqual(timed.map((g) => g.key), ["tv_7", "tv_8", "tv_9"]);
	assert.equal(episodeCountLabel(groups[0].episodes), "3 Episodes");
	const { seasonRangeLabel } = await import("../src/utils/calendarGroups");
	assert.equal(seasonRangeLabel(groups[0].episodes), "Season 01");
	assert.equal(seasonRangeLabel([ep(1, 1, 10), ep(1, 2, 2)]), "Season 01–02");
	const { groupSubtitle } = await import("../src/utils/calendarGroups");
	const day = (...eps: number[]) => eps.map((n) => ep(1, 1, n));
	assert.equal(groupSubtitle(day(1, 2, 3, 4, 5, 6, 7, 8)), "Season 01 | E01–E08");
	assert.equal(groupSubtitle(day(9, 10)), "Season 01 | E09–E10");
	assert.equal(groupSubtitle(day(1, 2, 3, 5)), "Season 01 | E01–E03, E05");
	assert.equal(groupSubtitle([ep(1, 1, 10), ep(1, 2, 1), ep(1, 2, 2)]), "S01 E10–S02 E02");
});

test("titleCase: capitalised words, short joining words kept lower-case unless first", async () => {
	const { titleCase } = await import("../src/utils/format");
	assert.equal(titleCase("based on novel or book"), "Based on Novel or Book");
	assert.equal(titleCase("the office"), "The Office");
	assert.equal(titleCase("mentor protégé relationship"), "Mentor Protégé Relationship");
	assert.equal(titleCase("1990s"), "1990s");
	assert.equal(titleCase("time travel"), "Time Travel");
});

test("recentTitleChecks: seasons asked inside the window stay skipped across launches", () => {
	const now = 1_000_000_000;
	const hour = 60 * 60 * 1000;
	const { recent, kept } = recentTitleChecks(
		{ "5_1": now - hour, "6_2": now - 13 * hour, "7_1": now + hour, bad: "x" as unknown as number },
		now,
		12 * hour,
	);
	assert.deepEqual([...recent], ["5_1"]);
	assert.deepEqual(kept, { "5_1": now - hour });
	assert.equal(recentTitleChecks(null, now, 12 * hour).recent.size, 0);
});

test("rewatchLabels / resumeRewatchLabels: the run's ordinal, shortening to fit", async () => {
	const { rewatchLabels, resumeRewatchLabels } = await import("../src/utils/format");
	assert.deepEqual(rewatchLabels(2), ["Rewatch 2nd Time", "2nd Watch", "Rewatch"]);
	assert.deepEqual(rewatchLabels(11), ["Rewatch 11th Time", "11th Watch", "Rewatch"]);
	assert.deepEqual(rewatchLabels(1), ["Rewatch"]);
	assert.deepEqual(resumeRewatchLabels(3), ["Resume 3rd Rewatch", "Resume Rewatch", "Resume"]);
});

test("withOriginalServices: a Netflix / Amazon original lists its service in every region", async () => {
	const { withOriginalServices } = await import("../src/utils/providerNames");
	const region = (...names: string[]) => ({
		providers: names.map((name, id) => ({ id, name, logo: "" })),
		link: null,
		updatedAt: 0,
	});
	const names = (r: any) => r?.providers.map((p: any) => p.name);
	// Missing in the region → first
	assert.deepEqual(names(withOriginalServices(region("Hulu"), [{ name: "Netflix" }])), ["Netflix", "Hulu"]);
	assert.deepEqual(names(withOriginalServices(region(), [{ name: "Amazon MGM Studios" }])), [
		"Amazon Prime Video",
	]);
	assert.deepEqual(names(withOriginalServices(region(), [{ name: "Prime Video" }])), ["Amazon Prime Video"]);
	// Already listed (any spelling) or no matching studio → same answer back
	const listed = region("Amazon Prime Video");
	assert.equal(withOriginalServices(listed, [{ name: "Amazon Studios" }]), listed);
	const other = region("Max");
	assert.equal(withOriginalServices(other, [{ name: "Warner Bros. Pictures" }, { name: "Amazonas Films" }]), other);
	assert.equal(withOriginalServices(undefined, [{ name: "Netflix" }]), undefined);
});
