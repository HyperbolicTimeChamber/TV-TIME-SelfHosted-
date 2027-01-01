import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	getFirestore,
	collection,
	doc,
	getDocs,
	getDocsFromServer,
	onSnapshot,
	query,
	where,
	orderBy,
	limit,
	startAfter,
	documentId,
	Timestamp,
} from "@react-native-firebase/firestore";
import {
	ACTIVE_WATCH_STATUSES,
	CacheKey,
	DocChangeType,
	MediaType,
	TRACKING_TYPE_PAGE_SIZE,
	TRACKING_SYNC_OVERLAP_MS,
	TRACKING_UPDATED_AT,
	UserCollection,
} from "../enums";
import type { TrackingItem } from "../types";
import { todayStr } from "../utils";
import {
	applyTrackingChanges,
	chunk,
	latestUpdate,
	plainTimestamp,
	reviveTimestamps,
	type TimestampLike,
	type TrackingChange,
} from "../utils/trackingSync";
import { applyTypeChanges, docsBeyondPages, isActiveDoc, isTypeSetValid } from "../utils/typeSet";

/**
 * Tracking docs for the watchlist, delta-synced (one store for every useWatchlist instance).
 *
 * - The pages loaded so far are saved on the device and shown at once on launch. Pagination
 *   continues after the last saved doc; a page fetched once stays saved.
 * - A launch reads only what changed: docs with `updatedAt` past the last sync, and deletion log
 *   entries past it (deleted docs never match a query). Nothing changed → ~2 reads.
 * - Once a day the saved pages are fetched again in full, healing anything a write without the
 *   stamp (e.g. an old app build) left stale.
 *
 * The Home filter adds one set per type beside the pages (that type's active titles, wherever they
 * sort): queried once when a type is picked while pages are left, saved in its own chunks, then
 * kept current by the same changes as the pages. It's only good together with the sync point it was
 * brought up to; `extra` is what the sets hold that the pages don't.
 *
 * `updatedAt` is stamped on every tracking write (stampTrackingWrites on clients,
 * shared/trackingSync in Cloud Functions).
 */

export const TRACKING_PAGE_SIZE = 50;
const PERSIST_DELAY_MS = 500;

export type TrackingDoc = TrackingItem & { updatedAt?: TimestampLike | null };

export interface TrackingState {
	docs: TrackingDoc[];
	hasMore: boolean;
	/** Nothing to show yet (no saved pages, first fetch under way) */
	loading: boolean;
	loadingMore: boolean;
	/** The filter's titles the loaded pages don't hold (only types asked for this session) */
	extra: TrackingDoc[];
	typed: Partial<Record<MediaType, TypedState>>;
}

export interface TypedState {
	/** The type's set is here (fetched, or saved and still valid) */
	ready: boolean;
	loading: boolean;
	failed: boolean;
}

interface TypeSet {
	docs: TrackingDoc[];
	/** Sync point the docs have seen every change up to */
	syncedTo: TimestampLike | null;
	/** Day (todayStr) of its query; "" = due again */
	fetchDay: string;
	/** The pages' listener moved on past it (daily refetch): keep its old sync point */
	gapped: boolean;
	savedChunks: number;
}

interface SavedTypeSync {
	userId: string;
	syncedTo: { seconds: number; nanoseconds: number };
	fetchDay: string;
	chunkCount: number;
}

interface SavedSync {
	userId: string;
	lastSync: { seconds: number; nanoseconds: number } | null;
	pageCount: number;
	hasMore: boolean;
	/** Day (todayStr) of the last full fetch */
	fullSyncDay: string;
}

type Listener = (state: TrackingState) => void;

interface Store {
	uid: string;
	state: TrackingState;
	listeners: Set<Listener>;
	lastSync: TimestampLike | null;
	fullSyncDay: string;
	savedPages: number;
	started: Promise<void> | null;
	unsubscribe: (() => void) | null;
	persistTimer: ReturnType<typeof setTimeout> | null;
	/** Bumped on teardown — async work of an old run drops its result */
	run: number;
	sets: Partial<Record<MediaType, TypeSet>>;
	/** Types asked for this session: their docs show in `extra` */
	wanted: Set<MediaType>;
	/** Changes made while a type's query is out, applied to what it returns */
	buffers: Partial<Record<MediaType, TrackingChange<TrackingDoc>[]>>;
	/** Ids each type's set has held (see applyTypeChanges) */
	held: Set<string>;
}

