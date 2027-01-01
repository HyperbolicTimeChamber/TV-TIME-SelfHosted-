/** @react-native-firebase/functions: the Cloud Functions the screens need, done on the made-up account */
import { CloudFunction, MediaType, WatchStatus } from "../../src/enums";
import { catalogIds, catalogShow, USER_ID } from "./data";
import { increment, serverDoc, serverTimestamp, serverWrites, Timestamp } from "./firestore";
import { isHanging, latency, refuses, sleep, traced } from "./net";
import { type Data, FakeError, WriteKind } from "./store";
import { listRow } from "./tmdb";

const user = `users/${USER_ID}`;
const titleId = (d: Data) => `${d.mediaType}_${d.tmdbId}`;
const unavailable = () => new FakeError("functions/unavailable", "UNAVAILABLE");

function titleOf(d: Data): Data {
	const show = serverDoc(`shows/${titleId(d)}`) ?? catalogShow(titleId(d));
	if (!show) throw new FakeError("functions/not-found", "Show not found on TMDB.");
	return show;
}
const SEARCH_BATCH = 40;
const SEARCH_COPIES = 6;

const handlers: Partial<Record<CloudFunction, (data: any) => unknown>> = {
	[CloudFunction.ADD_SHOW]: async (d) => {
		const { trackedBy: _trackedBy, ...show } = titleOf(d);
		return show;
	},
	[CloudFunction.REMOVE_SHOW]: () => ({}),
	[CloudFunction.REFRESH_SHOW]: (d) => {
		const { trackedBy: _trackedBy, ...catalog } = titleOf(d);
		return { refreshed: false, catalog };
	},
	[CloudFunction.REBUILD_UPCOMING]: () => ({ count: 0 }),
	[CloudFunction.MARK_SEASON_WATCHED]: async (d) => {
		const now = Timestamp.now();
		const minutes = d.episodes.reduce((sum: number, e: Data) => sum + (e.runtime || 0), 0);
		const pad = (n: number) => String(n).padStart(2, "0");
		const pointer = {
			lastWatchedAt: now,
			priorityDate: now,
			nextEpisode: d.nextEpisode,
			nextEpisodeName: d.nextEpisodeName ?? null,
			nextEpisodeAirDate: d.nextEpisodeAirDate ?? null,
			...(d.isShowComplete ? { status: WatchStatus.COMPLETED } : {}),
			...(d.status ? { status: d.status } : {}),
			...(typeof d.rewatchCount === "number" ? { rewatchCount: d.rewatchCount } : {}),
		};
		await serverWrites([
			...d.episodes.map((e: Data) => {
				const path = `${user}/watchedEpisodes/${d.tmdbId}_S${pad(d.seasonNumber)}E${pad(e.episodeNumber)}`;
				const first = serverDoc(path) ? {} : { watchedAt: now };
				return {
					path,
					kind: WriteKind.MERGE,
					data: {
						tmdbShowId: d.tmdbId, season: d.seasonNumber, episode: e.episodeNumber, episodeTitle: e.name,
						runtime: e.runtime || 0, lastWatchedAt: now, watchCount: increment(1), ...first,
					},
				};
			}),
			{
				path: `${user}/tracking/tv_${d.tmdbId}`,
				kind: WriteKind.MERGE,
				data: {
					...(d.skipTracking ? {} : pointer),
					lastEpisode: { season: d.seasonNumber, episode: Math.max(...d.episodes.map((e: Data) => e.episodeNumber)) },
					historyAt: now, historyUpdatedAt: serverTimestamp(), updatedAt: serverTimestamp(),
					minutesWatched: increment(minutes), plays: increment(d.episodes.length),
				},
			},
			{ path: user, kind: WriteKind.MERGE, data: { stats: { episodesWatched: increment(d.episodes.length), totalMinutes: increment(minutes) } } },
		]);
		return { markedCount: d.episodes.length };
	},
	[CloudFunction.SEARCH_TITLES]: (d) => {
		if (d.warmup) return {};
		const words = String(d.query ?? "").trim().toLowerCase();
		const ids = catalogIds().filter((id) => d.scope !== MediaType.TV && d.scope !== MediaType.MOVIE ? true : id.startsWith(d.scope));
		const found = ids.filter((id) => String(catalogShow(id)?.title).toLowerCase().includes(words));
		// Something for every search, except one made to find nothing
		const pool = words.includes("zzz") ? [] : found.length ? found : ids;
		const all = Array.from({ length: SEARCH_COPIES }, (_, n) => pool.map((id) => listRow(id, n))).flat();
		const batch = d.batch ?? 1;
		return {
			results: all.slice((batch - 1) * SEARCH_BATCH, batch * SEARCH_BATCH),
			batch,
			totalBatches: Math.ceil(all.length / SEARCH_BATCH),
			totalResults: all.length,
		};
	},
	[CloudFunction.TITLE_EXTRAS]: (d) => {
		const show = titleOf(d);
		return {
			cast: show.cast ?? [], castTotal: show.castTotal ?? show.cast?.length ?? 0, localRelease: show.releaseDate ?? null,
			directors: show.directors ?? [], writers: show.writers ?? [], studios: show.studioLogos ?? [],
			providers: show.watchProviders?.[d.region] ?? { providers: [], link: null, updatedAt: Date.now() },
			trailers: show.trailers ?? [{ key: "Wb8Tq_HD4E8", name: "Final Trailer" }], trailersCheckedAt: Date.now(),
		};
	},
	[CloudFunction.TITLE_CAST_PAGE]: (d) => {
		const cast: Data[] = titleOf(d).cast ?? [];
		const long = Array.from({ length: cast.length ? 120 : 0 }, (_, i) => ({ ...cast[i % cast.length], id: cast[i % cast.length].id + i * 1e7 }));
		const q = String(d.query ?? "").toLowerCase();
		const found = long.filter((m: Data) => `${m.name} ${m.character}`.toLowerCase().includes(q));
		return { members: found.slice((d.page - 1) * 30, d.page * 30), total: found.length, hasMore: found.length > d.page * 30 };
	},
	[CloudFunction.SUBJECT_LINK]: () => ({ imdbId: null, homepage: null }),
};

export const getFunctions = () => ({});
export const connectFunctionsEmulator = () => undefined;
export const httpsCallable = (_functions: unknown, name: string) => async (data: unknown) => {
	const hanging = isHanging();
	const refused = name === CloudFunction.MARK_SEASON_WATCHED && refuses();
	await traced(`call ${name}`, () => sleep(latency()));
	const run = handlers[name as CloudFunction];
	if (hanging || refused || !run) throw unavailable();
	return { data: await run(data) };
};
