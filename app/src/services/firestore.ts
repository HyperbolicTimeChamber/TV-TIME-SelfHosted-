import {
	getFirestore,
	collection,
	doc,
	getDoc,
	getDocFromCache,
	getDocs,
	deleteDoc,
	query,
	where,
	updateDoc,
	writeBatch,
	runTransaction,
	serverTimestamp,
	increment,
	Timestamp,
} from "@react-native-firebase/firestore";
import { getFunctions, httpsCallable } from "@react-native-firebase/functions";
import { WatchStatus, MediaType, CloudFunction, CatalogShow, WatchedEpisode } from "../types";
import { UPDATE_REQUIRED_MESSAGE, WatchProgress } from "../enums";
import { showDocId, emitHistoryChange, localizeCatalog } from "../utils";
import { trackApi } from "./analytics";
import { recordTrackedEpisodes, trackEpisodeMarked, trackEpisodeUnwatched } from "./mixpanel";
import { historyOnWatch, historyOnUnwatch, historyCleared, historyOnChange } from "./history";
import { shareCatalogCreate } from "./refreshShow";
import { addShowRequest } from "./userRegion";
import { foregroundCall } from "./callQueue";
import { takeFacetDelta, trackFacetWrite } from "./userFacets";
import { batchEndOffsets, staggerFinishTimes } from "../utils/stagger";
import { epKey, rewatchHeal, type EpisodeRef } from "../utils/trackingAdvance";
import { watchTimesOnMark, watchTimeOnUnwatch, type EpisodeWatchTimes } from "../utils/watchTimes";

/** Tracked Cloud Function call */
/** A user-triggered callable: queued background heals wait while it runs */
function callCF<T = any>(name: string, data: any): Promise<T> {
	return foregroundCall(() =>
		trackApi("cloud_function", name, async () => {
			const result = await httpsCallable(getFunctions(), name)(data);
			return result.data as T;
		}),
	);
}

const callAddShowCF = async (tmdbId: number, mediaType: MediaType) =>
	callCF(CloudFunction.ADD_SHOW, await addShowRequest(tmdbId, mediaType));

const db = getFirestore();

function userRef(userId: string) {
	return doc(db, "users", userId);
}

function trackingRef(userId: string) {
	return collection(doc(db, "users", userId), "tracking");
}

function watchedEpisodesRef(userId: string) {
	return collection(doc(db, "users", userId), "watchedEpisodes");
}

function watchedMoviesRef(userId: string) {
	return collection(doc(db, "users", userId), "watchedMovies");
}

function episodeDocId(tmdbShowId: number, season: number, episode: number) {
	const s = String(season).padStart(2, "0");
	const e = String(episode).padStart(2, "0");
	return `${tmdbShowId}_S${s}E${e}`;
}

// --- Catalog (shared show data) ---

export async function getCatalogShow(
	tmdbId: number,
	mediaType: MediaType = MediaType.TV,
): Promise<CatalogShow | null> {
	return trackApi("firestore", "getCatalogShow", async () => {
		const docId = showDocId(tmdbId, mediaType);
		const showDoc = await getDoc(doc(db, "shows", docId));
		if (!showDoc.exists()) return null;
		return localizeCatalog({ id: showDoc.id, ...showDoc.data() } as unknown as CatalogShow);
	});
}

export async function getHighestWatchedEpisode(
	userId: string,
	tmdbShowId: number,
): Promise<{ season: number; episode: number } | null> {
	return trackApi("firestore", "getHighestWatchedEpisode", async () => {
		const epCol = watchedEpisodesRef(userId);
		const snap = await getDocs(query(epCol, where("tmdbShowId", "==", tmdbShowId)));
		let highest: { season: number; episode: number } | null = null;
		for (const d of snap.docs) {
			const data = d.data();
			if (
				!highest ||
				data.season > highest.season ||
				(data.season === highest.season && data.episode > highest.episode)
			) {
				highest = { season: data.season, episode: data.episode };
			}
		}
		return highest;
	});
}

// --- Error helpers ---

function getCallableErrorMessage(err: any): string {
	const code = err?.code;
	const msg = err?.message;
	if (code === "functions/not-found") return "Show not found on TMDB.";
	// Force update (functions appVersionGate): the update drawer is already up — never a sign-out
	if (code === "functions/failed-precondition" && msg === UPDATE_REQUIRED_MESSAGE)
		return "Update the app to keep using it.";
	if (code === "functions/failed-precondition") return msg || "Service misconfigured.";
	if (code === "functions/unavailable") return "Could not reach TMDB. Try again later.";
	if (code === "functions/unauthenticated") return "You must be signed in.";
	if (code === "functions/invalid-argument") return msg || "Invalid request.";
	return msg || "Something went wrong. Try again.";
}

export { getCallableErrorMessage };

// --- Tracking CRUD ---

export async function addToTracking(
	userId: string,
	tmdbId: number,
	mediaType: MediaType,
	releaseDate?: string | null,
	meta?: {
		title?: string;
		posterPath?: string | null;
		nextEpisodeName?: string | null;
		nextEpisodeAirDate?: string | null;
	},
): Promise<void> {
	const docId = showDocId(tmdbId, mediaType);
	const now = Timestamp.now();

	let priorityDate = now;
	if (mediaType === MediaType.MOVIE && releaseDate) {
		const releaseDateMs = new Date(releaseDate).getTime();
		if (releaseDateMs > now.toMillis()) {
			priorityDate = Timestamp.fromMillis(releaseDateMs);
		}
	}

	const tRef = doc(trackingRef(userId), docId);

	// Write tracking doc immediately — no catalog or tracking read needed (the shows count is a
	// count query, not a stored counter)
	const batch = writeBatch(db);
	batch.set(tRef, {
		tmdbId,
		mediaType,
		status: WatchStatus.WATCHING,
		nextEpisode: mediaType === MediaType.TV ? { season: 1, episode: 1 } : null,
		nextEpisodeName: meta?.nextEpisodeName ?? null,
		nextEpisodeAirDate: meta?.nextEpisodeAirDate ?? null,
		rewatchCount: 0,
		addedAt: now,
		lastWatchedAt: now,
		priorityDate,
		...(mediaType === MediaType.MOVIE ? { releaseDate: releaseDate || null } : {}),
		...(meta?.title ? { title: meta.title } : {}),
		...(meta?.posterPath ? { posterPath: meta.posterPath } : {}),
	});
	await batch.commit();

	// Background: ensure catalog exists + update trackedBy
	// If CF fails after retry → rollback tracking doc + call onError
	const callAddShow = () =>
		callAddShowCF(tmdbId, mediaType).then((res) =>
			takeFacetDelta(userId, mediaType, res),
		);
	const addShow = callAddShow().catch(() =>
		callAddShow().catch(async (err: unknown) => {
			// Both attempts failed — undo the local add
			await deleteDoc(tRef).catch(() => {});
			// Emit error for UI to pick up: the open screen's popup, else the app-wide fallback —
			// never both (a native Alert on top of the in-app popup)
			const title = meta?.title || `Show #${tmdbId}`;
			const targets =
				addTrackingErrorListeners.size > 0 ? addTrackingErrorListeners : addTrackingErrorFallbacks;
			targets.forEach((fn) => fn(tmdbId, title, mediaType));
			// Rejects so the shared catalog fill falls back
			throw err;
		}),
	);
	// Its response is the catalog doc → a background catalog fill reuses it
	shareCatalogCreate(tmdbId, mediaType, addShow);
	trackFacetWrite(addShow);
	addShow.catch(() => {});
}