let store: Store | null = null;

const makeTimestamp = (s: number, ns: number) => new Timestamp(s, ns);
const trackingCol = (uid: string) =>
	collection(doc(getFirestore(), "users", uid), UserCollection.TRACKING);
const deletionsCol = (uid: string) =>
	collection(doc(getFirestore(), "users", uid), UserCollection.TRACKING_DELETIONS);
const pageKey = (uid: string, i: number) => `${CacheKey.TRACKING_PAGE}${uid}_${i}`;
const typeKey = (uid: string, type: MediaType, i: number) =>
	`${CacheKey.TRACKING_TYPE_PAGE}${uid}_${type}_${i}`;
const typeSyncKey = (uid: string, type: MediaType) =>
	`${CacheKey.TRACKING_TYPE_SYNC}${uid}_${type}`;
const TYPES = [MediaType.TV, MediaType.MOVIE];

function emit(s: Store, patch: Partial<TrackingState>) {
	const next = { ...s.state, ...patch };
	const extra = docsBeyondPages(
		next.docs,
		[...s.wanted].map((type) => s.sets[type]?.docs ?? []),
	);
	// Same docs → same array, so nothing downstream takes it for a change
	const prev = s.state.extra;
	next.extra = extra.length === prev.length && extra.every((d, i) => d === prev[i]) ? prev : extra;
	s.state = next;
	for (const l of s.listeners) l(s.state);
}

function schedulePersist(s: Store) {
	if (s.persistTimer) clearTimeout(s.persistTimer);
	s.persistTimer = setTimeout(() => {
		s.persistTimer = null;
		const pages = chunk(s.state.docs, TRACKING_PAGE_SIZE);
		const values: Record<string, string> = {};
		pages.forEach((page, i) => (values[pageKey(s.uid, i)] = JSON.stringify(page)));
		const saved: SavedSync = {
			userId: s.uid,
			lastSync: s.lastSync ? plainTimestamp(s.lastSync) : null,
			pageCount: pages.length,
			hasMore: s.state.hasMore,
			fullSyncDay: s.fullSyncDay,
		};
		values[CacheKey.TRACKING_SYNC + s.uid] = JSON.stringify(saved);
		const stale = Array.from(
			{ length: Math.max(0, s.savedPages - pages.length) },
			(_, k) => pageKey(s.uid, pages.length + k),
		);
		// The type sets go in the same write as the sync point they're valid at
		for (const type of TYPES) {
			const set = s.sets[type];
			if (!set) continue;
			if (!set.gapped) set.syncedTo = s.lastSync;
			if (set.syncedTo) stale.push(...typeValues(s.uid, type, set, values));
		}
		s.savedPages = pages.length;
		AsyncStorage.setMany(values).catch(() => {});
		if (stale.length) AsyncStorage.removeMany(stale).catch(() => {});
	}, PERSIST_DELAY_MS);
}

/** A set's saved chunks + sync record into `values`; returns the chunk keys now unused. Only active
 *  titles are saved */
function typeValues(
	uid: string,
	type: MediaType,
	set: TypeSet,
	values: Record<string, string>,
): string[] {
	const chunks = chunk(set.docs.filter(isActiveDoc), TRACKING_PAGE_SIZE);
	chunks.forEach((docs, i) => (values[typeKey(uid, type, i)] = JSON.stringify(docs)));
	const sync: SavedTypeSync = {
		userId: uid,
		syncedTo: plainTimestamp(set.syncedTo!),
		fetchDay: set.fetchDay,
		chunkCount: chunks.length,
	};
	values[typeSyncKey(uid, type)] = JSON.stringify(sync);
	const unused = Array.from({ length: Math.max(0, set.savedChunks - chunks.length) }, (_, k) =>
		typeKey(uid, type, chunks.length + k),
	);
	set.savedChunks = chunks.length;
	return unused;
}

async function restoreType(uid: string, type: MediaType): Promise<TypeSet | null> {
	try {
		const raw = await AsyncStorage.getItem(typeSyncKey(uid, type));
		if (!raw) return null;
		const sync = JSON.parse(raw) as SavedTypeSync;
		if (sync.userId !== uid) return null;
		const keys = Array.from({ length: sync.chunkCount }, (_, i) => typeKey(uid, type, i));
		const rows = keys.length ? await AsyncStorage.getMany(keys) : {};
		const docs: TrackingDoc[] = [];
		for (const key of keys) {
			if (!rows[key]) return null;
			docs.push(...reviveTimestamps(JSON.parse(rows[key]!) as TrackingDoc[], makeTimestamp));
		}
		return {
			docs,
			syncedTo: makeTimestamp(sync.syncedTo.seconds, sync.syncedTo.nanoseconds),
			fetchDay: sync.fetchDay,
			gapped: false,
			savedChunks: sync.chunkCount,
		};
	} catch {
		return null;
	}
}

