import { useCallback, useEffect, useMemo } from "react";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { discoverUpcoming } from "../services/tmdb";
import { useAuthStore } from "../stores";
import {
	MediaFilter,
	MediaType,
	QueryKey,
	UPCOMING_CACHE_MS,
	UPCOMING_FILL_ITEMS,
	UPCOMING_MAX_WINDOWS,
	UPCOMING_STALE_MS,
} from "../enums";
import { addDays } from "../utils/calendarGrid";
import { todayStr } from "../utils/todayStr";
import {
	mergeReleases,
	toRelease,
	upcomingWindow,
	type UpcomingPage,
	type UpcomingRelease,
} from "../utils/upcomingReleases";
import { useUserRegion } from "./useWatchProviders";

const NONE: UpcomingRelease[] = [];

/** Movies and shows out in one window of days. One of the two failing still shows the other */
async function fetchWindow(apiKey: string, region: string, start: string): Promise<UpcomingPage> {
	const window = upcomingWindow(start);
	const types = [MediaType.MOVIE, MediaType.TV];
	const answers = await Promise.allSettled(
		types.map((type) => discoverUpcoming(apiKey, type, region, window.start, window.end)),
	);
	if (answers.every((a) => a.status === "rejected"))
		throw (answers[0] as PromiseRejectedResult).reason;
	const items = answers.flatMap((answer, i) =>
		answer.status === "fulfilled"
			? answer.value.flatMap((raw) => toRelease(raw, types[i], window) ?? [])
			: [],
	);
	return { end: window.end, items };
}

/**
 * Search → Upcoming (app + web): titles not out yet, a window of days per page. Saved on the device like
 * Trending, so the key holds no date: a saved list still shows the next day, without what has come out since
 */
export function useUpcomingReleases(enabled: boolean, filter: MediaFilter) {
	const apiKey = useAuthStore((s) => s.appTmdbApiKey);
	const { data: region } = useUserRegion(enabled);
	const today = todayStr();
	const select = useCallback(
		(data: InfiniteData<UpcomingPage, string>) => ({
			titles: mergeReleases(data.pages, today),
			windows: data.pages.length,
		}),
		[today],
	);
	const {
		data,
		isError,
		error,
		isFetching,
		isFetchingNextPage,
		isFetchNextPageError,
		hasNextPage,
		fetchNextPage,
		refetch,
	} = useInfiniteQuery({
		queryKey: [QueryKey.UPCOMING_RELEASES, region],
		// "" = from tomorrow, read when the request is made: a later refetch starts from that day
		queryFn: ({ pageParam }) => fetchWindow(apiKey!, region!, pageParam || addDays(todayStr(), 1)),
		initialPageParam: "",
		getNextPageParam: (last, all) =>
			all.length < UPCOMING_MAX_WINDOWS ? addDays(last.end, 1) : undefined,
		enabled: enabled && !!region && !!apiKey,
		select,
		staleTime: UPCOMING_STALE_MS,
		gcTime: UPCOMING_CACHE_MS,
		retry: 1,
	});

	const titles = data?.titles;
	const windows = data?.windows ?? 0;
	const releases = useMemo(
		() =>
			(filter === MediaFilter.ALL
				? titles
				: titles?.filter((r) => (r.media_type as string) === filter)) ?? NONE,
		[titles, filter],
	);

	const canLoadMore = enabled && !!hasNextPage && !isFetching;
	// A window that failed is only asked for again by Try Again, or the list's end would keep asking.
	// New after every window: one that added nothing leaves all else as it was, and the list's end
	// (the effect below, the web's scroll watcher) has to look again
	const loadMore = useCallback(() => {
		if (windows && canLoadMore && !isFetchNextPageError) fetchNextPage();
	}, [windows, canLoadMore, isFetchNextPageError, fetchNextPage]);
	// A filter (or a thin window) can leave too little to scroll to the list's end
	useEffect(() => {
		if (releases.length < UPCOMING_FILL_ITEMS) loadMore();
	}, [releases.length, loadMore]);

	const retry = useCallback(() => {
		if (data) fetchNextPage();
		else refetch();
	}, [data, fetchNextPage, refetch]);

	const nothing = releases.length === 0;
	const failed = nothing && isError && (!data || isFetchNextPageError);
	return {
		releases,
		today,
		/** Nothing to show yet, more on the way */
		isLoading: enabled && nothing && !failed && (!data || !!hasNextPage),
		/** Set only when there is nothing to show */
		error: failed ? error : null,
		isLoadingMore: isFetchingNextPage,
		/** A later window failed and earlier ones are on screen */
		moreFailed: !nothing && isFetchNextPageError,
		loadMore,
		retry,
	};
}
