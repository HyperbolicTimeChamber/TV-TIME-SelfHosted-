/**
 * Turns a dump of the local emulators into testlab/fake/fixture.js (gitignored): the fake-data build's titles, and a
 * big made-up account built from them. Only the fields named here are kept: no account ids, tokens or emails.
 *
 *   node testlab/make-fixture.mjs <dump.json>   ({ "shows/tv_1": {...}, "users/<id>/tracking/tv_1": {...} })
 */
import fs from "node:fs";
import path from "node:path";

const WATCH_LIST = 400;
const HISTORY = 1500;
const EPISODES = 26_000;
/** A copy's id = its original's + n × this */
const COPY = 10_000_000;
const MAX_EPISODES = 1300;
const HOUR = 3_600_000;
const USER = "fake-user";

const dump = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const SHOW_FIELDS = [
	"tmdbId", "mediaType", "title", "posterPath", "backdropPath", "logoPath", "overview", "status", "totalSeasons",
	"totalEpisodes", "runtime", "voteAverage", "firstAirDate", "releaseDate", "genres", "keywords", "countries", "studios",
	"studioLogos", "credits", "cast", "castTotal", "directors", "writers", "creditsUpdatedAt", "trailers",
	"trailersCheckedAt", "watchProviders", "lastSyncedAt", "lastTmdbCheckAt", "tvmazeId", "airDates14", "seasons",
];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

const shows = {};
const meta = {};
for (const [p, raw] of Object.entries(dump)) {
	if (!p.startsWith("shows/")) continue;
	const show = pick(raw, SHOW_FIELDS);
	let seasons = show.seasons ?? [];
	const count = () => seasons.reduce((n, s) => n + s.episodes.length, 0);
	while (count() > MAX_EPISODES && seasons.length > 1) seasons = seasons.slice(1);
	const long = count() > 300;
	show.seasons = seasons.map((s) => ({
		...s,
		episodes: s.episodes.map((e) => (long ? { ...e, overview: (e.overview ?? "").slice(0, 90) } : e)),
	}));
	shows[p.slice(6)] = JSON.stringify(show);
	meta[p.slice(6)] = show;
}

const dumpUser = Object.keys(dump).find((p) => /^users\/[^/]+$/.test(p));
const own = (name) =>
	Object.entries(dump)
		.filter(([p]) => p.startsWith(`${dumpUser}/${name}/`))
		.map(([p, d]) => [p.split("/").pop(), d]);

const now = Math.max(...own("tracking").map(([, d]) => d.updatedAt.__ts));
const ts = (ms) => ({ __ts: ms });
const tracking = Object.fromEntries(own("tracking"));
/** Watched episodes of the made-up titles: [title id, episodes watched, when the last one was] */
const watched = [];
/** Titles shown as text (no logo), to try what text can do to a card */
const ODD_TITLES = [
	"The Extraordinarily Long and Unnecessarily Detailed Chronicle of a Show Nobody Could Ever Fit on One Single Line",
	"مسلسل طويل جدا عن العائلة والأصدقاء",
	"🧟‍♀️🔥 Zombies & Co. 👨‍👩‍👧‍👦",
	"Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz",
	"進撃の巨人 The Final Season 完結編",
	"X",
];
const odd = {};

