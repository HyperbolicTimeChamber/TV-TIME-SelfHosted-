interface Ref {
	season: number;
	episode: number;
}

/** An episode's key in the episode card's watched counts, "S01E02" (not trackingAdvance's `epKey`, "1-2") */
export const cardEpisodeKey = (season: number, episode: number) =>
	`S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`;

const isAfter = (a: Ref, b: Ref) =>
	a.season > b.season || (a.season === b.season && a.episode > b.episode);

/**
 * Marking `target` while `next` is the one to watch: true when episodes in between are still
 * unwatched, so the carousel asks before marking them too. `runBase`: watches from before this
 * run (a rewatch's earlier ones don't count)
 */
export function skipsUnwatched(
	target: Ref,
	next: Ref | null,
	episodes: Ref[],
	watched: Map<string, number>,
	runBase: number,
): boolean {
	if (!next || !isAfter(target, next)) return false;
	return episodes.some(
		(e) =>
			!isAfter(next, e) &&
			isAfter(target, e) &&
			(watched.get(cardEpisodeKey(e.season, e.episode)) ?? 0) <= runBase,
	);
}