// Error listeners for background CF failures
type AddTrackingErrorCallback = (tmdbId: number, title: string, mediaType: MediaType) => void;
const addTrackingErrorListeners = new Set<AddTrackingErrorCallback>();
export function onAddTrackingError(cb: AddTrackingErrorCallback): () => void {
	addTrackingErrorListeners.add(cb);
	return () => addTrackingErrorListeners.delete(cb);
}

/** Only told when no screen listener is mounted (e.g. the failure lands after leaving Search) */
const addTrackingErrorFallbacks = new Set<AddTrackingErrorCallback>();
export function onAddTrackingErrorFallback(cb: AddTrackingErrorCallback): () => void {
	addTrackingErrorFallbacks.add(cb);
	return () => addTrackingErrorFallbacks.delete(cb);
}

export async function removeFromTracking(
	userId: string,
	tmdbId: number,
	mediaType: MediaType,
): Promise<void> {
	// Delete tracking doc immediately (+ its deletion log entry — stampTrackingWrites)
	const docId = showDocId(tmdbId, mediaType);
	await deleteDoc(doc(trackingRef(userId), docId));
	// Deleted docs never show up in the delta query — drop the card locally
	emitHistoryChange({ userId, tmdbId, mediaType, cleared: true });

	// Background: update trackedBy on catalog doc (CF handles cleanup); its facetDelta takes the
	// title's facets (genres / keywords / countries / studios) out of the kept filter choices
	const removeShow = callCF(CloudFunction.REMOVE_SHOW, { tmdbId, mediaType }).then((res) =>
		takeFacetDelta(userId, mediaType, res),
	);
	trackFacetWrite(removeShow);
	removeShow.catch((err: any) => console.error("[removeFromTracking] removeShow CF failed:", err));
}

export async function stopWatching(
	userId: string,
	tmdbId: number,
	currentStatus: WatchStatus,
	mediaType: MediaType,
) {
	let newStatus: WatchStatus;
	if (currentStatus === WatchStatus.REWATCHING) {
		newStatus = WatchStatus.PAUSED_REWATCH;
	} else if (currentStatus === WatchStatus.COMPLETED) {
		newStatus = WatchStatus.COMPLETED;
	} else {
		// Watching, plan to watch, … → paused. Never "completed": stopping a show part-way
		// doesn't finish it (it used to, which offered a rewatch of a show never seen through)
		newStatus = WatchStatus.PAUSED;
	}
	const docId = showDocId(tmdbId, mediaType);
	await updateDoc(doc(trackingRef(userId), docId), {
		status: newStatus,
		...historyOnChange(),
	});
	emitHistoryChange({ userId, tmdbId, mediaType, status: newStatus });
	clearUpcomingDocs(userId, tmdbId);
}

/**
 * How far the user got (plays > 0 = anything watched) — remove is blocked past NONE until the
 * history is cleared. Local cache first (the watchlist listener usually holds the doc → 0
 * reads); server only on a miss.
 */
export async function getWatchProgress(
	userId: string,
	tmdbId: number,
	mediaType: MediaType,
): Promise<WatchProgress> {
	const ref = doc(trackingRef(userId), showDocId(tmdbId, mediaType));
	const snap = await getDocFromCache(ref).catch(() => getDoc(ref));
	const data = snap.data();
	const status = data?.status as WatchStatus | undefined;
	const played = ((data?.plays as number | undefined) ?? 0) > 0;
	if (mediaType === MediaType.MOVIE) {
		// Older movie docs may predate plays — a completed movie was watched
		return played || status === WatchStatus.COMPLETED ? WatchProgress.WATCHED : WatchProgress.NONE;
	}
	if (!played) return WatchProgress.NONE;
	return status === WatchStatus.COMPLETED ||
		status === WatchStatus.REWATCHING ||
		status === WatchStatus.PAUSED_REWATCH
		? WatchProgress.WATCHED
		: WatchProgress.STARTED;
}

/** Clean the upcoming subcollection for this show (fire-and-forget) — paused shows have none */
function clearUpcomingDocs(userId: string, tmdbId: number) {
	const upcomingCol = collection(doc(db, "users", userId), "upcoming");
	getDocs(query(upcomingCol, where("tmdbShowId", "==", tmdbId)))
		.then(async (snap) => {
			for (const d of snap.docs) {
				await deleteDoc(d.ref);
			}
		})
		.catch(() => {});
}

/** Extra tracking-doc effects for mark actions (see utils/trackingAdvance) */
export interface TrackingWriteOpts {
	/** Leave tracking doc untouched (markSeasonWatchedCF only) */
	skipTracking?: boolean;
	status?: WatchStatus;
	incrementRewatch?: boolean;
	/** Absolute rewatch run number to store (wins over incrementRewatch) */
	rewatchCount?: number;
	/** A first watch (watchlist card, show not rewatching): an episode already watched only moves
	 *  the pointer. A stale card's tap (an old saved card) counted it twice and read as a rewatch */
	firstWatchOnly?: boolean;
	/** Only while the tracking doc still points at this episode (checked in the transaction): a mark
	 *  from an alert may be hours old, or arrive twice, and must neither count again nor move the
	 *  pointer back. Otherwise nothing is written and the call returns false */
	onlyIfNext?: { season: number; episode: number };
	/** firstWatchOnly found the episode already watched: the record it has (its own watch times) */
	onAlreadyWatched?: (record: WatchedEpisode) => void;
	/** markSeasonWatchedCF only: how long before now this batch's last episode counts as
	 *  finished, when one catch-up spans several calls (see batchEndOffsets) */
	endOffsetMs?: number;
	/** markSeasonWatchedCF only: episodes a second apart, ending now, instead of a runtime apart —
	 *  the Speedster backfill (a catch-up confirmed in one tap reads as just watched) */
	packed?: boolean;
}

/** Tracking fields a caller already holds — saves the unwatch paths a tracking-doc read */
export interface KnownTracking {
	status?: WatchStatus;
	rewatchCount?: number;
}

