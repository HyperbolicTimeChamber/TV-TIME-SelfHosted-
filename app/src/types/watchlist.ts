import type { CatalogShow } from "./catalog";
import type { TrackingItem, WatchedEpisode, WatchedMovie } from "./user";
import type { MediaFilter } from "../enums";
export interface EnrichedTrackingItem extends TrackingItem {
	title: string;
	posterPath: string | null;
	totalEpisodes: number;
	catalogShow: CatalogShow | null;
}

export type WatchlistListItem =
	| { type: "sectionHeader"; title: string }
	| { type: "show"; item: EnrichedTrackingItem }
	| {
			type: "watchedEpisode";
			episode: WatchedEpisode;
			show: EnrichedTrackingItem;
	  }
	| {
			type: "watchedMovie";
			movie: WatchedMovie;
			show: EnrichedTrackingItem;
	  }
	/** Nothing left up next (but there's watch history) — the "all caught up" card */
	| { type: "caughtUp"; filter?: MediaFilter };
