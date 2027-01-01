/** The made-up account and catalog (fixture.js, from make-fixture.mjs), read piece by piece as the app asks */
import { ownWork } from "./ownWork";
import { type Data, type Seed, Timestamp, revive } from "./store";

interface Fixture {
	shows: Record<string, string>;
	ids: string[];
	copy: number;
	userId: string;
	account: Record<"user" | "collections" | "odd" | "watched" | "seasons", string>;
}
const fixture: Fixture = require("./fixture.js");

export const USER_ID = fixture.userId;
const USER = `users/${USER_ID}`;
const parse = <T>(text: string): T => ownWork(() => JSON.parse(text, revive));

let accountCache: Record<string, Record<string, Data>> | null = null;
const account = () => (accountCache ??= parse<Record<string, Record<string, Data>>>(fixture.account.collections));
let oddCache: Record<string, Data> | null = null;
const odd = () => (oddCache ??= parse<Record<string, Data>>(fixture.account.odd));

const shows = new Map<string, Data | undefined>();
/** A catalog document; a copy's is its original's under its own id and name */
function show(docId: string): Data | undefined {
	if (shows.has(docId)) return shows.get(docId);
	const [type, id] = docId.split("_");
	const baseId = `${type}_${Number(id) % fixture.copy}`;
	const text = fixture.shows[baseId];
	let data = text ? parse<Data>(text) : undefined;
	if (data && baseId !== docId) data = { ...data, ...odd()[docId], tmdbId: Number(id) };
	if (data) data.trackedBy = [USER_ID];
	shows.set(docId, data);
	return data;
}

export const catalogIds = (): string[] => fixture.ids;
export const catalogShow = show;

type Seasons = [season: number, episodes: number[], runtime: number][];
interface Watched {
	byShow: Map<number, [count: number, at: number]>;
	seasons: Record<string, Seasons>;
	own: Map<number, [string, Data][]>;
}
let watchedCache: Watched | null = null;
function watched(): Watched {
	if (watchedCache) return watchedCache;
	const own = new Map<number, [string, Data][]>();
	for (const row of Object.entries(account().watchedEpisodes)) {
		const id = row[1].tmdbShowId;
		own.set(id, [...(own.get(id) ?? []), row]);
	}
	const rows = parse<[number, number, number][]>(fixture.account.watched);
	watchedCache = {
		byShow: new Map(rows.map(([id, count, at]) => [id, [count, at]])),
		seasons: parse(fixture.account.seasons),
		own,
	};
	return watchedCache;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The first `count` episodes of a made-up title, watched one after the other up to `at` */
function* episodesOf(tmdbShowId: number): Generator<[string, Data]> {
	const { byShow, seasons, own } = watched();
	yield* own.get(tmdbShowId) ?? [];
	const entry = byShow.get(tmdbShowId);
	if (!entry) return;
	const [count, at] = entry;
	let n = 0;
	for (const [season, episodes, runtime] of seasons[tmdbShowId % fixture.copy] ?? []) {
		for (const episode of episodes) {
			if (n++ >= count) return;
			const time = Timestamp.fromMillis(at - (count - n) * 50 * 60_000);
			yield [
				`${tmdbShowId}_S${pad(season)}E${pad(episode)}`,
				{ tmdbShowId, season, episode, episodeTitle: `Episode ${episode}`, watchedAt: time, lastWatchedAt: time, runtime, watchCount: 1 },
			];
		}
	}
}

export const seed: Seed = {
	doc(path) {
		if (path.startsWith("shows/")) return show(path.slice(6));
		if (path === USER) return parse<Data>(fixture.account.user);
		if (path === "config/app") return { tmdbApiKey: "fake-key", lastCatalogSync: Timestamp.fromMillis(Date.now() - 86_400_000) };
		const [users, uid, name, id] = path.split("/");
		if (users !== "users" || uid !== USER_ID || !id) return undefined;
		const own = account()[name]?.[id];
		if (own || name !== "watchedEpisodes") return own;
		for (const [docId, data] of episodesOf(Number(id.split("_")[0]))) if (docId === id) return data;
		return undefined;
	},
	*all(collection) {
		if (collection === "shows") {
			for (const id of fixture.ids) yield [id, show(id)!];
			return;
		}
		if (!collection.startsWith(`${USER}/`)) return;
		const name = collection.slice(USER.length + 1);
		if (name !== "watchedEpisodes") {
			yield* Object.entries(account()[name] ?? {});
			return;
		}
		const { byShow, own } = watched();
		for (const id of new Set([...own.keys(), ...byShow.keys()])) yield* episodesOf(id);
	},
	where(collection, field, value) {
		return collection === `${USER}/watchedEpisodes` && field === "tmdbShowId" ? episodesOf(Number(value)) : undefined;
	},
};
