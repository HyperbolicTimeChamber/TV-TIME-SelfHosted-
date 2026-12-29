import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Timestamp } from "@react-native-firebase/firestore";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { CacheKey, HISTORY_CHANGE_KEEP_MS, HISTORY_WRITE_LEAD_MS } from "../enums";
import { todayStr } from "../utils/todayStr";
import { reviveTimestamps } from "../utils/trackingSync";

/**
 * Previously Watched history (all titles) is fetched once a day: its newest rows are saved per
 * user and restored on launch, so a cold start reads no history docs. Marks and unwatches change
 * it through the query cache (insert / remove helpers), and the hook saves every change. The
 * first launch of a new day fetches page one again (picks up other devices' history).
 *
 * More rows are saved than one fetch returns (HISTORY_SAVED_ROWS), so scrolling back over them reads nothing. The list
 * still opens on what a fresh fetch would show (utils/watchedHistory coldStartHistory): the rest waits above it
 */
interface SavedHistory<Row> {
	userId: string;
	day: string;
	rows: Row[];
	hasMore: boolean;
}

/** One loaded history page: its rows + the cursor for the next (a doc, or the last row's time) */
export interface HistoryPage<Row> {
	rows: Row[];
	lastDoc: unknown;
}

type Timed = { lastWatchedAt?: { seconds: number; nanoseconds: number; toMillis?: () => number } | null };

/** A mark / unwatch made on this device. `apply` must be safe on rows that already have it */
interface LocalChange {
	at: number;
	apply: (rows: any[]) => any[];
}
const localChanges = new Map<string, LocalChange[]>();

/**
 * Keeps a change for the history loads around it: page one read before the change was written came back without
 * it and replaced the list, so a show marked while the day's first load was still running vanished from
 * Previously Watched until the next day. Returns the undo (the write failed)
 */
export function noteHistoryChange<Row>(cacheKey: CacheKey, userId: string, apply: (rows: Row[]) => Row[]): () => void {
	const id = `${cacheKey}${userId}`;
	const now = Date.now();
	const change: LocalChange = { at: now, apply };
	localChanges.set(id, [...(localChanges.get(id) ?? []).filter((c) => now - c.at < HISTORY_CHANGE_KEEP_MS), change]);
	return () => {
		localChanges.set(id, (localChanges.get(id) ?? []).filter((c) => c !== change));
	};
}

/** Page one, with the changes a load begun at `startedAt` may have missed */
export function withLocalChanges<Row>(cacheKey: CacheKey, userId: string, rows: Row[], startedAt: number): Row[] {
	return (localChanges.get(`${cacheKey}${userId}`) ?? [])
		.filter((c) => c.at >= startedAt - HISTORY_WRITE_LEAD_MS)
		.reduce<Row[]>((list, c) => c.apply(list), rows);
}

/** Stops a load of older pages before a local change. Awaited: the cancel puts the list back as it was when the
 *  load began a moment later, which took a row inserted meanwhile out again. A first load goes on (withLocalChanges) */
export async function stopHistoryLoad(queryClient: QueryClient, queryKey: readonly unknown[]): Promise<void> {
	if (queryClient.getQueryData(queryKey)) await queryClient.cancelQueries({ queryKey, exact: true });
}

const millis = (row: Timed) => row.lastWatchedAt?.toMillis?.() ?? 0;
const makeTimestamp = (s: number, ns: number) => new Timestamp(s, ns);
/** History queries restored this session (one AsyncStorage read each, whatever mounts them) */
const restored = new Set<string>();

/**
 * Restore the saved first page into the query cache before the query may run.
 * Returns whether the query can start (false while the saved page is being read)
 */
export function useRestoredHistory<Row extends Timed, Page>(
	queryClient: QueryClient,
	queryKey: readonly unknown[],
	cacheKey: CacheKey,
	userId: string | undefined,
	enabled: boolean,
	toPage: (page: HistoryPage<Row>) => Page,
): boolean {
	const id = `${cacheKey}${userId}`;
	const [ready, setReady] = useState(() => !enabled || !userId || restored.has(id));
	useEffect(() => {
		if (!enabled || !userId || restored.has(id)) {
			setReady(true);
			return;
		}
		let alive = true;
		const startedAt = Date.now();
		AsyncStorage.getItem(id)
			.then((raw) => {
				if (!raw || queryClient.getQueryData(queryKey)) return;
				const saved = JSON.parse(raw) as SavedHistory<Row>;
				if (saved.userId !== userId || saved.day !== todayStr()) return;
				const rows = reviveTimestamps(saved.rows, makeTimestamp);
				const last = rows[rows.length - 1];
				const page = toPage({
					rows: withLocalChanges(cacheKey, userId, rows, startedAt),
					lastDoc: saved.hasMore && last ? last.lastWatchedAt : null,
				});
				queryClient.setQueryData<InfiniteData<Page>>(queryKey, { pages: [page], pageParams: [null] });
			})
			.catch(() => {})
			.finally(() => {
				restored.add(id);
				if (alive) setReady(true);
			});
		return () => {
			alive = false;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps -- queryKey / toPage: per key, read once
	}, [id, enabled, userId]);
	return ready;
}

/** Save the newest `maxRows` rows with today's date */
export function useSaveHistory<Row extends Timed>(
	cacheKey: CacheKey,
	userId: string | undefined,
	enabled: boolean,
	rows: Row[] | undefined,
	hasNextPage: boolean,
	maxRows: number,
) {
	useEffect(() => {
		if (!enabled || !userId || !rows) return;
		const newest = [...rows].sort((a, b) => millis(b) - millis(a));
		const saved: SavedHistory<Row> = {
			userId,
			day: todayStr(),
			// Timestamps serialise as { seconds, nanoseconds } (+ type) — revived on restore
			rows: newest.slice(0, maxRows),
			hasMore: hasNextPage || newest.length > maxRows,
		};
		AsyncStorage.setItem(`${cacheKey}${userId}`, JSON.stringify(saved)).catch(() => {});
	}, [cacheKey, userId, enabled, rows, hasNextPage, maxRows]);
}
