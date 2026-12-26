import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import {
	getFirestore,
	collection,
	doc,
	query,
	where,
	orderBy,
	limit,
	startAfter,
	getDocs,
	QueryDocumentSnapshot,
	type Timestamp,
} from "@react-native-firebase/firestore";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { CacheKey, HISTORY_PAGE, HISTORY_PAGE_WEB, HISTORY_SAVED_ROWS } from "../enums";
import {
	noteHistoryChange,
	useRestoredHistory,
	useSaveHistory,
	withLocalChanges,
	type HistoryPage,
} from "./watchedHistoryCache";
import { WatchedEpisode, QueryKey } from "../types";
import { historyRows } from "../utils/watchedHistory";

export const WATCHED_EPISODES_PAGE_SIZE =
	Platform.OS === "web" ? HISTORY_PAGE_WEB.episodes : HISTORY_PAGE.episodes;

interface WatchedEpisodesPage {
	episodes: WatchedEpisode[];
	lastDoc: QueryDocumentSnapshot | null;
}

export function useWatchedEpisodes(userId: string | undefined, tmdbShowId?: number) {
	const queryKey = [QueryKey.WATCHED_EPISODES, userId, tmdbShowId] as const;

	const queryClient = useQueryClient();
	// The all-titles history (Previously Watched) comes from the saved page all day; a title's
	// own history (its page) still fetches
	const allTitles = tmdbShowId === undefined;
	const restoredReady = useRestoredHistory(
		queryClient,
		queryKey,
		CacheKey.WATCHED_EPISODES_HISTORY,
		userId,
		allTitles,
		(page: HistoryPage<WatchedEpisode>) => ({ episodes: page.rows, lastDoc: page.lastDoc as QueryDocumentSnapshot | null }),
	);
	const {
		data,
		isLoading: loading,
		fetchNextPage,
		isFetchingNextPage: loadingMore,
		hasNextPage,
	} = useInfiniteQuery<WatchedEpisodesPage>({
		queryKey,
		queryFn: async ({ pageParam }) => {
			const db = getFirestore();
			const colRef = collection(doc(db, "users", userId!), "watchedEpisodes");

			const constraints: any[] = [orderBy("lastWatchedAt", "desc")];
			if (tmdbShowId !== undefined) {
				constraints.push(where("tmdbShowId", "==", tmdbShowId));
			}
			if (pageParam) {
				constraints.push(startAfter(pageParam));
			}
			constraints.push(limit(WATCHED_EPISODES_PAGE_SIZE));

			const startedAt = Date.now();
			const snapshot = await getDocs(query(colRef, ...constraints));

			const episodes = snapshot.docs.map((d) => ({
				id: d.id,
				...d.data(),
			})) as WatchedEpisode[];

			return {
				episodes:
					allTitles && !pageParam
						? withLocalChanges(CacheKey.WATCHED_EPISODES_HISTORY, userId!, episodes, startedAt)
						: episodes,
				// No older page → no cursor: marks may bring a short page up to a full one's length
				lastDoc:
					episodes.length >= WATCHED_EPISODES_PAGE_SIZE ? snapshot.docs[snapshot.docs.length - 1] : null,
			};
		},
		initialPageParam: null as QueryDocumentSnapshot | null,
		// The cursor alone says it: an unwatch leaves the last page a row short
		getNextPageParam: (lastPage) => lastPage.lastDoc ?? undefined,
		enabled: !!userId && restoredReady,
		// All titles: today's page is kept (marks update it locally); a new day's launch refetches
		staleTime: allTitles ? Infinity : 5 * 60 * 1000,
	});

	const loaded = useMemo(() => data && historyRows(data.pages.map((p) => p.episodes)), [data]);
	const episodes = loaded ?? [];
	useSaveHistory(CacheKey.WATCHED_EPISODES_HISTORY, userId, allTitles, loaded, !!hasNextPage, HISTORY_SAVED_ROWS.episodes);

	const loadMore = useCallback(() => {
		if (hasNextPage && !loadingMore) {
			fetchNextPage();
		}
	}, [hasNextPage, loadingMore, fetchNextPage]);

	return { episodes, loading, loadMore, loadingMore, hasMore: !!hasNextPage };
}

const sameEpisode = (a: WatchedEpisode, b: WatchedEpisode) =>
	a.tmdbShowId === b.tmdbShowId && a.season === b.season && a.episode === b.episode;
const watchedMs = (e: WatchedEpisode) => e.lastWatchedAt?.toMillis?.() ?? 0;

