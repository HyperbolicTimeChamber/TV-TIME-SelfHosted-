import { MediaFilter } from "../enums";
import type { WatchlistListItem } from "../types/watchlist";

export const UP_NEXT_TITLE = "What's Up Next";

/** A row's key in the list (one row per key: see utils/uniqueRows) */
export function rowKey(item: WatchlistListItem): string {
	if (item.type === "sectionHeader") return `section_${item.title}`;
	if (item.type === "watchedMovie") return `movie_${item.movie.id}`;
	if (item.type === "watchedEpisode") return `watched_${item.episode.id}`;
	if (item.type === "caughtUp") return "caughtUp";
	return `show_${item.item.id}`;
}

/**
 * Can the list keep the view still by this row when rows join or leave? It goes by the first row in view that is still
 * there. The history's heading is always the first row, so it never moves: with it in view the list saw nothing to
 * make up for, and older rows joining pushed the ones on screen down
 */
export function holdsPlace(item: WatchlistListItem): boolean {
	return item.type !== "sectionHeader" || item.title === UP_NEXT_TITLE;
}

/**
 * Nothing (yet) up next but there's watch history: keep the "What's Up Next" heading, and once
 * everything has loaded (`settled` — no skeletons left) put the "all caught up" card under it.
 * A list with nothing at all gets the welcome screen instead — unless it's one type's view of an
 * account that has something (`hasTitles`): that keeps the heading and card, worded for `filter`
 */
export function withCaughtUp(
	list: WatchlistListItem[],
	settled = true,
	filter: MediaFilter = MediaFilter.ALL,
	hasTitles = list.length > 0,
): WatchlistListItem[] {
	if (!hasTitles || list.some((i) => i.type === "show")) return list;
	const history = list.filter((i) => !(i.type === "sectionHeader" && i.title === UP_NEXT_TITLE));
	const header: WatchlistListItem = { type: "sectionHeader", title: UP_NEXT_TITLE };
	const card: WatchlistListItem = { type: "caughtUp", filter };
	return settled ? [...history, header, card] : [...history, header];
}
