// @vitest-environment jsdom
/**
 * "Mark watched" on an alert, against the Firebase emulators with the real firestore.rules: the app's own
 * service code, made-up accounts and shows. Skipped unless the emulators run:
 *   npm run test:alert-mark   (repo root)
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { connectFirestoreEmulator, disableNetwork, enableNetwork, getFirestore } from "firebase/firestore";
import "../../src/firebase";
import AsyncStorage from "../../src/platform/asyncStorage";
import { AlertAction, AlertMarkResult, CacheKey, MediaType } from "@app/enums";
import { parseAlertMark, type AlertMarkTarget } from "@app/utils/alertMark";

const FS = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PROJECT = "test-project";
const SHOW = 900001;
const FILM = 900002;

// ---- admin access to the emulator (its "owner" token skips the rules) --------------------------------------
const base = `http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
type Json = null | string | number | boolean | Json[] | { [k: string]: Json };
const enc = (v: Json): object =>
	v === null
		? { nullValue: null }
		: typeof v === "string"
			? { stringValue: v }
			: typeof v === "boolean"
				? { booleanValue: v }
				: typeof v === "number"
					? { integerValue: String(v) }
					: Array.isArray(v)
						? { arrayValue: { values: v.map(enc) } }
						: { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = (v: any): any =>
	"mapValue" in v
		? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)]))
		: "integerValue" in v
			? Number(v.integerValue)
			: "nullValue" in v
				? null
				: "arrayValue" in v
					? (v.arrayValue.values ?? []).map(dec)
					: Object.values(v)[0];
const put = async (path: string, data: { [k: string]: Json }) => {
	const r = await fetch(`${base}/${path}`, { method: "PATCH", headers: owner, body: JSON.stringify({ fields: (enc(data) as any).mapValue.fields }) });
	if (!r.ok) throw new Error(await r.text());
};
const read = async (path: string) => {
	const r = await fetch(`${base}/${path}`, { headers: owner });
	return r.status === 404 ? null : dec({ mapValue: { fields: (await r.json()).fields } });
};
const wipe = () => fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });

const episodes = (n: number) =>
	Array.from({ length: n }, (_, i) => ({ episodeNumber: i + 1, title: `Chapter ${i + 1}`, airDate: "2026-12-01", runtime: 40 + i }));
const CATALOG = { title: "Paper Lanterns", seasons: [{ seasonNumber: 1, episodes: episodes(8) }, { seasonNumber: 2, episodes: episodes(3) }] };

describe.skipIf(!FS || !AUTH)("Mark watched from an alert (Firebase emulators)", () => {
	let uid = "";
	let other = "";
	let mark: typeof import("@app/services/alertActions");

	const seedShow = (tracking: { [k: string]: Json } = {}) =>
		put(`users/${uid}/tracking/tv_${SHOW}`, {
			tmdbId: SHOW, mediaType: "tv", status: "watching", nextEpisode: { season: 1, episode: 4 }, nextEpisodeName: "Chapter 4", ...tracking,
		});
	const target = (season: number | null, episode: number | null, over: Partial<AlertMarkTarget> = {}): AlertMarkTarget => ({
		uid, tmdbId: season === null ? FILM : SHOW, mediaType: season === null ? MediaType.MOVIE : MediaType.TV, title: "Paper Lanterns", season, episode, ...over,
	});
	const tracking = () => read(`users/${uid}/tracking/tv_${SHOW}`);
	const watched = (code: string) => read(`users/${uid}/watchedEpisodes/${SHOW}_${code}`);
	const stats = async () => (await read(`users/${uid}`))?.stats ?? {};

	beforeAll(async () => {
		const auth = getAuth();
		connectAuthEmulator(auth, `http://${AUTH}`, { disableWarnings: true });
		const [host, port] = FS!.split(":");
		connectFirestoreEmulator(getFirestore(), host, Number(port));
		const stamp = Date.now();
		other = (await createUserWithEmailAndPassword(auth, `b${stamp}@example.com`, "emulator-only")).user.uid;
		uid = (await createUserWithEmailAndPassword(auth, `a${stamp}@example.com`, "emulator-only")).user.uid;
		(globalThis as any).__mail = `a${stamp}@example.com`;
		mark = await import("@app/services/alertActions");
	});
	beforeEach(async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		await wipe();
		window.localStorage.clear();
		await put(`shows/tv_${SHOW}`, CATALOG);
		await put(`shows/movie_${FILM}`, { title: "The Quiet Orbit", runtime: 118 });
		await put(`users/${uid}`, { stats: { episodesWatched: 3, moviesWatched: 0, totalMinutes: 120 } });
	});
	afterAll(() => signOut(getAuth()));

	it("marks the episode: watch, stats, history and the pointer all move once", async () => {
		await seedShow();
		// Exactly what the notification carries
		const t = parseAlertMark(AlertAction.MARK_WATCHED, { title: "Paper Lanterns", data: { uid, tmdbId: SHOW, mediaType: "tv", markSeason: 1, markEpisode: 4 } });
		expect(await mark.markFromAlert(t!)).toBe(AlertMarkResult.MARKED);
		expect(await watched("S01E04")).toMatchObject({ watchCount: 1, season: 1, episode: 4, runtime: 43, episodeTitle: "Chapter 4" });
		expect(await tracking()).toMatchObject({ status: "watching", nextEpisode: { season: 1, episode: 5 }, nextEpisodeName: "Chapter 5", plays: 1, minutesWatched: 43 });
		expect((await tracking()).updatedAt).toBeTruthy();
		expect(await stats()).toEqual({ episodesWatched: 4, moviesWatched: 0, totalMinutes: 163 });
	});

	it("runs under the real rules: a field they don't know is refused", async () => {
		await seedShow();
		const { doc, updateDoc } = await import("firebase/firestore");
		await expect(updateDoc(doc(getFirestore(), "users", uid, "tracking", `tv_${SHOW}`), { hacked: 1 })).rejects.toThrow(/PERMISSION_DENIED|permission/i);
		await expect(updateDoc(doc(getFirestore(), "users", other), { stats: {} })).rejects.toThrow();
	});

	it("ten taps at once and one an hour later count once", async () => {
		await seedShow();
		const all = await Promise.all(Array.from({ length: 10 }, () => mark.markFromAlert(target(1, 4))));
		expect(all.every((r) => r === AlertMarkResult.MARKED)).toBe(true); // they share one write
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.ALREADY);
		expect((await watched("S01E04")).watchCount).toBe(1);
		expect((await stats()).episodesWatched).toBe(4);
		expect((await tracking()).nextEpisode).toEqual({ season: 1, episode: 5 });
	});

	it("two devices racing on the same episode count once", async () => {
		await seedShow();
		const { markEpisodeWatched } = await import("@app/services/firestore");
		const go = () => markEpisodeWatched(uid, SHOW, 1, 4, "Chapter 4", 43, { season: 1, episode: 5 }, false, false, null, null, { firstWatchOnly: true, onlyIfNext: { season: 1, episode: 4 } });
		const res = await Promise.all([go(), go(), go()]);
		expect(res.filter(Boolean)).toHaveLength(1);
		expect((await watched("S01E04")).watchCount).toBe(1);
		expect((await stats()).episodesWatched).toBe(4);
	});

	it("an old alert never moves the pointer back", async () => {
		await seedShow({ nextEpisode: { season: 2, episode: 1 } });
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.ALREADY);
		expect((await tracking()).nextEpisode).toEqual({ season: 2, episode: 1 });
		expect(await watched("S01E04")).toBeNull();
		expect((await stats()).episodesWatched).toBe(3);
	});

	it("further back in the show: the watch counts, the pointer stays", async () => {
		await seedShow({ nextEpisode: { season: 1, episode: 2 } });
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.MARKED);
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.ALREADY);
		expect((await tracking()).nextEpisode).toEqual({ season: 1, episode: 2 });
		expect((await watched("S01E04")).watchCount).toBe(1);
	});

	it("season end goes to the next season, the last episode completes the show", async () => {
		await seedShow({ nextEpisode: { season: 1, episode: 8 } });
		await mark.markFromAlert(target(1, 8));
		expect(await tracking()).toMatchObject({ status: "watching", nextEpisode: { season: 2, episode: 1 } });
		await seedShow({ nextEpisode: { season: 2, episode: 3 } });
		expect(await mark.markFromAlert(target(2, 3))).toBe(AlertMarkResult.MARKED);
		expect(await tracking()).toMatchObject({ status: "completed", nextEpisode: null });
	});

	it("a rewatch counts the second watch, once", async () => {
		await seedShow({ status: "rewatching", rewatchCount: 1 });
		await put(`users/${uid}/watchedEpisodes/${SHOW}_S01E04`, { tmdbShowId: SHOW, season: 1, episode: 4, episodeTitle: "Chapter 4", runtime: 43, watchCount: 1 });
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.MARKED);
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.ALREADY);
		expect((await watched("S01E04")).watchCount).toBe(2);
		expect(await tracking()).toMatchObject({ status: "rewatching", rewatchCount: 1, nextEpisode: { season: 1, episode: 5 } });
	});

	it("untracked meanwhile: nothing is written, the show doesn't come back", async () => {
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.NOT_TRACKED);
		expect(await tracking()).toBeNull();
		expect(await watched("S01E04")).toBeNull();
	});

	it("no episode list anywhere: fails without touching the pointer", async () => {
		await put(`shows/tv_${SHOW}`, { title: "Paper Lanterns" });
		await seedShow();
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.FAILED);
		expect((await tracking()).nextEpisode).toEqual({ season: 1, episode: 4 });
		expect(await watched("S01E04")).toBeNull();
	});

	it("a broken catalog cache on the phone falls back to the server's", async () => {
		await seedShow();
		await AsyncStorage.setItem(`${CacheKey.CATALOG_SHOW}tv_${SHOW}`, '{"title":"Paper Lan');
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.MARKED);
	});

	it("movie: watched once, however often it's tapped", async () => {
		await put(`users/${uid}/tracking/movie_${FILM}`, { tmdbId: FILM, mediaType: "movie", status: "plan_to_watch" });
		expect(await Promise.all([1, 2, 3].map(() => mark.markFromAlert(target(null, null))))).toEqual(Array(3).fill(AlertMarkResult.MARKED));
		expect(await mark.markFromAlert(target(null, null))).toBe(AlertMarkResult.ALREADY);
		expect(await read(`users/${uid}/watchedMovies/${FILM}`)).toMatchObject({ watchCount: 1, runtime: 118 });
		expect(await read(`users/${uid}/tracking/movie_${FILM}`)).toMatchObject({ status: "completed" });
		expect(await stats()).toEqual({ episodesWatched: 3, moviesWatched: 1, totalMinutes: 238 });
	});

	it("offline: fails, then a retry online counts once", async () => {
		await seedShow();
		await disableNetwork(getFirestore());
		try {
			expect(await mark.markFromAlert(target(1, 4), 1500)).toBe(AlertMarkResult.FAILED);
		} finally {
			await enableNetwork(getFirestore());
		}
		await new Promise((r) => setTimeout(r, 1500));
		const again = await mark.markFromAlert(target(1, 4));
		expect([AlertMarkResult.MARKED, AlertMarkResult.ALREADY]).toContain(again);
		expect((await watched("S01E04")).watchCount).toBe(1);
		expect((await stats()).episodesWatched).toBe(4);
	});

	it("app closed: the saved watchlist page moves on, so the next alerts stay planned", async () => {
		const { readSavedTracking } = await import("@app/hooks/trackingStore");
		await seedShow();
		await AsyncStorage.setItem(`${CacheKey.TRACKING_SYNC}${uid}`, JSON.stringify({ userId: uid, lastSync: { seconds: 5, nanoseconds: 0 }, pageCount: 1, hasMore: false, fullSyncDay: "2026-12-24" }));
		await AsyncStorage.setItem(`${CacheKey.TRACKING_PAGE}${uid}_0`, JSON.stringify([{ id: "tv_1", tmdbId: 1 }, { id: `tv_${SHOW}`, tmdbId: SHOW, status: "watching", nextEpisode: { season: 1, episode: 4 } }]));
		await AsyncStorage.setItem(`${CacheKey.WATCHED_EPISODES_HISTORY}${uid}`, "{}");
		await mark.markFromAlert(target(1, 4));
		const docs = await readSavedTracking(uid);
		expect(docs[0]).toEqual({ id: "tv_1", tmdbId: 1 });
		expect(docs[1]).toMatchObject({ id: `tv_${SHOW}`, nextEpisode: { season: 1, episode: 5 }, status: "watching" });
		expect(await AsyncStorage.getItem(`${CacheKey.WATCHED_EPISODES_HISTORY}${uid}`)).toBeNull();
		expect(JSON.parse((await AsyncStorage.getItem(`${CacheKey.TRACKING_SYNC}${uid}`))!).lastSync).toEqual({ seconds: 5, nanoseconds: 0 });
	});

	it("chaos: 150 random taps never count twice or move the pointer back", async () => {
		await seedShow({ nextEpisode: { season: 1, episode: 1 } });
		await put(`users/${uid}`, { stats: { episodesWatched: 0, moviesWatched: 0, totalMinutes: 0 } });
		let seed = 42;
		const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
		const rank = (p: { season: number; episode: number } | null) => (p ? p.season * 100 + p.episode : 1e9);
		let last = 101;
		for (let i = 0; i < 30; i++) {
			const res = await Promise.all(Array.from({ length: 5 }, () => mark.markFromAlert(rnd(5) ? target(1 + rnd(2), 1 + rnd(9)) : target(1 + rnd(4), rnd(40)))));
			expect(res).not.toContain(AlertMarkResult.SIGNED_OUT);
			const now = rank((await tracking()).nextEpisode);
			expect(now).toBeGreaterThanOrEqual(last);
			last = now;
		}
		const list = await fetch(`${base}/users/${uid}/watchedEpisodes?pageSize=300`, { headers: owner }).then((r) => r.json());
		const docs = (list.documents ?? []).map((d: any) => dec({ mapValue: { fields: d.fields } }));
		expect(docs.length).toBeGreaterThan(0);
		expect(docs.every((d: any) => d.watchCount === 1)).toBe(true);
		expect((await stats()).episodesWatched).toBe(docs.length);
		expect((await stats()).totalMinutes).toBe(docs.reduce((n: number, d: any) => n + d.runtime, 0));
	}, 60_000);

	it("another account's alert, or signed out: nothing is written", async () => {
		await seedShow();
		expect(await mark.markFromAlert(target(1, 4, { uid: other }))).toBe(AlertMarkResult.SIGNED_OUT);
		await signOut(getAuth());
		expect(await mark.currentUid(50)).toBeNull();
		expect(await read(`users/${other}/watchedEpisodes/${SHOW}_S01E04`)).toBeNull();
		expect(await watched("S01E04")).toBeNull();
		await signInWithEmailAndPassword(getAuth(), (globalThis as any).__mail, "emulator-only");
		expect(await mark.markFromAlert(target(1, 4))).toBe(AlertMarkResult.MARKED);
	}, 20_000);
});
