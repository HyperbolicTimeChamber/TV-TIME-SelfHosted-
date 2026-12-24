import AsyncStorage from "@react-native-async-storage/async-storage";
import { getAuth, onAuthStateChanged } from "@react-native-firebase/auth";
import { doc, getDoc, getDocFromServer, getFirestore } from "@react-native-firebase/firestore";
import {
	ALERT_AUTH_WAIT_MS,
	ALERT_MARK_TIMEOUT_MS,
	AlertMarkResult,
	CacheKey,
	MediaType,
	UserCollection,
	WatchStatus,
} from "../enums";
import { patchSavedTracking } from "../hooks/trackingStore";
import { planEpisodeMark, type AlertMarkTarget, type MarkCatalog } from "../utils/alertMark";
import { showDocId } from "../utils/docId";
import { markEpisodeWatched, markMovieWatched } from "./firestore";

/**
 * The write behind an alert's "Mark watched". Runs with the app open, in the background or closed (headless: no
 * React, no stores), so it reads what it needs itself: the tracking doc from the server (one read), the episode
 * list from the device's catalog cache. No notification code here, so web's tests can run it on the emulator
 */

/** A mark that was written, for the open app's caches (see setAlertMarkListener) */
export interface AlertMarkDone {
	uid: string;
	tmdbId: number;
	mediaType: MediaType;
	season: number | null;
	episode: number | null;
	name: string;
	runtime: number;
}

/** False when the open app has no list to put it in yet */
type MarkListener = (mark: AlertMarkDone) => boolean;
let listener: MarkListener | null = null;

/** The open app puts the watch in its own lists. Without one (headless) the saved history is dropped instead */
export function setAlertMarkListener(fn: MarkListener): () => void {
	listener = fn;
	return () => {
		if (listener === fn) listener = null;
	};
}

type CachedCatalog = MarkCatalog & { runtime?: number | null };

/** The device's saved catalog entry, else the shared one (1 read) */
async function readCatalog(docId: string): Promise<CachedCatalog | null> {
	try {
		const raw = await AsyncStorage.getItem(CacheKey.CATALOG_SHOW + docId);
		const cached = raw ? (JSON.parse(raw) as CachedCatalog) : null;
		if (cached && typeof cached === "object") return cached;
	} catch {
		// Unreadable entry: the server has it
	}
	return ((await getDoc(doc(getFirestore(), "shows", docId))).data() as CachedCatalog | undefined) ?? null;
}

/** The signed-in uid; a headless start waits for the saved session */
export function currentUid(waitMs = ALERT_AUTH_WAIT_MS): Promise<string | null> {
	const auth = getAuth();
	if (auth.currentUser) return Promise.resolve(auth.currentUser.uid);
	return new Promise((resolve) => {
		let off = () => {};
		const finish = (uid: string | null) => {
			clearTimeout(timer);
			off();
			resolve(uid);
		};
		const timer = setTimeout(() => finish(getAuth().currentUser?.uid ?? null), waitMs);
		off = onAuthStateChanged(auth, (user) => {
			// The first event can come before the session is restored: only a user settles it early
			if (user) finish(user.uid);
		});
	});
}