async function restore(uid: string): Promise<{ sync: SavedSync; docs: TrackingDoc[] } | null> {
	try {
		const raw = await AsyncStorage.getItem(CacheKey.TRACKING_SYNC + uid);
		if (!raw) return null;
		const sync = JSON.parse(raw) as SavedSync;
		if (sync.userId !== uid || sync.pageCount < 1) return null;
		const keys = Array.from({ length: sync.pageCount }, (_, i) => pageKey(uid, i));
		const rows = await AsyncStorage.getMany(keys);
		const docs: TrackingDoc[] = [];
		for (const key of keys) {
			// A missing page breaks the prefix — start over
			if (!rows[key]) return null;
			docs.push(...reviveTimestamps(JSON.parse(rows[key]!) as TrackingDoc[], makeTimestamp));
		}
		return { sync, docs };
	} catch {
		return null;
	}
}

/** The saved tracking pages without starting the sync — for code that runs with the app closed (alert scheduler) */
export async function readSavedTracking(uid: string): Promise<TrackingDoc[]> {
	return (await restore(uid))?.docs ?? [];
}

/**
 * Changes one doc in the saved pages: a mark made with the app closed (alert button). With the store running
 * there's nothing to do, its listener brings the change. `lastSync` stays, so the next launch still reads the doc
 */
export async function patchSavedTracking(uid: string, id: string, patch: Partial<TrackingDoc>): Promise<void> {
	if (store?.uid === uid && store.unsubscribe) return;
	for (const type of TYPES) await patchSavedType(uid, type, id, patch);
	const saved = await restore(uid);
	const index = saved?.docs.findIndex((d) => d.id === id) ?? -1;
	if (!saved || index < 0) return;
	const pageAt = Math.floor(index / TRACKING_PAGE_SIZE);
	const page = saved.docs
		.slice(pageAt * TRACKING_PAGE_SIZE, (pageAt + 1) * TRACKING_PAGE_SIZE)
		.map((d) => (d.id === id ? { ...d, ...patch } : d));
	await AsyncStorage.setItem(pageKey(uid, pageAt), JSON.stringify(page));
}

/** The same change in a saved type set (its sync point stays, as the pages' does) */
async function patchSavedType(
	uid: string,
	type: MediaType,
	id: string,
	patch: Partial<TrackingDoc>,
): Promise<void> {
	const set = await restoreType(uid, type);
	if (!set?.docs.some((d) => d.id === id)) return;
	set.docs = set.docs.map((d) => (d.id === id ? { ...d, ...patch } : d));
	const values: Record<string, string> = {};
	const unused = typeValues(uid, type, set, values);
	await AsyncStorage.setMany(values);
	if (unused.length) await AsyncStorage.removeMany(unused);
}

/** A tracking doc as the store keeps (and saves) it — without its facets (genres / keywords /
 *  countries / studios): only Watch History's filters read those (in its own query), and ~40
 *  keywords a title would bloat the saved pages */
const toDoc = (d: { id: string; data: () => unknown }) => {
	const {
		genres: _genres,
		keywords: _keywords,
		countries: _countries,
		studios: _studios,
		...data
	} = d.data() as Record<string, unknown>;
	return { id: d.id, ...data } as TrackingDoc;
};

/** One page in Firestore order, after `after` (the last doc already held) */
async function fetchPage(uid: string, after: TrackingDoc | null): Promise<TrackingDoc[]> {
	const q = after
		? query(
				trackingCol(uid),
				orderBy("priorityDate", "desc"),
				orderBy(documentId(), "desc"),
				startAfter(after.priorityDate, after.id),
				limit(TRACKING_PAGE_SIZE),
			)
		: query(
				trackingCol(uid),
				orderBy("priorityDate", "desc"),
				orderBy(documentId(), "desc"),
				limit(TRACKING_PAGE_SIZE),
			);
	const snap = await getDocs(q);
	return snap.docs.map(toDoc);
}

