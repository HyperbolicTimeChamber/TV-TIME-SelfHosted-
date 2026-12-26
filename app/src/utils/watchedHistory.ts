/** A Previously Watched row: an episode or a movie, ranked by when it was last watched */
export interface TimedItem {
	time: number;
}

/**
 * The loaded pages as one list, each title once (its first, newest page's row). A mark is listed with this phone's
 * clock and stored with the server's: when that row is the last of a page, the next page can start a moment too
 * late and bring the same episode again
 */
export function historyRows<T extends { id: string }>(pages: T[][]): T[] {
	const seen = new Set<string>();
	return pages.flat().filter((row) => !seen.has(row.id) && !!seen.add(row.id));
}

const oldest = (list: TimedItem[]) => Math.min(...list.map((i) => i.time));
const ascending = <T extends TimedItem>(list: T[]) => [...list].sort((a, b) => a.time - b.time);

/**
 * Merge the loaded episode and movie history pages, oldest first, keeping only rows whose place
 * is confirmed: a row is safe when the other type has a fetched row older than it (nothing can
 * be missing in the gap) or that type has no more pages
 */
export function safeHistory<T extends TimedItem>(
	eps: T[],
	movies: T[],
	hasMoreEps: boolean,
	hasMoreMovies: boolean,
): T[] {
	// One type empty and fully loaded: all of the other
	if (eps.length === 0 && !hasMoreEps) return ascending(movies);
	if (movies.length === 0 && !hasMoreMovies) return ascending(eps);
	// One type empty with pages left: gaps might exist — nothing until it is loaded
	if (eps.length === 0 || movies.length === 0) return [];

	let cutoff = -Infinity;
	if (hasMoreEps && hasMoreMovies) cutoff = Math.max(oldest(eps), oldest(movies));
	else if (hasMoreEps) cutoff = oldest(eps);
	else if (hasMoreMovies) cutoff = oldest(movies);
	return ascending([...eps, ...movies].filter((i) => i.time >= cutoff));
}

/**
 * The rows a cold start will show from the same history: it fetches only the first page of each
 * type (`epPageSize` / `moviePageSize` newest), while this session's pages may have grown past that (a mark adds its row to the
 * first page). The saved watchlist keeps only these — a saved row the fresh load doesn't have
 * vanished above the view once the live list took over, and the list jumped by a row
 */
export function coldStartHistory<T extends TimedItem>(
	eps: T[],
	movies: T[],
	hasMoreEps: boolean,
	hasMoreMovies: boolean,
	epPageSize: number,
	moviePageSize: number,
): T[] {
	const newest = (list: T[]) => [...list].sort((a, b) => b.time - a.time);
	const e = newest(eps);
	const m = newest(movies);
	return safeHistory(
		e.slice(0, epPageSize),
		m.slice(0, moviePageSize),
		hasMoreEps || e.length > epPageSize,
		hasMoreMovies || m.length > moviePageSize,
	);
}

/**
 * Which type's next page brings older rows: the one whose loaded rows end first, since the other's older rows wait
 * for it (safeHistory). Loading both read pages nobody would see yet
 */
export function historyToLoad(
	eps: TimedItem[],
	movies: TimedItem[],
	hasMoreEps: boolean,
	hasMoreMovies: boolean,
): { episodes: boolean; movies: boolean } {
	if (!hasMoreEps || !hasMoreMovies) return { episodes: hasMoreEps, movies: hasMoreMovies };
	if (eps.length === 0 || movies.length === 0) return { episodes: eps.length === 0, movies: movies.length === 0 };
	const e = oldest(eps);
	const m = oldest(movies);
	return { episodes: e >= m, movies: m >= e };
}

/** The oldest time shown once `count` more of `rows` (oldest first) join the ones from `from` on */
export function revealFrom(rows: TimedItem[], from: number, count: number): number {
	const first = rows.findIndex((r) => r.time >= from);
	const at = (first === -1 ? rows.length : first) - count;
	return rows[Math.max(0, at)]?.time ?? from;
}
