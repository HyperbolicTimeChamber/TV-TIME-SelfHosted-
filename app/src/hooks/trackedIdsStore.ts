import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	getFirestore,
	collection,
	doc,
	getDocs,
	query,
	where,
	Timestamp,
} from "@react-native-firebase/firestore";
import {
	CacheKey,
	TRACKED_IDS_FULL_MS,
	TRACKING_SYNC_OVERLAP_MS,
	TRACKING_UPDATED_AT,
	UserCollection,
} from "../enums";
import { latestUpdate, plainTimestamp, type TimestampLike } from "../utils/trackingSync";

/**
 * Doc ids of every tracked title, saved on the device. A load reads only the tracking docs written
 * and the deletions logged since the saved copy (nothing changed → ~2 reads), not the whole
 * collection (one read per title).
 */
interface SavedIds {
	ids: string[];
	/** Newest server stamp seen — never the device clock */
	lastSync: { seconds: number; nanoseconds: number };
	/** Device time (ms) of the last full read */
	fullAt: number;
}

interface Snap {
	docs: { id: string; data: () => unknown }[];
	metadata?: { fromCache?: boolean };
}

const storageKey = (uid: string) => CacheKey.TRACKED_IDS + uid;
const col = (uid: string, name: UserCollection) =>
	collection(doc(getFirestore(), "users", uid), name);
const stampOf = (d: { data: () => unknown }) => ({
	updatedAt: (d.data() as Record<string, unknown> | undefined)?.[TRACKING_UPDATED_AT] as
		| TimestampLike
		| undefined,
});

async function restore(uid: string): Promise<SavedIds | null> {
	try {
		const raw = await AsyncStorage.getItem(storageKey(uid));
		const saved = raw ? (JSON.parse(raw) as SavedIds) : null;
		if (!Array.isArray(saved?.ids) || !saved.lastSync) return null;
		const age = Date.now() - saved.fullAt;
		// Negative: the device clock went back — its age can't be trusted
		return age >= 0 && age < TRACKED_IDS_FULL_MS ? saved : null;
	} catch {
		return null;
	}
}

function save(uid: string, ids: Set<string>, lastSync: TimestampLike | null, fullAt: number) {
	// No stamp to continue from (nothing tracked yet) → the next load is a full, tiny read
	if (!lastSync) return;
	const saved: SavedIds = { ids: [...ids], lastSync: plainTimestamp(lastSync), fullAt };
	AsyncStorage.setItem(storageKey(uid), JSON.stringify(saved)).catch(() => {});
}

/** Doc ids (tv_1, movie_2) of every tracked title */
export async function loadTrackedDocIds(uid: string): Promise<Set<string>> {
	const saved = await restore(uid);
	if (!saved) {
		const all = (await getDocs(col(uid, UserCollection.TRACKING))) as unknown as Snap;
		const ids = new Set(all.docs.map((d) => d.id));
		// Offline, Firestore answers with whatever it has: fine to show, wrong to keep
		if (!all.metadata?.fromCache) {
			save(uid, ids, latestUpdate(null, all.docs.map(stampOf)), Date.now());
		}
		return ids;
	}
	const ms = saved.lastSync.seconds * 1000 + Math.floor(saved.lastSync.nanoseconds / 1e6);
	const since = Timestamp.fromMillis(Math.max(0, ms - TRACKING_SYNC_OVERLAP_MS));
	const changedSince = (name: UserCollection) =>
		getDocs(
			query(col(uid, name), where(TRACKING_UPDATED_AT, ">", since)),
		) as unknown as Promise<Snap>;
	const [written, deleted] = await Promise.all([
		changedSince(UserCollection.TRACKING),
		changedSince(UserCollection.TRACKING_DELETIONS),
	]);
	const ids = new Set(saved.ids);
	// Deletions first: a title removed and added again is in both, and its doc is there
	for (const d of deleted.docs) ids.delete(d.id);
	for (const d of written.docs) ids.add(d.id);
	if (!written.metadata?.fromCache && !deleted.metadata?.fromCache) {
		save(
			uid,
			ids,
			latestUpdate(saved.lastSync, [...written.docs, ...deleted.docs].map(stampOf)),
			saved.fullAt,
		);
	}
	return ids;
}