/** Newest stamp on the server (1 read) — a fresh start syncs from there, never the device clock */
async function newestStamp(uid: string): Promise<TimestampLike> {
	const snap = await getDocs(
		query(trackingCol(uid), orderBy(TRACKING_UPDATED_AT, "desc"), limit(1)),
	);
	const stamp = snap.docs[0]?.data()?.[TRACKING_UPDATED_AT] as TimestampLike | undefined;
	return stamp ?? makeTimestamp(0, 0);
}

/** The same changes to the type sets (and to queries still out). Returns whether a set changed */
function applyToSets(s: Store, changes: TrackingChange<TrackingDoc>[]): boolean {
	let changed = false;
	for (const type of TYPES) {
		s.buffers[type]?.push(...changes);
		const set = s.sets[type];
		if (!set) continue;
		const docs = applyTypeChanges(set.docs, changes, type, s.held);
		if (docs !== set.docs) {
			set.docs = docs;
			changed = true;
		}
	}
	return changed;
}

/** All of a type's active titles: equality filters only and paged by id, so no composite index */
export function typeQuery(uid: string, type: MediaType, after: string | null) {
	return query(
		trackingCol(uid),
		where("mediaType", "==", type),
		where("status", "in", [...ACTIVE_WATCH_STATUSES]),
		orderBy(documentId()),
		...(after ? [startAfter(after)] : []),
		limit(TRACKING_TYPE_PAGE_SIZE),
	);
}

async function fetchType(uid: string, type: MediaType): Promise<TrackingDoc[]> {
	const docs: TrackingDoc[] = [];
	let after: string | null = null;
	for (;;) {
		// From the server: a cached answer offline would pass for the whole set
		const snap: { docs: { id: string; data: () => unknown }[] } = await getDocsFromServer(
			typeQuery(uid, type, after),
		);
		docs.push(...snap.docs.map(toDoc));
		if (snap.docs.length < TRACKING_TYPE_PAGE_SIZE) return docs;
		after = snap.docs[snap.docs.length - 1].id;
	}
}

const emitTyped = (s: Store, type: MediaType, patch: Partial<TypedState>) =>
	emit(s, {
		typed: {
			...s.state.typed,
			[type]: { ready: !!s.sets[type], loading: false, failed: false, ...patch },
		},
	});

/**
 * A type was picked: show its set, and query it when pages are left and there's none from today. No
 * pages left → the pages have everything and nothing is read
 */
export async function requestTrackingType(uid: string, type: MediaType): Promise<void> {
	const s = store;
	if (!s || s.uid !== uid || s.state.loading) return;
	s.wanted.add(type);
	if (!s.state.hasMore || s.sets[type]?.fetchDay === todayStr()) {
		emitTyped(s, type, {});
		return;
	}
	if (s.buffers[type]) return;
	const buffer: TrackingChange<TrackingDoc>[] = [];
	s.buffers[type] = buffer;
	emitTyped(s, type, { loading: true });
	try {
		const fetched = await fetchType(uid, type);
		// Signed out meanwhile: nothing of it is kept
		if (store !== s || s.buffers[type] !== buffer) return;
		s.sets[type] = {
			docs: applyTypeChanges(fetched, buffer, type, s.held),
			syncedTo: s.lastSync,
			fetchDay: todayStr(),
			gapped: false,
			savedChunks: s.sets[type]?.savedChunks ?? 0,
		};
		delete s.buffers[type];
		emitTyped(s, type, {});
		schedulePersist(s);
	} catch (error) {
		console.error("Filter tracking query error:", error);
		if (store !== s || s.buffers[type] !== buffer) return;
		delete s.buffers[type];
		emitTyped(s, type, { failed: true });
	}
}

/** Sign-out / account deletion: the saved type sets go */
export async function clearTrackingTypes(uid: string): Promise<void> {
	const s = store;
	if (s?.uid === uid) {
		if (s.persistTimer) clearTimeout(s.persistTimer);
		s.sets = {};
		s.wanted.clear();
		s.buffers = {};
	}
	const keys: string[] = [];
	for (const type of TYPES) {
		const set = await restoreType(uid, type);
		for (let i = 0; i < (set?.savedChunks ?? 0); i++) keys.push(typeKey(uid, type, i));
		keys.push(typeSyncKey(uid, type));
	}
	await AsyncStorage.removeMany(keys).catch(() => {});
}