export async function markEpisodeWatched(
	userId: string,
	tmdbShowId: number,
	season: number,
	episode: number,
	episodeTitle: string,
	runtime: number,
	nextEpisode: { season: number; episode: number } | null,
	isShowComplete: boolean,
	skipTrackingUpdate: boolean = false,
	nextEpisodeName: string | null = null,
	nextEpisodeAirDate: string | null = null,
	opts: TrackingWriteOpts = {},
): Promise<boolean> {
	const docId = episodeDocId(tmdbShowId, season, episode);
	const epRef = doc(watchedEpisodesRef(userId), docId);
	/** False when firstWatchOnly found the episode already watched (nothing counted) */
	let counted = true;
	let already: WatchedEpisode | null = null;

	// Every write here is an increment or a merge; the one read keeps the episode's watch times
	// (its first watch, and the watch this one replaces as its last — see watchTimesOnMark)
	await runTransaction(db, async (tx) => {
		const before = await tx.get(epRef);
		counted = !(
			opts.firstWatchOnly && ((before.data()?.watchCount as number | undefined) ?? 0) >= 1
		);
		already = counted ? null : ({ id: docId, ...before.data() } as WatchedEpisode);
		if (opts.onlyIfNext) {
			const pointer = (
				await tx.get(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)))
			).data()?.nextEpisode as { season: number; episode: number } | null | undefined;
			if (
				pointer?.season !== opts.onlyIfNext.season ||
				pointer?.episode !== opts.onlyIfNext.episode
			) {
				counted = false;
				return;
			}
		}
		const watchedNow = Timestamp.now();
		if (counted)
			tx.set(
				epRef,
				{
					tmdbShowId,
					season,
					episode,
					episodeTitle,
					runtime,
					watchCount: increment(1),
					...watchTimesOnMark(
						before.data() as EpisodeWatchTimes<Timestamp> | undefined,
						watchedNow,
					),
				},
				{ merge: true },
			);

		if (counted) {
			// Episodes and Watch Time both count every watch, rewatches included. Counting only
			// unique episodes here made the stat drift: unwatching one play of a rewatched episode
			// still decrements it (see unwatch below), so a rewatch + unwatch left it one short.
			// The bulk season mark and the movie paths already count every play.
			tx.set(
				userRef(userId),
				{
					stats: {
						episodesWatched: increment(1),
						totalMinutes: increment(runtime),
					},
				},
				{ merge: true },
			);
		}

		if (!skipTrackingUpdate) {
			const now = Timestamp.now();
			const trackingUpdate: Record<string, unknown> = {
				lastWatchedAt: now,
				priorityDate: now,
				nextEpisode,
				nextEpisodeName,
				nextEpisodeAirDate: nextEpisodeAirDate ?? null,
			};
			if (isShowComplete) {
				trackingUpdate.status = WatchStatus.COMPLETED;
			}
			if (opts.status) trackingUpdate.status = opts.status;
			if (typeof opts.rewatchCount === "number") trackingUpdate.rewatchCount = opts.rewatchCount;
			else if (opts.incrementRewatch) trackingUpdate.rewatchCount = increment(1);
			tx.update(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)), {
				...trackingUpdate,
				...(counted ? historyOnWatch(runtime, 1, now, { season, episode }) : {}),
			});
		} else if (counted) {
			// Pointer stays put, but the watch still counts for Watch History
			tx.set(
				doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)),
				historyOnWatch(runtime, 1, undefined, { season, episode }),
				{ merge: true },
			);
		}
	});
	if (already) opts.onAlreadyWatched?.(already);
	if (!counted) return false;
	trackEpisodeMarked(tmdbShowId, showDocId(tmdbShowId, MediaType.TV), docId, episode);
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		watched: true,
		minutesDelta: runtime,
		playsDelta: 1,
		lastEpisode: { season, episode },
		...(skipTrackingUpdate
			? {}
			: {
					nextEpisode,
					status: opts.status ?? (isShowComplete ? WatchStatus.COMPLETED : undefined),
					...(typeof opts.rewatchCount === "number"
						? { rewatchCount: opts.rewatchCount }
						: { rewatchDelta: opts.incrementRewatch ? 1 : 0 }),
				}),
	});
	return true;
}

/** Unwatching back to a hole in the first watch ends any rewatch (a show can't be rewatched
 *  before it's finished) — take that rewatch's count back too, or a "Rewatch N" tag lingers */
async function droppedRewatchFields(userId: string, tmdbShowId: number, known?: KnownTracking) {
	// Caller's live tracking doc → no read (a server round trip held the unwatch back)
	const data = known
		? known
		: (await getDoc(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)))).data();
	const status = data?.status;
	const inRewatch = status === WatchStatus.REWATCHING || status === WatchStatus.PAUSED_REWATCH;
	return inRewatch && (data?.rewatchCount ?? 0) > 0 ? { rewatchCount: increment(-1) } : {};
}

/** Self-heal: store the rewatch run number the episode counts show (see observedRewatchRun) */
export async function setRewatchCount(userId: string, tmdbShowId: number, rewatchCount: number) {
	await updateDoc(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)), {
		rewatchCount,
		...historyOnChange(),
	});
	emitHistoryChange({ userId, tmdbId: tmdbShowId, mediaType: MediaType.TV, rewatchCount });
}

export async function unmarkEpisodeWatched(
	userId: string,
	tmdbShowId: number,
	season: number,
	episode: number,
	runtime: number,
	episodeName?: string | null,
	nextEpisodeAirDate?: string | null,
	known?: KnownTracking,
) {
	const docId = episodeDocId(tmdbShowId, season, episode);
	const epRef = doc(watchedEpisodesRef(userId), docId);

	const batch = writeBatch(db);
	batch.delete(epRef);
	batch.set(
		userRef(userId),
		{
			stats: {
				episodesWatched: increment(-1),
				totalMinutes: increment(-runtime),
			},
		},
		{ merge: true },
	);
	// Update tracking to point to this now-unwatched episode
	batch.set(
		doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)),
		{
			nextEpisode: { season, episode },
			nextEpisodeName: episodeName || null,
			nextEpisodeAirDate: nextEpisodeAirDate || null,
			status: WatchStatus.WATCHING,
			priorityDate: Timestamp.now(),
			...historyOnUnwatch(runtime),
			...(await droppedRewatchFields(userId, tmdbShowId, known)),
		},
		{ merge: true },
	);
	await batch.commit();
	trackEpisodeUnwatched(showDocId(tmdbShowId, MediaType.TV), docId, episode, 0);
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		minutesDelta: -runtime,
		playsDelta: -1,
		nextEpisode: { season, episode },
		status: WatchStatus.WATCHING,
	});
}

export async function decrementEpisodeWatchCount(
	userId: string,
	tmdbShowId: number,
	season: number,
	episode: number,
	runtime: number,
	currentWatchCount: number,
	episodeName?: string | null,
	nextEpisodeAirDate?: string | null,
	known?: KnownTracking,
) {
	const docId = episodeDocId(tmdbShowId, season, episode);
	const epRef = doc(watchedEpisodesRef(userId), docId);
	const batch = writeBatch(db);

	const willDelete = currentWatchCount <= 1;
	if (willDelete) {
		batch.delete(epRef);
	} else {
		batch.update(epRef, {
			watchCount: increment(-1),
		});
	}

	batch.set(
		userRef(userId),
		{
			stats: {
				episodesWatched: increment(-1),
				totalMinutes: increment(-runtime),
			},
		},
		{ merge: true },
	);

	// When fully unwatched, update tracking to point back to this episode
	batch.set(
		doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)),
		{
			...(willDelete
				? {
						nextEpisode: { season, episode },
						nextEpisodeName: episodeName || null,
						nextEpisodeAirDate: nextEpisodeAirDate || null,
						status: WatchStatus.WATCHING,
						priorityDate: Timestamp.now(),
						...(await droppedRewatchFields(userId, tmdbShowId, known)),
					}
				: {}),
			...historyOnUnwatch(runtime),
		},
		{ merge: true },
	);

	await batch.commit();
	trackEpisodeUnwatched(
		showDocId(tmdbShowId, MediaType.TV),
		docId,
		episode,
		Math.max(0, currentWatchCount - 1),
	);
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		minutesDelta: -runtime,
		playsDelta: -1,
		...(willDelete ? { nextEpisode: { season, episode }, status: WatchStatus.WATCHING } : {}),
	});
}

