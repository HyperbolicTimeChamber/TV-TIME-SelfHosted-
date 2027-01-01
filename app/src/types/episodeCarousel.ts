export interface CarouselEpisode {
	season: number;
	episode: number;
	title: string | null;
	airDate: string | null;
	runtime: number | null;
	stillPath: string | null;
	overview: string | null;
}

export interface EnrichedEpisode extends CarouselEpisode {
	loaded?: boolean;
}

/** The show and episodes an episode card is opened with */
export interface EpisodeCardData {
	tmdbId: number;
	showTitle: string;
	showPosterPath: string | null;
	showBackdropPath: string | null;
	episodes: CarouselEpisode[];
	initialIndex: number;
	watchedKeys: Map<string, number>;
	currentNextEpisode: { season: number; episode: number } | null;
}

export interface EpisodeDetailModalProps extends EpisodeCardData {
	visible: boolean;
	/** Rewatch run number while rewatching (0/undefined = first watch). An episode counts
	 *  as watched in this run only once its watch count exceeds it. */
	rewatchCount?: number;
	/** `runtime`: the card's runtime (TMDB) — used when the stored catalog has none yet. Resolves
	 *  false when nothing was saved (the handler has said why): the card keeps its count */
	onMarkWatched: (
		tmdbId: number,
		season: number,
		episode: number,
		runtime?: number | null,
	) => Promise<boolean | void>;
	/** `watched`: the episodes already watched in this run (keys "S01E02"), nothing to write for
	 *  them. May resolve with the episodes actually saved — the carousel mirrors exactly those (a
	 *  partial list: some failed, it stays on the card). Nothing reported = the whole range from the
	 *  current next one through the target; false = nothing was saved */
	onMarkWatchedThrough: (
		tmdbId: number,
		season: number,
		episode: number,
		watched: ReadonlySet<string>,
	) => Promise<void | false | Array<{ season: number; episode: number }>>;
	/** Resolves false when no watch came off */
	onUnmarkWatched: (tmdbId: number, season: number, episode: number) => Promise<boolean | void>;
	/** Skip the current episode without watching it (watchlist rewatches only) */
	onSkipEpisode?: (tmdbId: number, season: number, episode: number) => Promise<void>;
	onShowPress?: () => void;
	onClose: () => void;
	onLoadEpisodeDetails?: (season: number) => Promise<CarouselEpisode[] | null>;
	onIndexChange?: (index: number, total: number) => void;
	/** Info only (e.g. from the Calendar): no watch / unwatch / skip buttons */
	readOnly?: boolean;
}