const isActive = (d) => d.status === "watching" || d.status === "rewatching";
const originals = Object.entries(meta).filter(([id, s]) => tracking[id] && (s.mediaType === "movie" || s.seasons.length));
const tv = originals.filter(([, s]) => s.mediaType === "tv");
const movies = originals.filter(([, s]) => s.mediaType === "movie");
let active = Object.values(tracking).filter(isActive).length;
let history = Object.values(tracking).filter((d) => d.historyAt).length;
let episodes = own("watchedEpisodes").length;
const copies = {};
for (let n = 0; active < WATCH_LIST || history < HISTORY; n++) {
	const movie = n % 4 === 3;
	const pool = movie ? movies : tv;
	const k = Math.floor(n / 4) * (movie ? 1 : 3) + (movie ? 0 : n % 4);
	const [baseId, show] = pool[k % pool.length];
	copies[baseId] = (copies[baseId] ?? 0) + 1;
	const tmdbId = show.tmdbId + copies[baseId] * COPY;
	const id = `${show.mediaType}_${tmdbId}`;
	const wantActive = active < WATCH_LIST && (movie ? n % 8 === 3 : true);
	const at = now - (n + 1) * 5 * HOUR;
	const title = n % 23 === 7 ? ODD_TITLES[Math.floor(n / 23) % ODD_TITLES.length] : `${show.title} ${copies[baseId] + 1}`;
	odd[id] = n % 23 === 7 ? { title, logoPath: null } : { title };
	const doc = {
		tmdbId, mediaType: show.mediaType, rewatchCount: 0, title, posterPath: show.posterPath,
		genres: show.genres ?? [], keywords: (show.keywords ?? []).slice(0, 6), countries: show.countries ?? [],
		studios: (show.studios ?? []).slice(0, 3), addedAt: ts(at - 900 * HOUR), lastWatchedAt: ts(at), priorityDate: ts(at),
		updatedAt: ts(at), nextEpisode: null, nextEpisodeName: null, nextEpisodeAirDate: null,
	};
	if (movie) {
		doc.releaseDate = show.releaseDate && show.releaseDate < "2026-12-01" ? show.releaseDate : "2024-05-01";
		if (wantActive) doc.status = "watching";
		else Object.assign(doc, { status: "completed", historyAt: ts(at), historyUpdatedAt: ts(at), plays: 1, minutesWatched: show.runtime || 110 });
	} else {
		const all = show.seasons.filter((s) => s.seasonNumber > 0).flatMap((s) => s.episodes.map((e) => ({ s: s.seasonNumber, e })));
		const aired = all.filter(({ e }) => e.airDate && e.airDate < "2026-12-30");
		// What's left to reach EPISODES, spread over the titles still to come
		const left = Math.max(1, Math.round(((HISTORY - history) * 3) / 4));
		const fair = Math.max(1, Math.round((EPISODES - episodes) / left));
		const count = Math.min(wantActive ? aired.length - 1 : aired.length, Math.max(1, Math.round(fair * (0.4 + ((n * 7) % 13) / 10))));
		if (count < 1) continue;
		const last = aired[count - 1];
		const next = aired[count];
		doc.status = wantActive ? "watching" : next ? "paused" : "completed";
		if (next) Object.assign(doc, { nextEpisode: { season: next.s, episode: next.e.episodeNumber }, nextEpisodeName: next.e.title, nextEpisodeAirDate: next.e.airDate });
		const minutes = aired.slice(0, count).reduce((m, { e }) => m + (e.runtime || 0), 0);
		Object.assign(doc, { lastEpisode: { season: last.s, episode: last.e.episodeNumber }, historyAt: ts(at), historyUpdatedAt: ts(at), plays: count, minutesWatched: minutes });
		watched.push([tmdbId, count, at]);
		episodes += count;
	}
	tracking[id] = doc;
	if (isActive(doc)) active++;
	if (doc.historyAt) history++;
}

const sum = (type) => Object.values(tracking).filter((d) => d.mediaType === type).reduce((n, d) => n + (d.minutesWatched ?? 0), 0);
const user = { hasCompletedImport: true, customListsSeeded: true, stats: { totalMinutes: sum("tv") + sum("movie"), moviesWatched: Object.values(tracking).filter((d) => d.mediaType === "movie" && d.historyAt).length, showsTracking: Object.keys(tracking).length, episodesWatched: episodes } };
const list = (name, size, from) => ({
	name, order: 0, createdAt: now, updatedAt: now,
	items: Object.values(tracking).slice(from, from + size).map((d) => ({ tmdbId: d.tmdbId, mediaType: d.mediaType, title: d.title, posterPath: d.posterPath, addedAt: now })),
});
const collections = {
	tracking,
	watchedEpisodes: Object.fromEntries(own("watchedEpisodes")),
	watchedMovies: {
		...Object.fromEntries(own("watchedMovies")),
		...Object.fromEntries(Object.values(tracking).filter((d) => d.mediaType === "movie" && d.status === "completed" && d.tmdbId > COPY).map((d) => [d.tmdbId, { tmdbId: d.tmdbId, runtime: d.minutesWatched, lastWatchedAt: d.lastWatchedAt, watchCount: 1 }])),
	},
	upcoming: Object.fromEntries(own("upcoming")),
	facets: Object.fromEntries(own("facets")),
	customLists: { ...Object.fromEntries(own("customLists")), long: list("A list with a very long name that goes on and on", 300, 60), short: list("Short", 3, 5) },
	trackingDeletions: {},
};
/** Aired episodes per season of the originals, to make up the watched ones without opening the catalog */
const seasons = Object.fromEntries(tv.map(([, s]) => [s.tmdbId, s.seasons.filter((x) => x.seasonNumber > 0).map((x) => [x.seasonNumber, x.episodes.filter((e) => e.airDate && e.airDate < "2026-12-30").map((e) => e.episodeNumber), x.episodes[0]?.runtime || 45])]));

const out = { user, collections, odd, watched, seasons };
const js = `module.exports = ${JSON.stringify({ shows, ids: Object.keys(shows), copy: COPY, userId: USER, account: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, JSON.stringify(v)])) })};\n`;
const ids = Object.keys(dump).flatMap((p) => dump[p].trackedBy ?? []);
if (ids.some((id) => js.includes(id)) || /APA91b|@[a-z0-9-]+\.(com|net)|AIza/i.test(js)) throw new Error("An account id, token, email or key got into the fixture");
fs.writeFileSync(path.join(import.meta.dirname, "fake/fixture.js"), js);
console.log(`${(js.length / 1e6).toFixed(1)} MB: ${active} on the watch list, ${history} in the history, ${episodes} episodes, ${Object.keys(tracking).length} titles`);