/**
 * Rewatch floor heal: re-read this show's watched episodes FROM THE SERVER (a stale local list
 * could look inconsistent and wrongly end a rewatch), and if the rewatch count sits above the
 * lowest aired count, bring it down to it (rewatchHeal: count, status, pointer). Runs only when
 * the client already sees an inconsistency, or right after a confirmed "Reduce Rewatch".
 * Resolves with the patch written (null → consistent, nothing written).
 */
export async function healRewatch(
	userId: string,
	tmdbShowId: number,
	order: EpisodeRef[],
	tracking: { status?: WatchStatus; rewatchCount?: number; nextEpisode?: EpisodeRef | null },
	episodeInfo: (ref: EpisodeRef) => { name: string | null; airDate: string | null },
	today: string,
) {
	const snap = await getDocs(
		query(watchedEpisodesRef(userId), where("tmdbShowId", "==", tmdbShowId)),
	);
	const counts = new Map<string, number>();
	for (const d of snap.docs) {
		const { season, episode, watchCount } = d.data();
		counts.set(epKey(season, episode), watchCount || 0);
	}
	const patch = rewatchHeal(order, counts, tracking, today);
	if (!patch) return null;
	const info = patch.nextEpisode ? episodeInfo(patch.nextEpisode) : { name: null, airDate: null };
	await updateDoc(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)), {
		rewatchCount: patch.rewatchCount,
		status: patch.status,
		nextEpisode: patch.nextEpisode,
		nextEpisodeName: info.name,
		nextEpisodeAirDate: info.airDate,
		priorityDate: Timestamp.now(),
		...historyOnChange(),
	});
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		status: patch.status,
		nextEpisode: patch.nextEpisode,
		rewatchCount: patch.rewatchCount,
	});
	return patch;
}

/**
 * Move the watchlist pointer only (no watches written) — the watch count sheet's "Whoa there
 * Speedster!" "Just This One". Carries everything the watchlist card shows (next episode, its
 * name / air date) and bumps priorityDate so the card comes up top.
 */
export async function setNextEpisode(
	userId: string,
	tmdbShowId: number,
	next: { season: number; episode: number; name: string | null; airDate: string | null },
) {
	const now = Timestamp.now();
	await updateDoc(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)), {
		nextEpisode: { season: next.season, episode: next.episode },
		nextEpisodeName: next.name,
		nextEpisodeAirDate: next.airDate,
		lastWatchedAt: now,
		priorityDate: now,
		...historyOnChange(),
	});
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		nextEpisode: { season: next.season, episode: next.episode },
	});
}

/**
 * Watch count sheet: set one episode's plays from → to (the sheet debounces taps, so +3 is one
 * write). Resolves with the count the episode ends up at.
 * - Up: one transaction (reads only the episode's watch times, see watchTimesOnMark);
 *   lastWatchedAt now (the row moves to the top of Previously Watched).
 * - Down: a transaction that reads the episode's real count first — a cached count can be stale
 *   (a mark from elsewhere), and trusting it deleted a record that still had watches. Only a
 *   real 0 deletes it; the rest is taken off what's actually there.
 * `pointer`: an episode → the watchlist pointer moves there (info page, see stepperPointer);
 * null → it stays; omitted (watchlist, no episode order at hand) → only on a real 0, back to
 * this episode, as unmarkEpisodeWatched does.
 */
export async function writeEpisodeWatchCount(
	userId: string,
	tmdbShowId: number,
	ep: { season: number; episode: number; title: string; runtime: number; airDate?: string | null },
	from: number,
	to: number,
	known?: KnownTracking,
	pointer?: { season: number; episode: number; name: string | null; airDate: string | null } | null,
	/** Down to this many watches or fewer (its first watch; mid-rewatch, the rewatch floor), the
	 *  episode's last watch is its first again (lastWatchedAt ← watchedAt): its Previously Watched
	 *  row goes back to that watch's place instead of staying where the undone watch put it */
	restoreAtOrBelow = 1,
	/** Called with the watch the episode's last watch went back to (the one before the undone
	 *  play, or its first — watchTimeOnUnwatch): a cached row can't know it (its own watchedAt can
	 *  be a mark's optimistic "now", and earlier watches aren't cached) */
	onRestored?: (restoredTo: Timestamp) => void,
): Promise<number> {
	if (to === from) return to;
	const runtime = ep.runtime || 0;
	const epRef = doc(watchedEpisodesRef(userId), episodeDocId(tmdbShowId, ep.season, ep.episode));
	const tRef = doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV));
	const now = Timestamp.now();
	/** Tracking fields for a pointer move (with what the watchlist card shows) */
	const moveFields = (m: {
		season: number;
		episode: number;
		name: string | null;
		airDate: string | null;
	}) => ({
		nextEpisode: { season: m.season, episode: m.episode },
		nextEpisodeName: m.name,
		nextEpisodeAirDate: m.airDate,
		priorityDate: now,
	});

	if (to > from) {
		const delta = to - from;
		const minutes = runtime * delta;
		await runTransaction(db, async (tx) => {
			// Read for its watch times only (counts are increments): its first watch when it has no
			// record yet, and the watch a single +1 replaces (watchTimesOnMark)
			const before = (await tx.get(epRef)).data() as EpisodeWatchTimes<Timestamp> | undefined;
			const times = watchTimesOnMark(before, now);
			tx.set(
				epRef,
				{
					tmdbShowId,
					season: ep.season,
					episode: ep.episode,
					episodeTitle: ep.title,
					runtime,
					watchCount: increment(delta),
					lastWatchedAt: now,
					...(times.watchedAt ? { watchedAt: now } : {}),
					// Only one play is undone back to the watch before it; +3 at once keeps none
					...(delta === 1 && times.prevWatchedAt
						? { prevWatchedAt: times.prevWatchedAt, prevWatchedFor: now }
						: {}),
				},
				{ merge: true },
			);
			tx.set(
				userRef(userId),
				{ stats: { episodesWatched: increment(delta), totalMinutes: increment(minutes) } },
				{ merge: true },
			);
			tx.set(
				tRef,
				{
					...historyOnWatch(minutes, delta, now, { season: ep.season, episode: ep.episode }),
					...(pointer ? { ...moveFields(pointer), lastWatchedAt: now } : {}),
				},
				{ merge: true },
			);
		});
		emitHistoryChange({
			userId,
			tmdbId: tmdbShowId,
			mediaType: MediaType.TV,
			minutesDelta: minutes,
			playsDelta: delta,
			watched: true,
			lastEpisode: { season: ep.season, episode: ep.episode },
			...(pointer ? { nextEpisode: { season: pointer.season, episode: pointer.episode } } : {}),
		});
		return to;
	}

	// Down: off the real count
	// Rewatch fields the legacy "unwatched" path drops — read only when heading for 0
	// Legacy "unwatched" (a real 0, no pointer given): a first watch again — unless a rewatch is
	// under way, which must never end here (status and run number stay; only the pointer moves)
	let resetFields: Record<string, unknown> = {};
	if (pointer === undefined && to <= 0) {
		const data = known
			? known
			: (await getDoc(doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)))).data();
		const inRewatch =
			data?.status === WatchStatus.REWATCHING || data?.status === WatchStatus.PAUSED_REWATCH;
		if (!inRewatch) resetFields = { status: WatchStatus.WATCHING };
	}
	let restoredTo: Timestamp | null = null;
	const result = await runTransaction(db, async (tx) => {
		const snap = await tx.get(epRef);
		const actual = (snap.data()?.watchCount as number | undefined) ?? 0;
		const final = Math.max(0, actual - (from - to));
		const removed = actual - final;
		if (removed <= 0) return { final: actual, removed: 0, legacyBack: false };
		if (final <= 0) tx.delete(epRef);
		else {
			const back = watchTimeOnUnwatch(
				snap.data() as EpisodeWatchTimes<Timestamp> | undefined,
				removed,
				final,
				restoreAtOrBelow,
			);
			tx.update(epRef, { watchCount: final, ...(back ? { lastWatchedAt: back } : {}) });
			if (back) restoredTo = back;
		}
		tx.set(
			userRef(userId),
			{
				stats: {
					episodesWatched: increment(-removed),
					totalMinutes: increment(-runtime * removed),
				},
			},
			{ merge: true },
		);
		// Legacy (watchlist): really unwatched → pointer back here, a first watch again
		const legacyBack = pointer === undefined && final <= 0;
		const moveTo = legacyBack
			? {
					season: ep.season,
					episode: ep.episode,
					name: ep.title || null,
					airDate: ep.airDate ?? null,
				}
			: (pointer ?? null);
		tx.set(
			tRef,
			{
				...historyOnUnwatch(runtime * removed, removed),
				...(moveTo ? moveFields(moveTo) : {}),
				...(legacyBack ? resetFields : {}),
			},
			{ merge: true },
		);
		return { final, removed, legacyBack, moveTo };
	});
	if (result.removed > 0) {
		emitHistoryChange({
			userId,
			tmdbId: tmdbShowId,
			mediaType: MediaType.TV,
			minutesDelta: -runtime * result.removed,
			playsDelta: -result.removed,
			...(result.moveTo
				? { nextEpisode: { season: result.moveTo.season, episode: result.moveTo.episode } }
				: {}),
			...(result.legacyBack && resetFields.status ? { status: WatchStatus.WATCHING } : {}),
		});
	}
	if (restoredTo && result.removed > 0) onRestored?.(restoredTo);
	return result.final;
}