/** `rows` of all titles with `ep` watched: its row moved up with one more watch, else a new one (`fresh`) */
function insertRow(rows: WatchedEpisode[], ep: WatchedEpisode, fresh: WatchedEpisode): WatchedEpisode[] {
	if (!rows.some((e) => sameEpisode(e, ep))) return [fresh, ...rows];
	return rows.map((e) =>
		sameEpisode(e, ep) ? { ...e, watchCount: (e.watchCount || 0) + 1, lastWatchedAt: ep.lastWatchedAt } : e,
	);
}

/** Insert a watched episode into the query cache (no Firestore refetch). Returns the undo, for a failed write:
 *  only this episode's row goes back, marks made meanwhile stay */
export function insertWatchedEpisodeCache(
	queryClient: { setQueryData: (key: any, updater: any) => void; getQueryData?: (key: any) => any },
	userId: string,
	ep: WatchedEpisode,
): () => void {
	const allKey = [QueryKey.WATCHED_EPISODES, userId, undefined];
	const showKey = [QueryKey.WATCHED_EPISODES, userId, ep.tmdbShowId];
	// The show's full list (if loaded) knows the episode's real count — a row added to the
	// paged list (episode watched long ago, not on a loaded page) must carry that + 1, not the
	// caller's guess: a rewatch mark added it at 1, and the watch count sheet then took 1 → 0
	// as "unwatched" and deleted a record that still had watches
	const showList = queryClient.getQueryData?.(showKey);
	const known = Array.isArray(showList)
		? (showList as WatchedEpisode[]).find((e) => e.season === ep.season && e.episode === ep.episode)
		: undefined;
	const rowBefore = (queryClient.getQueryData?.(allKey)?.pages as { episodes: WatchedEpisode[] }[] | undefined)
		?.flatMap((p) => p.episodes)
		.find((e) => sameEpisode(e, ep));
	// Its first watch stays its own (the caller's is the mark's "now"): an unwatch back to it
	// returns the row to that watch's place
	const fresh: WatchedEpisode = {
		...ep,
		watchCount: known ? (known.watchCount || 0) + 1 : ep.watchCount,
		...(known?.watchedAt ? { watchedAt: known.watchedAt } : {}),
	};
	// A load under way may land without this watch, or with it (its row is then as new as the mark)
	const forget = noteHistoryChange<WatchedEpisode>(CacheKey.WATCHED_EPISODES_HISTORY, userId, (rows) =>
		rows.some((e) => sameEpisode(e, ep) && watchedMs(e) >= watchedMs(ep)) ? rows : insertRow(rows, ep, fresh),
	);
	// Update paginated "all episodes" cache. Not loaded yet → left alone: a page seeded with this one row stood
	// for the whole history until the load replaced it (and the list drew itself around it)
	queryClient.setQueryData(allKey, (old: any) => {
		if (!old?.pages) return old;
		const on = old.pages.findIndex((p: any) => p.episodes.some((e: WatchedEpisode) => sameEpisode(e, ep)));
		const at = Math.max(0, on);
		return {
			...old,
			pages: old.pages.map((p: any, i: number) => (i === at ? { ...p, episodes: insertRow(p.episodes, ep, fresh) } : p)),
		};
	});
	// Update show-specific flat cache (used by useShowWatchedEpisodes)
	queryClient.setQueryData(showKey, (old: any) => {
		// Not loaded yet → leave empty so detail screen fetches the full list
		// (seeding [ep] would hide every other watched episode)
		if (!Array.isArray(old)) return old;
		return insertRow(old, ep, ep);
	});

	return () => {
		forget();
		const undo = (rows: WatchedEpisode[], before: WatchedEpisode | undefined) =>
			rows.flatMap((e) => (sameEpisode(e, ep) && watchedMs(e) === watchedMs(ep) ? (before ? [before] : []) : [e]));
		queryClient.setQueryData(allKey, (old: any) =>
			old?.pages
				? { ...old, pages: old.pages.map((p: any) => ({ ...p, episodes: undo(p.episodes, rowBefore) })) }
				: old,
		);
		queryClient.setQueryData(showKey, (old: any) => (Array.isArray(old) ? undo(old, known) : old));
	};
}

/** Lists an episode's stored record in Previously Watched, if it isn't there and belongs on a loaded page (one older
 *  than them stays for the scroll that reaches it: a lone older row would hide the gap before it) */