/** Live delta: changed docs + deletion log entries since `since` (minus a small overlap) */
function listen(s: Store, since: TimestampLike) {
	s.unsubscribe?.();
	const ms = since.seconds * 1000 + Math.floor(since.nanoseconds / 1e6);
	const from = Timestamp.fromMillis(Math.max(0, ms - TRACKING_SYNC_OVERLAP_MS));
	const apply = (changes: TrackingChange<TrackingDoc>[], stamps: TimestampLike[]) => {
		if (store !== s) return;
		s.lastSync = latestUpdate(
			s.lastSync,
			stamps.map((updatedAt) => ({ updatedAt })),
		);
		const docs = applyTrackingChanges(s.state.docs, changes, s.state.hasMore);
		const inSets = applyToSets(s, changes);
		if (docs !== s.state.docs || inSets) emit(s, { docs });
		schedulePersist(s);
	};
	const offDocs = onSnapshot(
		query(trackingCol(s.uid), where(TRACKING_UPDATED_AT, ">", from)),
		(snap: any) => {
			const changes: TrackingChange<TrackingDoc>[] = [];
			const stamps: TimestampLike[] = [];
			for (const c of snap.docChanges()) {
				// Removed from the result = deleted (the deletion log covers it) or a local pending
				// write — never treat it as a delete here
				if (c.type === DocChangeType.REMOVED) continue;
				const d = toDoc(c.doc);
				// Pending local write (no server time yet) → its confirmed copy follows
				if (!d.updatedAt) continue;
				changes.push({ kind: "upsert", doc: d });
				stamps.push(d.updatedAt);
			}
			apply(changes, stamps);
		},
		(err: unknown) => console.error("Tracking delta listener error:", err),
	);
	const offDeletes = onSnapshot(
		query(deletionsCol(s.uid), where(TRACKING_UPDATED_AT, ">", from)),
		(snap: any) => {
			const changes: TrackingChange<TrackingDoc>[] = [];
			const stamps: TimestampLike[] = [];
			for (const c of snap.docChanges()) {
				if (c.type === DocChangeType.REMOVED) continue;
				const at = c.doc.data()?.[TRACKING_UPDATED_AT] as TimestampLike | undefined;
				if (!at) continue;
				changes.push({ kind: "delete", id: c.doc.id, at });
				stamps.push(at);
			}
			apply(changes, stamps);
		},
		(err: unknown) => console.error("Tracking deletion listener error:", err),
	);
	s.unsubscribe = () => {
		offDocs();
		offDeletes();
	};
}

/** Full fetch of `pages` pages (fresh start, or the daily heal of the saved ones) */
async function fullFetch(s: Store, pages: number) {
	const run = s.run;
	// Sets from before this fetch: what changed between their sync point and its baseline is skipped
	const before = Object.values(s.sets);
	// Side by side: a change landing between the two is inside the listener's overlap (TRACKING_SYNC_OVERLAP_MS)
	const [baseline, first] = await Promise.all([newestStamp(s.uid), fetchPage(s.uid, null)]);
	const docs: TrackingDoc[] = [];
	let hasMore = true;
	for (let i = 0; i < pages && hasMore; i++) {
		const page = i === 0 ? first : await fetchPage(s.uid, docs[docs.length - 1] ?? null);
		docs.push(...page);
		hasMore = page.length >= TRACKING_PAGE_SIZE;
	}
	if (store !== s || s.run !== run) return;
	s.lastSync = latestUpdate(baseline, docs);
	s.fullSyncDay = todayStr();
	// Due again when used
	for (const set of before) {
		set.gapped = true;
		set.fetchDay = "";
	}
	emit(s, { docs, hasMore, loading: false });
	schedulePersist(s);
	if (s.listeners.size > 0) listen(s, s.lastSync!);
}

async function start(s: Store) {
	const saved = await restore(s.uid);
	if (store !== s) return;
	if (!saved) {
		await fullFetch(s, 1);
		return;
	}
	s.lastSync = saved.sync.lastSync
		? makeTimestamp(saved.sync.lastSync.seconds, saved.sync.lastSync.nanoseconds)
		: null;
	s.fullSyncDay = saved.sync.fullSyncDay;
	s.savedPages = saved.sync.pageCount;
	// Before the listener: its changes have to reach the sets too
	for (const type of TYPES) {
		const set = await restoreType(s.uid, type);
		if (!set) continue;
		if (isTypeSetValid(set.syncedTo, s.lastSync)) s.sets[type] = set;
		else AsyncStorage.removeItem(typeSyncKey(s.uid, type)).catch(() => {});
	}
	if (store !== s) return;
	emit(s, { docs: saved.docs, hasMore: saved.sync.hasMore, loading: false });
	if (saved.sync.fullSyncDay !== todayStr() || !s.lastSync) {
		// Once a day: the saved pages again in full (shown meanwhile). Failed (offline) → the
		// saved docs + the delta from their last sync; tomorrow's launch tries again
		try {
			await fullFetch(s, saved.sync.pageCount);
			return;
		} catch (err) {
			console.error("Tracking full fetch error:", err);
			if (store !== s || !s.lastSync) return;
		}
	}
	if (s.listeners.size > 0) listen(s, s.lastSync);
}