export async function unmarkSeasonWatched(
	userId: string,
	tmdbShowId: number,
	episodes: Array<{ season: number; episode: number; runtime: number }>,
	known?: KnownTracking,
) {
	const seasonNumber = episodes[0]?.season;
	if (seasonNumber == null) return;

	// Query ALL watchedEpisode docs for this show+season (catches orphans beyond TMDB count)
	const allSeasonDocs = await getDocs(
		query(
			watchedEpisodesRef(userId),
			where("tmdbShowId", "==", tmdbShowId),
			where("season", "==", seasonNumber),
		),
	);

	const batch = writeBatch(db);
	let deleteCount = 0;
	// Every play (rewatches too) goes away here — Watch Time + Watch History
	let historyMinutes = 0;
	let historyPlays = 0;

	for (const d of allSeasonDocs.docs) {
		batch.delete(d.ref);
		const { runtime = 0, watchCount = 1 } = d.data();
		deleteCount++;
		historyMinutes += runtime * watchCount;
		historyPlays += watchCount;
	}

	if (deleteCount === 0) return;

	batch.set(
		userRef(userId),
		{
			stats: {
				episodesWatched: increment(-deleteCount),
				// Every play of these episodes leaves Watch Time
				totalMinutes: increment(-historyMinutes),
			},
		},
		{ merge: true },
	);

	// Reset tracking to first episode of the unmarked season
	const firstEp = episodes.reduce((min, ep) => (ep.episode < min.episode ? ep : min), episodes[0]);
	batch.set(
		doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)),
		{
			nextEpisode: { season: firstEp.season, episode: firstEp.episode },
			status: WatchStatus.WATCHING,
			priorityDate: Timestamp.now(),
			...historyOnUnwatch(historyMinutes, historyPlays),
			...(await droppedRewatchFields(userId, tmdbShowId, known)),
		},
		{ merge: true },
	);

	await batch.commit();
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		minutesDelta: -historyMinutes,
		playsDelta: -historyPlays,
		nextEpisode: { season: firstEp.season, episode: firstEp.episode },
		status: WatchStatus.WATCHING,
	});
}

export async function decrementSeasonWatchCount(
	userId: string,
	tmdbShowId: number,
	episodes: Array<{
		season: number;
		episode: number;
		runtime: number;
		watchCount: number;
	}>,
) {
	const batch = writeBatch(db);
	let totalRuntime = 0;
	let count = 0;

	for (const ep of episodes) {
		if (ep.watchCount <= 0) continue;
		const docId = episodeDocId(tmdbShowId, ep.season, ep.episode);
		const epRef = doc(watchedEpisodesRef(userId), docId);

		if (ep.watchCount <= 1) {
			batch.delete(epRef);
		} else {
			batch.update(epRef, { watchCount: increment(-1) });
		}
		totalRuntime += ep.runtime;
		count++;
	}

	if (count > 0) {
		batch.set(
			userRef(userId),
			{
				stats: {
					episodesWatched: increment(-count),
					totalMinutes: increment(-totalRuntime),
				},
			},
			{ merge: true },
		);
		batch.set(
			doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)),
			historyOnUnwatch(totalRuntime, count),
			{ merge: true },
		);
	}

	await batch.commit();
	if (count > 0) {
		emitHistoryChange({
			userId,
			tmdbId: tmdbShowId,
			mediaType: MediaType.TV,
			minutesDelta: -totalRuntime,
			playsDelta: -count,
		});
	}
}

/**
 * "Watched once": every listed episode back to a single watch (extra plays removed). Info page
 * season / episode sheet. Episodes already at 1 (or unwatched) are skipped.
 */
export async function resetEpisodesToOnce(
	userId: string,
	tmdbShowId: number,
	episodes: Array<{ season: number; episode: number; runtime: number; watchCount: number }>,
) {
	const extra = episodes.filter((ep) => ep.watchCount > 1);
	if (extra.length === 0) return;
	const batch = writeBatch(db);
	let plays = 0;
	let minutes = 0;
	for (const ep of extra) {
		batch.update(doc(watchedEpisodesRef(userId), episodeDocId(tmdbShowId, ep.season, ep.episode)), {
			watchCount: 1,
		});
		plays += ep.watchCount - 1;
		minutes += ep.runtime * (ep.watchCount - 1);
	}
	batch.set(
		userRef(userId),
		{ stats: { episodesWatched: increment(-plays), totalMinutes: increment(-minutes) } },
		{ merge: true },
	);
	batch.set(
		doc(trackingRef(userId), showDocId(tmdbShowId, MediaType.TV)),
		historyOnUnwatch(minutes, plays),
		{ merge: true },
	);
	await batch.commit();
	emitHistoryChange({
		userId,
		tmdbId: tmdbShowId,
		mediaType: MediaType.TV,
		minutesDelta: -minutes,
		playsDelta: -plays,
	});
}