export function showWatchedEpisodeRow(
	queryClient: { setQueryData: (key: any, updater: any) => void },
	userId: string,
	record: WatchedEpisode,
) {
	queryClient.setQueryData([QueryKey.WATCHED_EPISODES, userId, undefined], (old: any) => {
		if (!old?.pages?.length) return old;
		const rows: WatchedEpisode[] = old.pages.flatMap((p: any) => p.episodes);
		if (rows.some((e) => sameEpisode(e, record))) return old;
		const last = old.pages[old.pages.length - 1];
		if (last.lastDoc && !rows.some((e) => watchedMs(e) < watchedMs(record))) return old;
		return {
			...old,
			pages: [{ ...old.pages[0], episodes: [record, ...old.pages[0].episodes] }, ...old.pages.slice(1)],
		};
	});
}

/** Remove or decrement a watched episode in the query cache. */
export function removeWatchedEpisodeCache(
	queryClient: { setQueryData: (key: any, updater: any) => void },
	userId: string,
	tmdbShowId: number,
	season: number,
	episode: number,
	decrement?: boolean,
) {
	if (!decrement) {
		const now = Date.now();
		noteHistoryChange<WatchedEpisode>(CacheKey.WATCHED_EPISODES_HISTORY, userId, (rows) =>
			rows.filter(
				(e) => !(e.tmdbShowId === tmdbShowId && e.season === season && e.episode === episode && watchedMs(e) <= now),
			),
		);
	}
	queryClient.setQueryData([QueryKey.WATCHED_EPISODES, userId, undefined], (old: any) => {
		if (!old?.pages) return old;
		return {
			...old,
			pages: old.pages.map((page: any) => ({
				...page,
				episodes: decrement
					? page.episodes.map((ep: WatchedEpisode) =>
							ep.tmdbShowId === tmdbShowId && ep.season === season && ep.episode === episode
								? { ...ep, watchCount: (ep.watchCount || 1) - 1 }
								: ep,
						)
					: page.episodes.filter(
							(ep: WatchedEpisode) =>
								!(ep.tmdbShowId === tmdbShowId && ep.season === season && ep.episode === episode),
						),
			})),
		};
	});
	// Also update show-specific flat cache (used by useShowWatchedEpisodes)
	queryClient.setQueryData([QueryKey.WATCHED_EPISODES, userId, tmdbShowId], (old: any) => {
		if (!Array.isArray(old)) return old;
		return decrement
			? old.map((ep: WatchedEpisode) =>
					ep.season === season && ep.episode === episode
						? { ...ep, watchCount: (ep.watchCount || 1) - 1 }
						: ep,
				)
			: old.filter((ep: WatchedEpisode) => !(ep.season === season && ep.episode === episode));
	});
}

/**
 * Set absolute watch counts ("season_episode" → n; 0 removes the row) in both cached lists —
 * the paged list the watchlist's rows read and the show's flat list. Absolute, not ±1: a list
 * that drifted (marks from elsewhere) is corrected instead of carrying the drift forward.
 */
export function setWatchedEpisodeCountsCache(
	queryClient: { setQueryData: (key: any, updater: any) => void },
	userId: string,
	tmdbShowId: number,
	counts: Map<string, number>,
	/** Watched again just now → these rows also take this lastWatchedAt (move to the top) */
	watchedAt?: Timestamp,
) {
	const apply = (eps: WatchedEpisode[], ofShow: (ep: WatchedEpisode) => boolean) =>
		eps.flatMap((ep) => {
			const n = ofShow(ep) ? counts.get(`${ep.season}_${ep.episode}`) : undefined;
			if (n === undefined) return [ep];
			if (n <= 0) return [];
			return [{ ...ep, watchCount: n, ...(watchedAt ? { lastWatchedAt: watchedAt } : {}) }];
		});
	noteHistoryChange<WatchedEpisode>(CacheKey.WATCHED_EPISODES_HISTORY, userId, (rows) =>
		apply(rows, (ep) => ep.tmdbShowId === tmdbShowId),
	);
	queryClient.setQueryData([QueryKey.WATCHED_EPISODES, userId, undefined], (old: any) => {
		if (!old?.pages) return old;
		return {
			...old,
			pages: old.pages.map((page: any) => ({
				...page,
				episodes: apply(page.episodes, (ep) => ep.tmdbShowId === tmdbShowId),
			})),
		};
	});
	queryClient.setQueryData([QueryKey.WATCHED_EPISODES, userId, tmdbShowId], (old: any) =>
		Array.isArray(old) ? apply(old, () => true) : old,
	);
}
