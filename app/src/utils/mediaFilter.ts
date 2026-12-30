import { MediaFilter, MediaType } from "../enums";

/** The one type a filter shows, null for All */
export function filterType(filter: MediaFilter): MediaType | null {
	if (filter === MediaFilter.TV) return MediaType.TV;
	if (filter === MediaFilter.MOVIE) return MediaType.MOVIE;
	return null;
}

/** A title of `mediaType` shows under `filter`. Docs without a type are TV (as everywhere else) */
export function matchesFilter(mediaType: string | null | undefined, filter: MediaFilter): boolean {
	const type = filterType(filter);
	return type === null || (mediaType === MediaType.MOVIE ? MediaType.MOVIE : MediaType.TV) === type;
}

type FilterRow = { type: string; title?: string; card?: { mediaType?: string | null } };

/** A saved watchlist as `filter` shows it: the other type's rows go, and a heading left with nothing under it */
export function filterSavedList<T extends FilterRow>(list: T[], filter: MediaFilter): T[] {
	const type = filterType(filter);
	if (type === null) return list;
	const rows = list.filter((row) => {
		if (row.type === "show") return matchesFilter(row.card?.mediaType, filter);
		if (row.type === "watchedEpisode") return type === MediaType.TV;
		if (row.type === "watchedMovie") return type === MediaType.MOVIE;
		return true;
	});
	return rows.filter(
		(row, i) =>
			row.type !== "sectionHeader" || (!!rows[i + 1] && rows[i + 1].type !== "sectionHeader"),
	);
}

/**
 * The history pages a filter works on: the other type is empty and has nothing more, so the merge
 * (safeHistory / coldStartHistory / historyToLoad) neither waits for it nor loads it
 */
export function narrowHistory<T>(
	eps: T[],
	movies: T[],
	hasMoreEps: boolean,
	hasMoreMovies: boolean,
	filter: MediaFilter,
): { eps: T[]; movies: T[]; hasMoreEps: boolean; hasMoreMovies: boolean } {
	const type = filterType(filter);
	const tv = type !== MediaType.MOVIE;
	const movie = type !== MediaType.TV;
	return {
		eps: tv ? eps : [],
		movies: movie ? movies : [],
		hasMoreEps: tv && hasMoreEps,
		hasMoreMovies: movie && hasMoreMovies,
	};
}