async function applyMark(target: AlertMarkTarget): Promise<AlertMarkResult> {
	const uid = await currentUid();
	if (!uid || uid !== target.uid) return AlertMarkResult.SIGNED_OUT;
	const { tmdbId, mediaType } = target;
	const docId = showDocId(tmdbId, mediaType);
	const snap = await getDocFromServer(doc(getFirestore(), "users", uid, UserCollection.TRACKING, docId));
	const tracking = snap.data() as
		| { status?: WatchStatus; nextEpisode?: { season: number; episode: number } | null }
		| undefined;
	if (!tracking) return AlertMarkResult.NOT_TRACKED;
	const catalog = await readCatalog(docId);

	if (mediaType === MediaType.MOVIE || target.season === null || target.episode === null) {
		if (tracking.status === WatchStatus.COMPLETED) return AlertMarkResult.ALREADY;
		const runtime = catalog?.runtime || 0;
		const counted = await markMovieWatched(uid, tmdbId, runtime, { firstWatchOnly: true });
		if (!counted) return AlertMarkResult.ALREADY;
		await afterMark({ uid, tmdbId, mediaType, season: null, episode: null, name: "", runtime }, docId, {
			status: WatchStatus.COMPLETED,
		});
		return AlertMarkResult.MARKED;
	}

	const at = { season: target.season, episode: target.episode };
	const plan = planEpisodeMark(tracking, catalog, at);
	if (plan.kind === "untracked") return AlertMarkResult.NOT_TRACKED;
	if (plan.kind === "already") return AlertMarkResult.ALREADY;
	if (plan.kind === "unknown") throw new Error(`No episode list for ${docId}`);
	const episode = catalog?.seasons
		?.find((s) => s.seasonNumber === at.season)
		?.episodes?.find((e) => e.episodeNumber === at.episode);
	const name = episode?.title ?? "";
	const runtime = episode?.runtime || 0;
	const next = plan.kind === "advance" ? plan.next : null;
	const complete = plan.kind === "advance" && plan.complete;
	const pointer = next ? { season: next.season, episode: next.episode } : null;
	const rewatching = tracking.status === WatchStatus.REWATCHING || tracking.status === WatchStatus.PAUSED_REWATCH;
	const counted = await markEpisodeWatched(
		uid,
		tmdbId,
		at.season,
		at.episode,
		name,
		runtime,
		pointer,
		complete,
		plan.kind === "count",
		next?.name ?? null,
		next?.airDate ?? null,
		plan.kind === "advance"
			? // A rewatch counts again; the pointer check keeps a second tap from doing so
				{ firstWatchOnly: !rewatching, onlyIfNext: at }
			: { firstWatchOnly: true },
	);
	if (!counted) return AlertMarkResult.ALREADY;
	await afterMark(
		{ uid, tmdbId, mediaType, ...at, name, runtime },
		docId,
		plan.kind === "advance"
			? {
					nextEpisode: pointer,
					nextEpisodeName: next?.name ?? null,
					nextEpisodeAirDate: next?.airDate ?? null,
					...(complete ? { status: WatchStatus.COMPLETED } : {}),
				}
			: {},
	);
	return AlertMarkResult.MARKED;
}

/** The write is in: bring this device's copies up to date. A failure here never turns the mark into a failed one */
async function afterMark(mark: AlertMarkDone, docId: string, patch: Record<string, unknown>): Promise<void> {
	try {
		// The planner reads the saved pages: left behind, the show looks like a backlog and its next alerts go
		if (Object.keys(patch).length > 0) await patchSavedTracking(mark.uid, docId, patch);
		if (!listener?.(mark)) {
			// App closed (or its lists not loaded yet): today's saved Previously Watched page lacks this watch; without it the next launch reads one page
			const key = mark.mediaType === MediaType.MOVIE ? CacheKey.WATCHED_MOVIES_HISTORY : CacheKey.WATCHED_EPISODES_HISTORY;
			await AsyncStorage.removeItem(key + mark.uid);
		}
	} catch (err) {
		console.warn("Alert mark: local caches not updated:", err);
	}
}

/** Taps under way: Android can hand one tap to both the open app and the background task */
const running = new Map<string, Promise<AlertMarkResult>>();

/** Marks what the alert is about; the same target tapped again meanwhile shares the one write. Never throws */
export function markFromAlert(target: AlertMarkTarget, timeoutMs = ALERT_MARK_TIMEOUT_MS): Promise<AlertMarkResult> {
	const key = [target.uid, target.mediaType, target.tmdbId, target.season, target.episode].join("|");
	const known = running.get(key);
	if (known) return known;
	const work = applyMark(target).catch((err) => {
		console.warn("Alert mark failed:", err);
		return AlertMarkResult.FAILED;
	});
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<AlertMarkResult>((resolve) => {
		timer = setTimeout(() => resolve(AlertMarkResult.FAILED), timeoutMs);
	});
	const run = Promise.race([work, timeout]).finally(() => clearTimeout(timer));
	running.set(key, run);
	// A timed-out write can still land: keep the target busy until it has settled
	work.finally(() => {
		if (running.get(key) === run) running.delete(key);
	});
	return run;
}
