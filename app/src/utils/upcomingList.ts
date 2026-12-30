import { MediaFilter } from "../enums";
import type { UpcomingEpisode } from "../types/tmdb";
import { sortByAirTime } from "./airTime";
import { matchesFilter } from "./mediaFilter";
import { uniqueRows } from "./uniqueRows";

export type UpcomingListItem =
	{ type: "header"; date: string } | { type: "episode"; episode: UpcomingEpisode };

export const upcomingRowKey = (item: UpcomingListItem) =>
	item.type === "header"
		? `header_${item.date}`
		: `ep_${item.episode.tmdbShowId}_S${item.episode.season}E${item.episode.episode}`;

/** Upcoming's rows: a heading per air date over its titles. A date with none of the picked type has no heading */
export function upcomingRows(
	episodes: readonly UpcomingEpisode[],
	filter: MediaFilter = MediaFilter.ALL,
): UpcomingListItem[] {
	const grouped = new Map<string, UpcomingEpisode[]>();
	for (const ep of episodes) {
		if (!matchesFilter(ep.mediaType, filter)) continue;
		const existing = grouped.get(ep.airDate) || [];
		existing.push(ep);
		grouped.set(ep.airDate, existing);
	}

	const result: UpcomingListItem[] = [];
	for (const [date, eps] of [...grouped].sort(([a], [b]) => a.localeCompare(b))) {
		result.push({ type: "header", date });
		for (const ep of sortByAirTime(eps)) {
			result.push({ type: "episode", episode: ep });
		}
	}
	// The past-days queue and the live list can hold the same episode (its date moved): the live one stays
	return uniqueRows(result, upcomingRowKey);
}

/** Where the list opens: the first heading from `today` on, else the last row */
export function firstUpcomingRow(rows: readonly UpcomingListItem[], today: string): number {
	const idx = rows.findIndex((i) => i.type === "header" && i.date >= today);
	return idx === -1 ? Math.max(0, rows.length - 1) : idx;
}
