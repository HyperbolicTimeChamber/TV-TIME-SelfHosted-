import { useEffect, useState, useCallback, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	getFirestore,
	collection,
	doc,
	query,
	where,
	getDocs,
	Timestamp,
} from "@react-native-firebase/firestore";
import { CacheKey } from "../types";
import { tallyOwnedBy, tallyWeek } from "../utils/weeklyTally";
import { useAuthStore } from "../stores";

export interface DayActivity {
	episodes: number;
	movies: number;
}

export type WeeklyData = Record<string, DayActivity>;

/**
 * The tally, plus enough to tell whether anything was watched that this device didn't do.
 * Each local mark moves the account's lifetime count by one, so `syncedTotal` plus the ops
 * since should still bracket it. Anything outside came from somewhere else — another device,
 * an import, a cloud function — and only that is worth a query.
 */
interface WeeklyCache {
	/** CACHE_VERSION it was written under; older tallies are thrown away and rebuilt */
	version?: number;
	/** Account the tally belongs to — another sign-in's days are thrown away and rebuilt */
	userId?: string;
	days: WeeklyData;
	/** users/{uid}.stats episodes + movies at the last reconcile */
	syncedTotal?: number;
	/** Local marks / unmarks since then */
	incOps?: number;
	decOps?: number;
	/** Backstop, in case the bracket ever misses something */
	seededOn?: string;
}

/**
 * Bumped when the tally's rules change, so days counted under the old rules don't linger
 * (mergeDays keeps whichever count is higher). v4: no daily cap; bulk marks are staggered
 * when they're written instead.
 */
const CACHE_VERSION = 4;

const dayKey = (d: Date) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function todayStr() {
	return dayKey(new Date());
}

function getLast7Days(): string[] {
	const days: string[] = [];
	const now = new Date();
	for (let i = 6; i >= 0; i--) {
		const d = new Date(now);
		d.setDate(d.getDate() - i);
		days.push(dayKey(d));
	}
	return days;
}

function pruneToWeek(data: WeeklyData): WeeklyData {
	const validDays = new Set(getLast7Days());
	const pruned: WeeklyData = {};
	for (const day of validDays) {
		if (data[day]) pruned[day] = data[day];
	}
	return pruned;
}

/** Server counts win, except where the local tally is ahead — a mark made moments ago may not
 *  be in the query's results yet */
function mergeDays(seeded: WeeklyData, local: WeeklyData): WeeklyData {
	const merged: WeeklyData = { ...seeded };
	for (const [day, counts] of Object.entries(local)) {
		const from = merged[day] ?? { episodes: 0, movies: 0 };
		merged[day] = {
			episodes: Math.max(from.episodes, counts.episodes),
			movies: Math.max(from.movies, counts.movies),
		};
	}
	return merged;
}

/** Signed-in account the tally is read / written for (mark / unmark callers don't pass it) */
const currentUid = () => useAuthStore.getState().user?.uid;

async function loadCache(uid: string | undefined): Promise<WeeklyCache> {
	const raw = await AsyncStorage.getItem(CacheKey.WEEKLY_ACTIVITY);
	if (!raw) return { days: {} };
	try {
		const parsed = JSON.parse(raw);
		// Counted under older rules (or the old top-level day map), or by another account: start
		// over. No syncedTotal either, so the next load rebuilds the week from the watched collections
		const owned = tallyOwnedBy<WeeklyCache>(parsed, uid);
		if (!owned || owned.version !== CACHE_VERSION) return { days: {} };
		return { ...owned, days: pruneToWeek(owned.days ?? {}) };
	} catch {
		return { days: {} };
	}
}

/** Saved under the account it was counted for — passed in, not read at save time: with no
 *  signed-in user yet (auth hydrating) the tally was saved owner-less and then discarded on every
 *  load, forcing a rebuild from the watched collections. No owner → not saved */
async function saveCache(cache: WeeklyCache, uid: string | undefined): Promise<void> {
	if (!uid) return;
	await AsyncStorage.setItem(
		CacheKey.WEEKLY_ACTIVITY,
		JSON.stringify({ ...cache, version: CACHE_VERSION, userId: uid }),
	).catch(() => {});
}

async function loadWeeklyData(uid: string | undefined): Promise<WeeklyData> {
	return (await loadCache(uid)).days;
}

/** Each change is a read, then a write: run one at a time, or marks made together (a count sheet's
 *  +3, two quick taps) all read the same tally and only one of them is counted */
let changes: Promise<unknown> = Promise.resolve();
function inTurn(change: () => Promise<void>): Promise<void> {
	const run = changes.then(change);
	changes = run.catch(() => {});
	return run;
}

/** Call after successful mark watched to bump today's count — or the day of `atMs`, for a
 *  bulk mark's staggered episodes (see utils/stagger) */
export async function incrementDailyWatch(type: "episode" | "movie", atMs?: number): Promise<void> {
	const uid = currentUid();
	if (!uid) return;
	await inTurn(async () => {
		const cache = await loadCache(uid);
		const key = atMs === undefined ? todayStr() : dayKey(new Date(atMs));
		const day = cache.days[key] ?? { episodes: 0, movies: 0 };
		if (type === "episode") day.episodes++;
		else day.movies++;
		cache.days[key] = day;
		cache.incOps = (cache.incOps ?? 0) + 1;
		await saveCache(cache, uid);
	});
}

