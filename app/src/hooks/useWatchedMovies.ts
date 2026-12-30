import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import {
	getFirestore,
	collection,
	doc,
	query,
	orderBy,
	limit,
	startAfter,
	getDocs,
	QueryDocumentSnapshot,
} from "@react-native-firebase/firestore";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
	CacheKey,
	HISTORY_CLOCK_SKEW_MS,
	HISTORY_PAGE,
	HISTORY_PAGE_WEB,
	HISTORY_SAVED_ROWS,
} from "../enums";
import {
	noteHistoryChange,
	useRestoredHistory,
	useSaveHistory,
	withLocalChanges,
	type HistoryPage,
} from "./watchedHistoryCache";
import { WatchedMovie, QueryKey } from "../types";
import { historyRows } from "../utils/watchedHistory";

export const WATCHED_MOVIES_PAGE_SIZE =
	Platform.OS === "web" ? HISTORY_PAGE_WEB.movies : HISTORY_PAGE.movies;

interface WatchedMoviesPage {
	movies: WatchedMovie[];
	lastDoc: QueryDocumentSnapshot | null;
}

export function useWatchedMovies(userId?: string) {
	const queryKey = [QueryKey.WATCHED_MOVIES, userId] as const;

	const queryClient = useQueryClient();
	// Previously Watched's movie history: from the saved page all day
	const restoredReady = useRestoredHistory(
		queryClient,
		queryKey,
		CacheKey.WATCHED_MOVIES_HISTORY,
		userId,
		true,
		(page: HistoryPage<WatchedMovie>) => ({ movies: page.rows, lastDoc: page.lastDoc as QueryDocumentSnapshot | null }),
	);
	const {
		data,
		isLoading: loading,
		fetchNextPage,
		isFetchingNextPage: loadingMore,
		hasNextPage,
	} = useInfiniteQuery<WatchedMoviesPage>({
		queryKey,
		queryFn: async ({ pageParam }) => {
			const db = getFirestore();
			const colRef = collection(doc(db, "users", userId!), "watchedMovies");

			const constraints: any[] = [orderBy("lastWatchedAt", "desc")];
			if (pageParam) {
				constraints.push(startAfter(pageParam));
			}
			constraints.push(limit(WATCHED_MOVIES_PAGE_SIZE));

			const startedAt = Date.now();
			const snapshot = await getDocs(query(colRef, ...constraints));

			const movies = snapshot.docs.map((d) => ({
				id: d.id,
				...d.data(),
			})) as WatchedMovie[];

			return {
				movies: pageParam
					? movies
					: withLocalChanges(CacheKey.WATCHED_MOVIES_HISTORY, userId!, movies, startedAt),
				// No older page → no cursor (see useWatchedEpisodes)
				lastDoc: movies.length >= WATCHED_MOVIES_PAGE_SIZE ? snapshot.docs[snapshot.docs.length - 1] : null,
			};
		},
		initialPageParam: null as QueryDocumentSnapshot | null,
		// The cursor alone says it: an unwatch leaves the last page a row short
		getNextPageParam: (lastPage) => lastPage.lastDoc ?? undefined,
		enabled: !!userId && restoredReady,
		// Today's page is kept (marks update it locally); a new day's launch refetches
		staleTime: Infinity,
	});

	const loaded = useMemo(() => data && historyRows(data.pages.map((p) => p.movies)), [data]);
	const movies = loaded ?? [];
	useSaveHistory(CacheKey.WATCHED_MOVIES_HISTORY, userId, true, loaded, !!hasNextPage, HISTORY_SAVED_ROWS.movies);

	const loadMore = useCallback(() => {
		if (hasNextPage && !loadingMore) {
			fetchNextPage();
		}
	}, [hasNextPage, loadingMore, fetchNextPage]);

	return { movies, loading, loadMore, loadingMore, hasMore: !!hasNextPage };
}

const watchedMs = (m: WatchedMovie) => m.lastWatchedAt?.toMillis?.() ?? 0;

function insertRow(rows: WatchedMovie[], movie: WatchedMovie): WatchedMovie[] {
	if (!rows.some((m) => m.tmdbId === movie.tmdbId)) return [movie, ...rows];
	return rows.map((m) =>
		m.tmdbId === movie.tmdbId
			? { ...m, watchCount: (m.watchCount || 0) + 1, lastWatchedAt: movie.lastWatchedAt }
			: m,
	);
}

/** Set a listed movie's watch count in the query cache (0 = its row goes); a movie not listed stays out */
export function setWatchedMovieCount(
	queryClient: { setQueryData: (key: any, updater: any) => void },
	userId: string,
	tmdbId: number,
	watchCount: number,
	lastWatchedAt?: WatchedMovie["lastWatchedAt"],
) {
	const patch = lastWatchedAt === undefined ? { watchCount } : { watchCount, lastWatchedAt };
	queryClient.setQueryData([QueryKey.WATCHED_MOVIES, userId], (old: any) => {
		if (!old?.pages) return old;
		return {
			...old,
			pages: old.pages.map((p: any) => ({
				...p,
				movies: p.movies.flatMap((m: WatchedMovie) =>
					m.tmdbId !== tmdbId ? [m] : watchCount > 0 ? [{ ...m, ...patch }] : [],
				),
			})),
		};
	});
}

/** Insert or update a watched movie in the query cache (no Firestore refetch). Returns the undo, for a failed
 *  write. Not loaded yet → left to the load (see insertWatchedEpisodeCache) */
export function insertWatchedMovieCache(
	queryClient: { setQueryData: (key: any, updater: any) => void; getQueryData?: (key: any) => any },
	userId: string,
	movie: WatchedMovie,
): () => void {
	const key = [QueryKey.WATCHED_MOVIES, userId];
	const before = (queryClient.getQueryData?.(key)?.pages as WatchedMoviesPage[] | undefined)
		?.flatMap((p) => p.movies)
		.find((m) => m.tmdbId === movie.tmdbId);
	// Movie watches are stamped by the server: its clock may run a little behind the device's
	const forget = noteHistoryChange<WatchedMovie>(CacheKey.WATCHED_MOVIES_HISTORY, userId, (rows) =>
		rows.some((m) => m.tmdbId === movie.tmdbId && watchedMs(m) >= watchedMs(movie) - HISTORY_CLOCK_SKEW_MS)
			? rows
			: insertRow(rows, movie),
	);
	queryClient.setQueryData(key, (old: any) => {
		if (!old?.pages) return old;
		const at = Math.max(
			0,
			old.pages.findIndex((p: any) => p.movies.some((m: WatchedMovie) => m.tmdbId === movie.tmdbId)),
		);
		return {
			...old,
			pages: old.pages.map((p: any, i: number) => (i === at ? { ...p, movies: insertRow(p.movies, movie) } : p)),
		};
	});
	return () => {
		forget();
		queryClient.setQueryData(key, (old: any) =>
			old?.pages
				? {
						...old,
						pages: old.pages.map((p: any) => ({
							...p,
							movies: p.movies.flatMap((m: WatchedMovie) =>
								m.tmdbId === movie.tmdbId && watchedMs(m) === watchedMs(movie) ? (before ? [before] : []) : [m],
							),
						})),
					}
				: old,
		);
	};
}