export async function startRewatch(userId: string, tmdbId: number, mediaType: MediaType) {
	const docId = showDocId(tmdbId, mediaType);
	await updateDoc(doc(trackingRef(userId), docId), {
		status: WatchStatus.REWATCHING,
		rewatchCount: increment(1),
		nextEpisode: { season: 1, episode: 1 },
		lastWatchedAt: serverTimestamp(),
		priorityDate: serverTimestamp(),
		...historyOnChange(),
	});
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType,
		status: WatchStatus.REWATCHING,
		nextEpisode: { season: 1, episode: 1 },
		rewatchDelta: 1,
	});
}

/**
 * Back from PAUSED / PAUSED_REWATCH. Bumps priorityDate (top of the watchlist, and
 * inside the listener's first page) and rebuilds the show's upcoming docs that
 * stopWatching deleted — upcoming is CF-write-only, addShow's fast path does it.
 */
async function resume(userId: string, tmdbId: number, mediaType: MediaType, status: WatchStatus) {
	await updateDoc(doc(trackingRef(userId), showDocId(tmdbId, mediaType)), {
		status,
		priorityDate: serverTimestamp(),
		...historyOnChange(),
	});
	emitHistoryChange({ userId, tmdbId, mediaType, status });
	if (mediaType === MediaType.TV) {
		const addShow = callAddShowCF(tmdbId, mediaType).then((res) =>
			takeFacetDelta(userId, mediaType, res),
		);
		trackFacetWrite(addShow);
		addShow.catch((err: any) => console.error("[resume] addShow CF failed:", err));
	}
}

export async function resumeWatching(userId: string, tmdbId: number, mediaType: MediaType) {
	await resume(userId, tmdbId, mediaType, WatchStatus.WATCHING);
}

/** Reset a show back to S1E1 / watching (e.g. COMPLETED with nothing watched) */
export async function restartWatching(userId: string, tmdbId: number) {
	await updateDoc(doc(trackingRef(userId), showDocId(tmdbId, MediaType.TV)), {
		status: WatchStatus.WATCHING,
		nextEpisode: { season: 1, episode: 1 },
		priorityDate: serverTimestamp(),
		...historyOnChange(),
	});
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType: MediaType.TV,
		status: WatchStatus.WATCHING,
		nextEpisode: { season: 1, episode: 1 },
	});
}

/**
 * Rewatch only: move the pointer past an episode without watching it.
 * No watchedEpisodes write, no stats change, no priority bump. Last episode → rewatch done.
 */
export async function skipRewatchEpisode(
	userId: string,
	tmdbId: number,
	nextEpisode: { season: number; episode: number } | null,
	nextEpisodeName: string | null,
	nextEpisodeAirDate: string | null,
) {
	await updateDoc(doc(trackingRef(userId), showDocId(tmdbId, MediaType.TV)), {
		nextEpisode,
		nextEpisodeName,
		nextEpisodeAirDate,
		...(nextEpisode ? {} : { status: WatchStatus.COMPLETED }),
		...historyOnChange(),
	});
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType: MediaType.TV,
		nextEpisode,
		...(nextEpisode ? {} : { status: WatchStatus.COMPLETED }),
	});
}

export async function resumeRewatch(userId: string, tmdbId: number, mediaType: MediaType) {
	await resume(userId, tmdbId, mediaType, WatchStatus.REWATCHING);
}

/** Callers often only have a tracking item / search hit (no runtime) → read it off the
 *  shared catalog doc, so Watch Time and history minutes aren't stored as 0 */
async function resolveMovieRuntime(tmdbId: number, runtime: number): Promise<number> {
	if (runtime > 0) return runtime;
	try {
		const snap = await getDoc(doc(db, "shows", showDocId(tmdbId, MediaType.MOVIE)));
		return (snap.data()?.runtime as number | undefined) || 0;
	} catch {
		return 0;
	}
}

export async function markMovieWatched(
	userId: string,
	tmdbId: number,
	runtime: number,
	/** firstWatchOnly: a movie already watched, or no longer tracked, is left alone (returns false) */
	opts: { firstWatchOnly?: boolean } = {},
): Promise<boolean> {
	runtime = await resolveMovieRuntime(tmdbId, runtime);
	const movieRef = doc(watchedMoviesRef(userId), String(tmdbId));
	const tRef = doc(trackingRef(userId), showDocId(tmdbId, MediaType.MOVIE));
	const now = serverTimestamp();

	/** Same three writes in a batch or a transaction */
	const write = (w: { set: (ref: any, data: any, options: { merge: true }) => unknown }) => {
		w.set(
			movieRef,
			{
				tmdbId,
				lastWatchedAt: now,
				runtime: runtime || 0,
				watchCount: increment(1),
			},
			{ merge: true },
		);
		w.set(
			tRef,
			{
				status: WatchStatus.COMPLETED,
				lastWatchedAt: now,
				priorityDate: now,
				...historyOnWatch(runtime || 0),
			},
			{ merge: true },
		);
		w.set(
			userRef(userId),
			{
				stats: {
					moviesWatched: increment(1),
					totalMinutes: increment(runtime || 0),
				},
			},
			{ merge: true },
		);
	};

	if (opts.firstWatchOnly) {
		let counted = true;
		await runTransaction(db, async (tx) => {
			const [watched, tracked] = [await tx.get(movieRef), await tx.get(tRef)];
			counted = ((watched.data()?.watchCount as number | undefined) ?? 0) < 1 && !!tracked.data();
			if (counted) write(tx);
		});
		if (!counted) return false;
	} else {
		const batch = writeBatch(db);
		write(batch);
		await batch.commit();
	}
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType: MediaType.MOVIE,
		watched: true,
		minutesDelta: runtime || 0,
		playsDelta: 1,
		status: WatchStatus.COMPLETED,
	});
	return true;
}

export async function decrementMovieWatchCount(
	userId: string,
	tmdbId: number,
	runtime: number,
	currentCount: number,
): Promise<void> {
	const batch = writeBatch(db);
	const movieRef = doc(watchedMoviesRef(userId), String(tmdbId));

	const willDelete = currentCount <= 1;
	if (willDelete) {
		batch.delete(movieRef);
	} else {
		batch.update(movieRef, { watchCount: increment(-1) });
	}
	batch.set(
		userRef(userId),
		{
			stats: {
				moviesWatched: increment(-1),
				totalMinutes: increment(-(runtime || 0)),
			},
		},
		{ merge: true },
	);
	// When fully unwatched, revert tracking status (and leave Watch History)
	batch.set(
		doc(trackingRef(userId), showDocId(tmdbId, MediaType.MOVIE)),
		willDelete
			? { status: WatchStatus.WATCHING, priorityDate: Timestamp.now(), ...historyCleared() }
			: historyOnUnwatch(runtime || 0),
		{ merge: true },
	);

	await batch.commit();
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType: MediaType.MOVIE,
		...(willDelete ? { cleared: true } : { minutesDelta: -(runtime || 0), playsDelta: -1 }),
	});
}

