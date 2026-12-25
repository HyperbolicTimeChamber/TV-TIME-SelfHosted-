// firestore
export {
	getCatalogShow,
	getHighestWatchedEpisode,
	getCallableErrorMessage,
	addToTracking,
	removeFromTracking,
	stopWatching,
	markEpisodeWatched,
	unmarkSeasonWatched,
	decrementSeasonWatchCount,
	resetEpisodesToOnce,
	startRewatch,
	getWatchProgress,
	resumeWatching,
	resumeRewatch,
	restartWatching,
	skipRewatchEpisode,
	setRewatchCount,
	markMovieWatched,
	writeMovieWatchCount,
	writeEpisodeWatchCount,
	healRewatch,
	addAndMarkMovieWatched,
	markSeasonWatchedCF,
	db,
	trackingRef,
	watchedEpisodesRef,
	watchedMoviesRef,
	userRef,
	onAddTrackingError,
} from "./firestore";

// tmdb
export {
	searchSuggestions,
	getTrending,
	getShowDetails,
	getSeasonDetails,
	discoverMoviesByReleaseDate,
	pooled,
} from "./tmdb";

// tvtimeImport
export type {
	ParsedShow,
	ParsedEpisode,
	ParsedMovie,
	ParsedGdprData,
	TMDBMatch,
	AmbiguousMatch,
	MatchResult,
	ImportStats,
} from "./tvtimeImport";
export { parseGdprZip, searchTMDBPage, matchShowsAndMovies } from "./tvtimeImport";

// analytics
export { trackApi, logApiCall } from "./analytics";