function ensureStore(uid: string): Store {
	if (store?.uid === uid) return store;
	if (store) teardown(store);
	store = {
		uid,
		state: { docs: [], hasMore: true, loading: true, loadingMore: false, extra: [], typed: {} },
		listeners: new Set(),
		lastSync: null,
		fullSyncDay: "",
		savedPages: 0,
		started: null,
		unsubscribe: null,
		persistTimer: null,
		run: 0,
		sets: {},
		wanted: new Set(),
		buffers: {},
		held: new Set(),
	};
	return store;
}

function teardown(s: Store) {
	s.run++;
	s.unsubscribe?.();
	s.unsubscribe = null;
}

/**
 * Subscribe to a user's tracking docs. The first subscriber starts the sync; the last one
 * leaving stops the listeners (docs stay in memory — the next subscriber resumes from them)
 */
export function subscribeTracking(uid: string, listener: Listener): () => void {
	const s = ensureStore(uid);
	s.listeners.add(listener);
	if (!s.started) {
		s.started = start(s).catch((err) => {
			console.error("Tracking sync start error:", err);
			if (store !== s) return;
			// The next subscriber tries again
			s.started = null;
			emit(s, { loading: false });
		});
	} else if (!s.unsubscribe && !s.state.loading && s.lastSync) {
		listen(s, s.lastSync);
	}
	listener(s.state);
	return () => {
		s.listeners.delete(listener);
		if (s.listeners.size === 0 && store === s) {
			s.unsubscribe?.();
			s.unsubscribe = null;
		}
	};
}

/** Next page after the last held doc; it stays saved from then on */
export async function loadMoreTracking(uid: string): Promise<void> {
	const s = store;
	if (!s || s.uid !== uid || s.state.loading || s.state.loadingMore || !s.state.hasMore) return;
	emit(s, { loadingMore: true });
	try {
		const page = await fetchPage(uid, s.state.docs[s.state.docs.length - 1] ?? null);
		if (store !== s) return;
		const hasMore = page.length >= TRACKING_PAGE_SIZE;
		// Past the old last doc: everything joins (a listener copy newer than the page's wins)
		const docs = applyTrackingChanges(
			s.state.docs,
			page.map((doc) => ({ kind: "upsert" as const, doc })),
			false,
		);
		emit(s, { docs, hasMore });
		schedulePersist(s);
	} catch (error) {
		console.error("Load more tracking error:", error);
	} finally {
		if (store === s) emit(s, { loadingMore: false });
	}
}

/** Card removed on this device — out of the saved docs now (its deletion entry confirms it) */
export function removeTrackingLocal(uid: string, tmdbId: number) {
	const s = store;
	if (!s || s.uid !== uid) return;
	const gone = [...s.state.docs, ...Object.values(s.sets).flatMap((set) => set.docs)]
		.filter((d) => d.tmdbId === tmdbId)
		.map((d) => ({ kind: "delete" as const, id: d.id }));
	const docs = s.state.docs.filter((d) => d.tmdbId !== tmdbId);
	const inSets = applyToSets(s, gone);
	if (docs.length === s.state.docs.length && !inSets) return;
	emit(s, { docs: docs.length === s.state.docs.length ? s.state.docs : docs });
	schedulePersist(s);
}

/** Card added on this device — in the saved docs now; the server's stamped copy replaces it */
export function upsertTrackingLocal(uid: string, item: TrackingDoc) {
	const s = store;
	if (!s || s.uid !== uid) return;
	const changes: TrackingChange<TrackingDoc>[] = [{ kind: "upsert", doc: item }];
	const docs = applyTrackingChanges(s.state.docs, changes, s.state.hasMore);
	const inSets = applyToSets(s, changes);
	if (docs === s.state.docs && !inSets) return;
	emit(s, { docs });
	schedulePersist(s);
}