/**
 * Detail page watch count sheet: set a movie's plays from → to in one batch (the sheet
 * debounces taps, so +3 is one write). 0 → unwatched (tracking back to watching, out of history).
 */
export async function writeMovieWatchCount(
	userId: string,
	tmdbId: number,
	runtime: number,
	from: number,
	to: number,
): Promise<number> {
	if (to === from) return to;
	runtime = (await resolveMovieRuntime(tmdbId, runtime)) || 0;
	const movieRef = doc(watchedMoviesRef(userId), String(tmdbId));
	const tRef = doc(trackingRef(userId), showDocId(tmdbId, MediaType.MOVIE));
	const now = serverTimestamp();

	if (to > from) {
		const delta = to - from;
		const minutes = runtime * delta;
		const batch = writeBatch(db);
		batch.set(
			movieRef,
			{ tmdbId, runtime, watchCount: increment(delta), lastWatchedAt: now },
			{ merge: true },
		);
		batch.set(
			userRef(userId),
			{ stats: { moviesWatched: increment(delta), totalMinutes: increment(minutes) } },
			{ merge: true },
		);
		batch.set(
			tRef,
			{
				status: WatchStatus.COMPLETED,
				lastWatchedAt: now,
				priorityDate: now,
				...historyOnWatch(minutes, delta),
			},
			{ merge: true },
		);
		await batch.commit();
		emitHistoryChange({
			userId,
			tmdbId,
			mediaType: MediaType.MOVIE,
			minutesDelta: minutes,
			playsDelta: delta,
			watched: true,
			status: WatchStatus.COMPLETED,
		});
		return to;
	}

	// Down: off the real count (a cached one can be stale — trusting it deleted watches)
	const result = await runTransaction(db, async (tx) => {
		const snap = await tx.get(movieRef);
		const actual = (snap.data()?.watchCount as number | undefined) ?? 0;
		const final = Math.max(0, actual - (from - to));
		const removed = actual - final;
		if (removed <= 0) return { final: actual, removed: 0 };
		if (final <= 0) tx.delete(movieRef);
		else tx.update(movieRef, { watchCount: final });
		tx.set(
			userRef(userId),
			{
				stats: { moviesWatched: increment(-removed), totalMinutes: increment(-runtime * removed) },
			},
			{ merge: true },
		);
		tx.set(
			tRef,
			final <= 0
				? { status: WatchStatus.WATCHING, priorityDate: Timestamp.now(), ...historyCleared() }
				: historyOnUnwatch(runtime * removed, removed),
			{ merge: true },
		);
		return { final, removed };
	});
	if (result.removed > 0) {
		emitHistoryChange(
			result.final <= 0
				? { userId, tmdbId, mediaType: MediaType.MOVIE, cleared: true }
				: {
						userId,
						tmdbId,
						mediaType: MediaType.MOVIE,
						minutesDelta: -runtime * result.removed,
						playsDelta: -result.removed,
					},
		);
	}
	return result.final;
}

export async function unmarkMovieWatched(
	userId: string,
	tmdbId: number,
	runtime: number,
): Promise<void> {
	runtime = await resolveMovieRuntime(tmdbId, runtime);
	const batch = writeBatch(db);
	const movieRef = doc(watchedMoviesRef(userId), String(tmdbId));

	batch.delete(movieRef);
	batch.set(
		userRef(userId),
		{
			stats: {
				moviesWatched: increment(-1),
				totalMinutes: increment(-(runtime || 0)),
			},
		},
		{ merge: true },
	);
	// Revert tracking status so UI shows "Mark as Watched" instead of "Watched ✓"
	batch.set(
		doc(trackingRef(userId), showDocId(tmdbId, MediaType.MOVIE)),
		{
			status: WatchStatus.WATCHING,
			priorityDate: Timestamp.now(),
			...historyCleared(),
		},
		{ merge: true },
	);

	await batch.commit();
	emitHistoryChange({ userId, tmdbId, mediaType: MediaType.MOVIE, cleared: true });
}

/** Add movie to tracking + mark as watched in one batch (1 write round-trip). */
export async function addAndMarkMovieWatched(
	userId: string,
	tmdbId: number,
	runtime: number,
	meta?: { title?: string; posterPath?: string | null },
): Promise<void> {
	runtime = await resolveMovieRuntime(tmdbId, runtime);
	const docId = showDocId(tmdbId, MediaType.MOVIE);
	const tRef = doc(trackingRef(userId), docId);
	const movieRef = doc(watchedMoviesRef(userId), String(tmdbId));
	const now = Timestamp.now();

	const batch = writeBatch(db);
	batch.set(tRef, {
		tmdbId,
		mediaType: MediaType.MOVIE,
		status: WatchStatus.COMPLETED,
		nextEpisode: null,
		nextEpisodeName: null,
		nextEpisodeAirDate: null,
		rewatchCount: 0,
		addedAt: now,
		lastWatchedAt: now,
		priorityDate: now,
		releaseDate: null,
		...(meta?.title ? { title: meta.title } : {}),
		...(meta?.posterPath ? { posterPath: meta.posterPath } : {}),
		...historyOnWatch(runtime || 0, 1, now),
	});
	batch.set(
		movieRef,
		{
			tmdbId,
			lastWatchedAt: now,
			runtime: runtime || 0,
			watchCount: increment(1),
		},
		{ merge: true },
	);
	batch.set(
		userRef(userId),
		{
			stats: {
				moviesWatched: increment(1),
				totalMinutes: increment(runtime || 0),
			},
		},
		{ merge: true },
	);
	await batch.commit();
	// New title → not cached yet → the history store fetches this one doc
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType: MediaType.MOVIE,
		watched: true,
		minutesDelta: runtime || 0,
		playsDelta: 1,
		status: WatchStatus.COMPLETED,
	});

	// Background: ensure catalog exists (its response feeds a background catalog fill)
	const addShow = callAddShowCF(tmdbId, MediaType.MOVIE).then(
		(res) => takeFacetDelta(userId, MediaType.MOVIE, res),
	);
	shareCatalogCreate(tmdbId, MediaType.MOVIE, addShow);
	trackFacetWrite(addShow);
	addShow.catch(() => {});
}

// --- Season batch mark (Cloud Function) ---

/** Up to this many episodes, a bulk mark is one client batch instead of the function */
const CLIENT_MARK_MAX = 50;

/**
 * Client-side markSeasonWatched for small batches: the same writes, minus the existence reads
 * (watchCount is an increment and fields merge, like markEpisodeWatched). Finish times are laid
 * back to back the same way, ending `endOffsetMs` before now.
 */
