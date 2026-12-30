import { ACTIVE_WATCH_STATUSES, MediaType, type WatchStatus } from "../enums";
import {
	applyTrackingChanges,
	compareTimestamps,
	type SyncDoc,
	type TimestampLike,
	type TrackingChange,
} from "./trackingSync";

/**
 * One type's active titles, for the Home filter: what the paged tracking docs may not have reached
 * yet. Kept current by the same changes as the pages (hooks/trackingStore)
 */
export type TypedDoc = SyncDoc & { mediaType?: MediaType | string; status?: WatchStatus | string };

const typeOf = (doc: TypedDoc) =>
	doc.mediaType === MediaType.MOVIE ? MediaType.MOVIE : MediaType.TV;

export const isActiveDoc = (doc: TypedDoc) =>
	ACTIVE_WATCH_STATUSES.includes(doc.status as WatchStatus);

/**
 * Applies tracking changes to one type's set. A title joins when it's active; one held since
 * (`held`) stays whatever its status, so it reads like a title on a loaded page (rewatch floor,
 * an unwatch bringing it back). Returns the same array when nothing changed
 */
export function applyTypeChanges<T extends TypedDoc>(
	docs: T[],
	changes: TrackingChange<T>[],
	type: MediaType,
	held: Set<string>,
): T[] {
	for (const doc of docs) held.add(doc.id);
	const relevant = changes.filter(
		(change) =>
			change.kind === "delete" ||
			(typeOf(change.doc) === type && (isActiveDoc(change.doc) || held.has(change.doc.id))),
	);
	const next = applyTrackingChanges(docs, relevant, false);
	for (const doc of next) held.add(doc.id);
	return next;
}

/** A saved set is only good when it saw everything up to where the pages' listener starts */
export function isTypeSetValid(
	syncedTo: TimestampLike | null | undefined,
	lastSync: TimestampLike | null | undefined,
): boolean {
	return !!syncedTo && !!lastSync && compareTimestamps(syncedTo, lastSync) >= 0;
}

/** The sets' docs the pages don't hold: a page's copy of a title is the one used */
export function docsBeyondPages<T extends SyncDoc>(pages: T[], sets: readonly T[][]): T[] {
	if (sets.every((set) => set.length === 0)) return [];
	const seen = new Set(pages.map((d) => d.id));
	const out: T[] = [];
	for (const set of sets) {
		for (const doc of set) {
			if (seen.has(doc.id)) continue;
			seen.add(doc.id);
			out.push(doc);
		}
	}
	return out;
}