/** Call after unwatch to reduce today's count. */
export async function decrementDailyWatch(type: "episode" | "movie"): Promise<void> {
	const uid = currentUid();
	if (!uid) return;
	await inTurn(async () => {
		const cache = await loadCache(uid);
		const today = todayStr();
		const day = cache.days[today];
		if (!day) return;
		if (type === "episode") day.episodes = Math.max(0, day.episodes - 1);
		else day.movies = Math.max(0, day.movies - 1);
		cache.days[today] = day;
		cache.decOps = (cache.decOps ?? 0) + 1;
		await saveCache(cache, uid);
	});
}

/** Firestore Timestamp (or a restored plain object) → local day key */
function dayOf(stamp: any): string | null {
	const date =
		typeof stamp?.toDate === "function"
			? stamp.toDate()
			: typeof stamp?.seconds === "number"
				? new Date(stamp.seconds * 1000)
				: null;
	return date ? dayKey(date) : null;
}

/**
 * Rebuild the week from the watched collections. The tally is otherwise only ever written by
 * `incrementDailyWatch` on this device, so a fresh install, a new device or a cleared cache
 * showed an empty chart however much had been watched.
 */
async function seedFromWatched(userId: string): Promise<WeeklyData> {
	const start = new Date();
	start.setDate(start.getDate() - 6);
	start.setHours(0, 0, 0, 0);
	const since = Timestamp.fromDate(start);
	const userRef = doc(getFirestore(), "users", userId);

	const read = async (name: string) => {
		const snap = await getDocs(
			query(collection(userRef, name), where("lastWatchedAt", ">=", since)),
		);
		return snap.docs.map((d) => d.data() as { lastWatchedAt?: unknown });
	};
	const [episodes, movies] = await Promise.all([read("watchedEpisodes"), read("watchedMovies")]);

	return pruneToWeek(tallyWeek(episodes, movies, dayOf));
}

/** Days after which the week is rebuilt regardless */
const MAX_STALE_DAYS = 7;

const daysBetween = (from: string, to: string) =>
	Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * @param userId        owner of the tally
 * @param watchedTotal  `stats.episodesWatched + stats.moviesWatched`, or null while they load.
 *                      Already on a live snapshot in useUserStats, so reading it costs nothing.
 */
export function useWeeklyActivity(userId?: string, watchedTotal?: number | null) {
	const [weeklyData, setWeeklyData] = useState<WeeklyData>({});
	const [loading, setLoading] = useState(true);
	// One seed attempt per mount, whatever re-renders do
	const seeding = useRef(false);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			const cache = await loadCache(userId);
			if (cancelled) return;
			setWeeklyData(cache.days);
			// Still loading while a backfill runs: an empty tally there means "not fetched yet",
			// and the Profile screen would show its nothing-watched state for a moment
			if (seeding.current) return;
			if (!userId || watchedTotal == null) {
				if (watchedTotal != null) setLoading(false);
				return;
			}

			const today = todayStr();
			const stale = !cache.seededOn || daysBetween(cache.seededOn, today) >= MAX_STALE_DAYS;
			// Our own activity keeps the lifetime count inside this bracket
			const low = (cache.syncedTotal ?? 0) - (cache.decOps ?? 0);
			const high = (cache.syncedTotal ?? 0) + (cache.incOps ?? 0);
			const untracked =
				cache.syncedTotal === undefined || watchedTotal < low || watchedTotal > high;

			if (!untracked && !stale) {
				// Nothing happened elsewhere: keep the local tally, just bank the reconcile
				setLoading(false);
				await inTurn(async () => {
					// Read again: a mark may have been saved since. Its op stays unbanked
					const latest = await loadCache(userId);
					await saveCache(
						{
							...latest,
							syncedTotal: watchedTotal,
							incOps: (latest.incOps ?? 0) - (cache.incOps ?? 0),
							decOps: (latest.decOps ?? 0) - (cache.decOps ?? 0),
						},
						userId,
					);
				});
				return;
			}

			seeding.current = true;
			try {
				const seeded = await seedFromWatched(userId);
				if (cancelled) return;
				await inTurn(async () => {
					const latest = await loadCache(userId);
					const days = mergeDays(seeded, latest.days);
					setWeeklyData(days);
					await saveCache(
						{ days, syncedTotal: watchedTotal, incOps: 0, decOps: 0, seededOn: today },
						userId,
					);
				});
			} catch {
				await inTurn(async () =>
					saveCache({ ...(await loadCache(userId)), seededOn: today }, userId),
				);
			} finally {
				seeding.current = false;
				setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [userId, watchedTotal]);

	const refresh = useCallback(() => {
		loadWeeklyData(userId).then(setWeeklyData);
	}, [userId]);

	const days = getLast7Days();
	const chartData = days.map((day) => ({
		day,
		label: new Date(day + "T12:00:00").toLocaleDateString("en", { weekday: "short" }).slice(0, 3),
		episodes: weeklyData[day]?.episodes ?? 0,
		movies: weeklyData[day]?.movies ?? 0,
	}));

	return { chartData, loading, refresh };
}