async function markEpisodesBatch(
	userId: string,
	tmdbId: number,
	seasonNumber: number,
	episodes: Array<{ episodeNumber: number; name: string; runtime: number }>,
	o: {
		nextEpisode: { season: number; episode: number } | null;
		isShowComplete: boolean;
		nextEpisodeName: string | null;
		nextEpisodeAirDate: string | null;
		skipTracking: boolean;
		status?: WatchStatus;
		incrementRewatch: boolean;
		rewatchCount?: number;
		endOffsetMs: number;
		packed: boolean;
	},
): Promise<void> {
	const now = Timestamp.now();
	const ordered = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
	const finished = staggerFinishTimes(
		ordered.map((ep) => ep.runtime),
		now.toMillis() - Math.max(0, o.endOffsetMs),
		o.packed,
	);
	const batch = writeBatch(db);
	let totalRuntime = 0;
	ordered.forEach((ep, k) => {
		totalRuntime += ep.runtime || 0;
		batch.set(
			doc(watchedEpisodesRef(userId), episodeDocId(tmdbId, seasonNumber, ep.episodeNumber)),
			{
				tmdbShowId: tmdbId,
				season: seasonNumber,
				episode: ep.episodeNumber,
				episodeTitle: ep.name,
				lastWatchedAt: Timestamp.fromMillis(finished[k]),
				runtime: ep.runtime || 0,
				watchCount: increment(1),
			},
			{ merge: true },
		);
	});
	batch.set(
		userRef(userId),
		{
			stats: {
				episodesWatched: increment(episodes.length),
				totalMinutes: increment(totalRuntime),
			},
		},
		{ merge: true },
	);

	const lastEp = ordered[ordered.length - 1].episodeNumber;
	const history = historyOnWatch(totalRuntime, episodes.length, now, {
		season: seasonNumber,
		episode: lastEp,
	});
	const trackingDoc = doc(trackingRef(userId), showDocId(tmdbId, MediaType.TV));
	if (o.skipTracking) {
		batch.set(trackingDoc, history, { merge: true });
	} else {
		// Next episode not aired yet → it sorts by its air date (same as the function)
		const airMs = o.nextEpisode && o.nextEpisodeAirDate ? Date.parse(o.nextEpisodeAirDate) : NaN;
		const trackingUpdate: Record<string, unknown> = {
			lastWatchedAt: now,
			priorityDate: airMs > now.toMillis() ? Timestamp.fromMillis(airMs) : now,
			nextEpisode: o.nextEpisode,
			nextEpisodeName: o.nextEpisodeName ?? null,
			nextEpisodeAirDate: o.nextEpisodeAirDate ?? null,
		};
		if (o.isShowComplete) trackingUpdate.status = WatchStatus.COMPLETED;
		if (o.status) trackingUpdate.status = o.status;
		if (typeof o.rewatchCount === "number") trackingUpdate.rewatchCount = o.rewatchCount;
		else if (o.incrementRewatch) trackingUpdate.rewatchCount = increment(1);
		batch.set(trackingDoc, { ...trackingUpdate, ...history }, { merge: true });
	}
	await batch.commit();
}

export async function markSeasonWatchedCF(
	userId: string,
	tmdbId: number,
	seasonNumber: number,
	episodes: Array<{ episodeNumber: number; name: string; runtime: number }>,
	nextEpisode: { season: number; episode: number } | null,
	isShowComplete: boolean,
	nextEpisodeName: string | null = null,
	nextEpisodeAirDate: string | null = null,
	opts: TrackingWriteOpts = {},
): Promise<void> {
	const BATCH_SIZE = 100;
	const {
		skipTracking = false,
		status,
		incrementRewatch = false,
		rewatchCount,
		endOffsetMs = 0,
		packed = false,
	} = opts;

	try {
		if (episodes.length <= CLIENT_MARK_MAX) {
			// A handful of episodes (Speedster backfill, carousel mark-through) → one client batch:
			// the function's cold start + round trip made a 2-episode mark take seconds while a
			// single mark (direct write) is instant
			await markEpisodesBatch(userId, tmdbId, seasonNumber, episodes, {
				nextEpisode,
				isShowComplete,
				nextEpisodeName,
				nextEpisodeAirDate,
				skipTracking,
				status,
				incrementRewatch,
				rewatchCount,
				endOffsetMs,
				packed,
			});
		} else if (episodes.length <= BATCH_SIZE) {
			await callCF(CloudFunction.MARK_SEASON_WATCHED, {
				tmdbId,
				seasonNumber,
				episodes,
				nextEpisode,
				nextEpisodeName,
				nextEpisodeAirDate,
				isShowComplete,
				// Rewatch status/count + "don't move the pointer" — same as the chunked path
				skipTracking,
				status,
				incrementRewatch,
				rewatchCount,
				endOffsetMs,
				packed,
			});
		} else {
			// Batch into chunks of 100 — only last chunk updates tracking doc. Chunks lay end to
			// end, the last ending where this whole batch should
			const chunks: (typeof episodes)[] = [];
			for (let i = 0; i < episodes.length; i += BATCH_SIZE) {
				chunks.push(episodes.slice(i, i + BATCH_SIZE));
			}
			const chunkOffsets = batchEndOffsets(
				chunks.map((c) => c.map((e) => e.runtime)),
				packed,
			);
			for (let c = 0; c < chunks.length; c++) {
				const chunk = chunks[c];
				const isLastChunk = c === chunks.length - 1;
				await callCF(CloudFunction.MARK_SEASON_WATCHED, {
					tmdbId,
					seasonNumber,
					episodes: chunk,
					nextEpisode: isLastChunk ? nextEpisode : null,
					nextEpisodeName: isLastChunk ? nextEpisodeName : null,
					nextEpisodeAirDate: isLastChunk ? nextEpisodeAirDate : null,
					isShowComplete: isLastChunk ? isShowComplete : false,
					skipTracking: isLastChunk ? skipTracking : true,
					status: isLastChunk ? status : undefined,
					incrementRewatch: isLastChunk ? incrementRewatch : false,
					rewatchCount: isLastChunk ? rewatchCount : undefined,
					endOffsetMs: endOffsetMs + chunkOffsets[c],
					packed,
				});
			}
		}
	} catch (err: any) {
		throw new Error(getCallableErrorMessage(err), { cause: err });
	}
	recordTrackedEpisodes(tmdbId, episodes.length);
	emitHistoryChange({
		userId,
		tmdbId,
		mediaType: MediaType.TV,
		watched: true,
		minutesDelta: episodes.reduce((sum, e) => sum + (e.runtime || 0), 0),
		playsDelta: episodes.length,
		lastEpisode: {
			season: seasonNumber,
			episode: Math.max(...episodes.map((e) => e.episodeNumber)),
		},
		...(skipTracking
			? {}
			: {
					nextEpisode,
					status: status ?? (isShowComplete ? WatchStatus.COMPLETED : undefined),
					...(typeof rewatchCount === "number"
						? { rewatchCount }
						: { rewatchDelta: incrementRewatch ? 1 : 0 }),
				}),
	});
}

// Keep backward-compatible aliases during transition
/** @deprecated Use addToTracking */
export const addToWatchlist = addToTracking as any;
/** @deprecated Use removeFromTracking */
export const removeFromWatchlist = removeFromTracking as any;

export {
	db,
	trackingRef,
	trackingRef as watchlistRef,
	watchedEpisodesRef,
	watchedMoviesRef,
	userRef,
};
