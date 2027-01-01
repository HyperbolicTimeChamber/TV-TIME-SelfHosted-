export * from "./iconName";

import { IconName } from "./iconName";

export enum WatchStatus {
	WATCHING = "watching",
	PLAN_TO_WATCH = "plan_to_watch",
	COMPLETED = "completed",
	PAUSED = "paused",
	REWATCHING = "rewatching",
	PAUSED_REWATCH = "paused_rewatch",
}

export enum MediaType {
	TV = "tv",
	MOVIE = "movie",
}

export enum ShowStatus {
	ENDED = "Ended",
	CANCELED = "Canceled",
}

export const ENDED_STATUSES: string[] = [ShowStatus.ENDED, ShowStatus.CANCELED];

/** Firebase auth errors meaning the session is truly dead (account deleted/disabled, token revoked) */
export enum FatalAuthError {
	USER_NOT_FOUND = "auth/user-not-found",
	USER_DISABLED = "auth/user-disabled",
	USER_TOKEN_EXPIRED = "auth/user-token-expired",
	INVALID_USER_TOKEN = "auth/invalid-user-token",
}

/** Only these may sign the user out automatically — never a network/timeout error */
export const FATAL_AUTH_ERRORS: string[] = Object.values(FatalAuthError);

/** Why a screen failed to load — drives the error state's copy and actions */
export enum LoadErrorKind {
	NOT_FOUND = "not_found",
	OFFLINE = "offline",
	SERVER = "server",
}

export enum MediaFilter {
	ALL = "all",
	TV = "tv",
	MOVIE = "movie",
}

/** Search's start page: what the switch over the cards shows */
export enum SearchTab {
	TRENDING = "trending",
	UPCOMING = "upcoming",
}

/** What a row of the Search list holds (LegendList item types) */
export enum SearchItemType {
	CARD = "card",
	HEADING = "heading",
}

/** Upcoming (Search): TMDB discover filters. Release types: 2 limited cinema, 3 cinema */
export const TMDB_CINEMA_RELEASE_TYPES = "2|3";
export const TMDB_SORT_POPULARITY = "popularity.desc";
/** One page of Upcoming is this many days; at most that many pages (about a year) */
export const UPCOMING_WINDOW_DAYS = 30;
export const UPCOMING_MAX_WINDOWS = 12;
/** With fewer titles than this the next window is loaded without waiting for a scroll */
export const UPCOMING_FILL_ITEMS = 12;
export const UPCOMING_STALE_MS = 6 * 60 * 60 * 1000;
/** Kept in memory and saved on the device this long, so it can be shown offline */
export const UPCOMING_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
export const UPCOMING_PERSISTED_WINDOWS = 2;
export const UPCOMING_EMPTY_TEXT = "Nothing upcoming to show.";

export enum FreshTag {
	NEW = "NEW",
	JUST_AIRED = "RECENT RELEASE",
	FINALE = "FINALE",
	LATEST = "LATEST",
}

export const JUST_AIRED_WINDOW_DAYS = 7;

export enum CacheKey {
	/** Home filter: one type's active titles (chunked per user + type) and the sync point they are valid at */
	TRACKING_TYPE_PAGE = "tracking_type_page_",
	TRACKING_TYPE_SYNC = "tracking_type_sync_",
	/** In-app update: the build "Not now" was tapped on (its drawer stays away until a newer one) */
	UPDATE_SKIPPED_BUILD = "update_skipped_build",
	/** Debug (dev / staging builds): a simulated update / force update for the test flow (JSON) */
	UPDATE_SIMULATION = "update_simulation",
	/** The build the last launch ran (app_updated) */
	LAST_RUN_BUILD = "last_run_build",
	/** The build the update drawer last started downloading (app_updated source) */
	UPDATE_DRAWER_BUILD = "update_drawer_build",
	WATCHLIST_PROFILE = "profile_watchlist_cache",
	WATCHLIST_ACTIVE = "watchlist_active_cache_v2",
	/** Confirmed: every tracking page is loaded (nothing more to page in) — skips the skeleton footer */
	WATCHLIST_EXHAUSTED = "watchlist_exhausted_v1",
	/** Measured watchlist row heights by row type (WatchlistTab rowSizes) */
	WATCHLIST_ROW_SIZES = "watchlist_row_sizes_v2",
	UPCOMING_EPISODES = "upcoming_episodes_cache_v2",
	UPCOMING_BUILT = "upcoming_subcollection_built",
	USER_STATS = "profile_stats_cache",
	HIDE_UNRELEASED_MODAL = "hideUnreleasedMovieModal",
	IMPORT_IN_PROGRESS = "import_in_progress",
	/** Saved theme + accent choice (JSON) */
	THEME_PREFS = "theme_prefs_v1",
	/** + uid — Profile settings (lists on the profile, completed rows) as JSON; read from the user doc, kept for an instant first render */
	PROFILE_PREFS = "profile_prefs_v1:",
	/** Prefix; the uid is appended. Import screen done/skipped, kept on the device in case the Firestore write fails */
	IMPORT_DONE = "import_done_",
	/** Legacy: the whole catalog as one ~2MB value — Android couldn't read it back. Deleted on start */
	CATALOG_CACHE = "catalog_cache_v1",
	/** Doc ids of the shows saved under CATALOG_SHOW */
	CATALOG_INDEX = "catalog_index_v2",
	/** + docId — one catalog show per value */
	CATALOG_SHOW = "catalog_show_v2:",
	CATALOG_SYNC_STAMP = "catalog_sync_stamp_v1",
	UPCOMING_PAST = "upcoming_past_v1",
	PROFILE_CARD_IMAGES = "profile_card_images_v1",
	WEEKLY_ACTIVITY = "weekly_activity_v1",
	WATCHING_COUNT = "watching_count_v1",
	COMPLETED_SECTIONS = "completed_sections_v1",
	// v2: v1 could hold months saved empty before tracked ids loaded
	CALENDAR_MONTHS = "calendar_months_v2",
	/** + `_${mediaType}` — Watch History pages per tab */
	WATCH_HISTORY = "watch_history_v1",
	/** Watch History sort choice (kept across visits) */
	HISTORY_SORT = "history_sort_v1",
	/** + uid — this device saw users/{uid}.customListsSeeded (the server flag) set: skip checking it */
	CUSTOM_LISTS_SEEDED = "custom_lists_seeded_v1:",
	/** + uid — ids of the saved custom lists (each list under CUSTOM_LIST_CACHE; one value per list
	 *  so a big list can't push a single value past Android's ~1M-char read limit) */
	CUSTOM_LISTS_CACHE = "custom_lists_cache_v1:",
	/** + uid + "_" + listId — one saved custom list */
	CUSTOM_LIST_CACHE = "custom_list_cache_v1:",
	/** + uid + "_" + tracking doc id — a list title's last seen tracking state (list card tags);
	 *  "null" = not tracked. One small value per title. v2: a detail-page Pause used to store "null"
	 *  here (it fired the removal event), hiding paused titles as untracked */
	LIST_TRACKING = "list_tracking_v2:",
	/** A list page's Grid / List choice (kept across lists and visits) */
	CUSTOM_LIST_VIEW = "custom_list_view_v1",
	/** Hall of Shame: Grid / List */
	HISTORY_VIEW = "history_view_v1",
	/** The viewer's country + when it was looked up (Where to Watch) */
	USER_REGION = "user_region_v1",
	/** Search (Trending + results): Grid / List */
	SEARCH_VIEW = "search_view_v1",
	/** + uid — Previously Watched episodes: the first history page, reused all day */
	WATCHED_EPISODES_HISTORY = "watched_episodes_history_v1:",
	/** + uid — Previously Watched movies: the first history page, reused all day */
	WATCHED_MOVIES_HISTORY = "watched_movies_history_v1:",
	/** + uid — tracking delta sync state: lastSync, saved page count, hasMore, last full fetch day */
	TRACKING_SYNC = "tracking_sync_v1:",
	/** + uid + "_" + page index — one saved page of tracking docs (Firestore page order) */
	TRACKING_PAGE = "tracking_page_v1:",
	/** + uid — doc ids of every tracked title, kept current by a delta (useTrackedIds) */
	TRACKED_IDS = "tracked_ids_v1:",
	/** Last app_opened time (ms) — derives days_since_last_open */
	LAST_APP_OPEN = "last_app_open_v1",
	/** + uid — sign_up_completed already sent for this account */
	SIGN_UP_TRACKED = "sign_up_tracked_v1:",
	/** + uid → last Mixpanel profile props sent (skip unchanged re-sends) */
	MIXPANEL_PROFILE = "mixpanel_profile_v1:",
	/** `${tmdbId}_${season}` → ms TMDB was last asked for Upcoming's placeholder titles */
	UPCOMING_TITLE_CHECKS = "upcoming_title_checks_v1",
	/** Per-device alert switches (JSON, notifyPrefs) — premieres, new episodes, movie reminders, digest, quiet hours */
	NOTIFY_PREFS = "notify_prefs_v1",
	/** Per title the status + seasons the alert scheduler last saw (JSON; diffed for ended / new-season alerts) */
	NOTIFY_SEEN = "notify_seen_v1",
	/** Doc ids of the titles this device follows as FCM topics `title-{docId}` (JSON string[]) */
	TITLE_TOPICS = "title_topics_v1",
	/** Air-time corrections pushed by notifyAirings (JSON AiringOverride[]), dropped once past */
	AIRING_OVERRIDES = "airing_overrides_v1",
	/** The signed-in uid the alerts are planned for — the background task has no auth session yet */
	AIRING_UID = "airing_uid_v1",
	/** Per-device Home / Calendar settings (JSON AppPrefs) */
	APP_PREFS = "app_prefs_v1",
	/** + uid — the name and profile photo chosen on this device (JSON LocalProfile), never uploaded */
	LOCAL_PROFILE = "local_profile_v1:",
}

/** Settings -> Calendar "load ahead": 0 = the current month, else this many days from today, in steps */
export const CALENDAR_LOAD_STEP = 10;
export const CALENDAR_LOAD_MAX = 100;
/** Name / photo kept on this device (Settings -> Profile, profile photo viewer) */
export const DISPLAY_NAME_MAX = 40;
export const PROFILE_NAME_FALLBACK = "User";
export const PROFILE_PHOTO_MAX_BYTES = 15 * 1024 * 1024;

export enum QueryKey {
	/** + region — Search → Upcoming, a window of days per page */
	UPCOMING_RELEASES = "upcomingReleases",
	WATCHED_EPISODES = "watchedEpisodes",
	WATCHED_MOVIES = "watchedMovies",
	TRACKED_IDS = "trackedIds",
	SHOW = "show",
	SEASON = "season",
	SEASON_IMAGES = "seasonImages",
	SEARCH = "search",
	TRENDING = "trending",
	TITLE_LOGO = "titleLogo",
	CUSTOM_LISTS = "customLists",
	TITLE_INFO = "titleInfo",
	/** + tmdbId — a movie's runtime / director / overview for the add sheet */
	MOVIE_SHEET = "movieSheet",
	/** + tmdbId, mediaType, region — a title's info page extras (titleExtras CF) */
	TITLE_EXTRAS = "titleExtras",
	/** The viewer's country (IP lookup, else the device locale) */
	USER_REGION = "userRegion",
	/** TMDB's country list (code → English name) */
	COUNTRY_NAMES = "countryNames",
	/** + tmdbId, mediaType — a title's full cast, paged (View All sheet, titleCastPage CF) */
	TITLE_CAST_PAGE = "titleCastPage",
	/** + kind, TMDB id — where the photo viewer's pill links to */
	SUBJECT_LINK = "subjectLink",
}

/** What the photo viewer is showing: a cast / crew member's photo or a studio's logo */
export enum PhotoSubjectKind {
	PERSON = "person",
	STUDIO = "studio",
}

/** A studio is one of these on TMDB — each has its own ids, pages and homepage */
export enum TmdbStudioType {
	COMPANY = "company",
	NETWORK = "network",
}

/** Info page pills, longest first — a pill shows the first that fits on one line */
export const MARK_WATCHED_LABELS = ["Mark as Watched", "Mark Watched", "Watched"] as const;
export const ADD_TO_WATCHLIST_LABELS = ["+ Add to Watchlist", "+ Watchlist", "+ Add"] as const;

/**
 * Services whose own titles stream on them in every country: a studio / network name matching
 * `studio` puts `provider` (TMDB's watch provider: id, name, logo) into Where to Watch even where
 * TMDB doesn't list it for the viewer's region
 */
export const ORIGINAL_SERVICES: readonly { studio: RegExp; provider: { id: number; name: string; logo: string } }[] = [
	{ studio: /^netflix\b/i, provider: { id: 8, name: "Netflix", logo: "/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg" } },
	{
		// Amazon Studios, Amazon MGM Studios, the Prime Video / Amazon Prime Video networks
		studio: /^(amazon (mgm )?studios|(amazon )?prime video)$/i,
		provider: { id: 9, name: "Amazon Prime Video", logo: "/pvske1MyAoymrs5bguRfVqYiM9a.jpg" },
	},
];

/**
 * Where to Watch: where a service's button goes, by its short display name (lowercase). `search`
 * opens the service's search for the title (`{q}` = the title) where it takes one from a link;
 * otherwise `home` opens the service. Plain https links: on a phone the service's app opens them
 * when installed. Most apps open such a search link on an empty search page (the query is
 * dropped), so a phone opens `home` instead unless `appSearch` says the app fills the search in.
 * Not listed → TMDB's watch page for the title (it links on to each service).
 * TMDB doesn't expose services' own title ids, so a title page can't be linked directly.
 */
/**
 * `androidPackage`: the service's Android app — opened directly (the link in it, else its home
 * screen) instead of the browser first; listed in modules/service-apps' manifest <queries> too
 */
export const PROVIDER_LINKS: Record<
	string,
	{ search?: string; home: string; appSearch?: boolean; androidPackage?: string }
> = {
	netflix: {
		search: "https://www.netflix.com/search?q={q}",
		home: "https://www.netflix.com/",
		androidPackage: "com.netflix.mediaclient",
	},
	"prime video": {
		search: "https://www.primevideo.com/search/ref=atv_nb_sr?phrase={q}",
		home: "https://www.primevideo.com/",
		androidPackage: "com.amazon.avod.thirdpartyclient",
	},
	"disney+": { home: "https://www.disneyplus.com/", androidPackage: "com.disney.disneyplus" },
	"hbo max": {
		search: "https://play.hbomax.com/search?q={q}",
		home: "https://play.hbomax.com/",
		androidPackage: "com.wbd.stream",
	},
	"apple tv+": {
		search: "https://tv.apple.com/search?term={q}",
		home: "https://tv.apple.com/",
		androidPackage: "com.apple.atve.androidtv.appletv",
	},
	"apple tv": {
		search: "https://tv.apple.com/search?term={q}",
		home: "https://tv.apple.com/",
		androidPackage: "com.apple.atve.androidtv.appletv",
	},
	"paramount+": { home: "https://www.paramountplus.com/", androidPackage: "com.cbs.app" },
	hulu: {
		search: "https://www.hulu.com/search?q={q}",
		home: "https://www.hulu.com/",
		androidPackage: "com.hulu.plus",
	},
	peacock: { home: "https://www.peacocktv.com/", androidPackage: "com.peacocktv.peacockandroid" },
	"peacock premium": {
		home: "https://www.peacocktv.com/",
		androidPackage: "com.peacocktv.peacockandroid",
	},
	crunchyroll: {
		search: "https://www.crunchyroll.com/search?q={q}",
		home: "https://www.crunchyroll.com/",
		androidPackage: "com.crunchyroll.crunchyroid",
	},
	youtube: {
		search: "https://www.youtube.com/results?search_query={q}",
		home: "https://www.youtube.com/",
		appSearch: true,
		androidPackage: "com.google.android.youtube",
	},
	"youtube premium": {
		search: "https://www.youtube.com/results?search_query={q}",
		home: "https://www.youtube.com/",
		appSearch: true,
		androidPackage: "com.google.android.youtube",
	},
	mubi: {
		search: "https://mubi.com/search/films?query={q}",
		home: "https://mubi.com/",
		androidPackage: "com.mubi",
	},
	"rtl+": { search: "https://plus.rtl.de/suche?q={q}", home: "https://plus.rtl.de/" },
	"rtl+ max": { search: "https://plus.rtl.de/suche?q={q}", home: "https://plus.rtl.de/" },
	joyn: {
		search: "https://www.joyn.de/suche?q={q}",
		home: "https://www.joyn.de/",
		androidPackage: "de.prosiebensat1digital.seventv",
	},
	"joyn plus": {
		search: "https://www.joyn.de/suche?q={q}",
		home: "https://www.joyn.de/",
		androidPackage: "de.prosiebensat1digital.seventv",
	},
	wow: { home: "https://www.wowtv.de/" },
	"wow fiction": { home: "https://www.wowtv.de/" },
	"sky go": { home: "https://www.sky.de/sky-go" },
	"pluto tv": { home: "https://pluto.tv/", androidPackage: "tv.pluto.android" },
	plex: { home: "https://watch.plex.tv/", androidPackage: "com.plexapp.android" },
	"animation digital network": { home: "https://animationdigitalnetwork.com/" },
};

/** Where to Watch: taps within this long of opening a service are ignored (no double open) */
export const PROVIDER_OPEN_GUARD_MS = 1000;

/** Update drawer, before the download: one of these (Upgrade's voice) beside the download size */
export const UPGRADE_LINES = [
	"Time to merge with some new tech",
	"Your phone's due for an alien tune-up",
	"The latest tech is waiting for me",
	"Every gadget deserves an upgrade",
	"New code, same Upgrade",
	"Let me give this app a little boost",
] as const;

/** Where the viewer's country comes from: an IP lookup (no key, no permission prompt) */
export const COUNTRY_LOOKUP_URL = "https://api.country.is/";
/** The IP lookup is given this long before the device locale's region stands in */
export const COUNTRY_LOOKUP_TIMEOUT_MS = 3000;
/** The looked-up country is reused this long (a trip abroad updates it next day) */
export const USER_REGION_TTL_MS = 24 * 60 * 60 * 1000;
/** A title's extras change rarely: a CF answer is reused this long in a session */
export const TITLE_EXTRAS_STALE_MS = 24 * 60 * 60 * 1000;
/** An info page asks TMDB itself once the catalog hasn't answered for this long (a slow connection shouldn't wait for one, then the other) */
export const CATALOG_HEAD_START_MS = 600;
/** Info page trailer. "None" is asked again after this long (functions TRAILERS_EMPTY_RECHECK_MS) */
export const TRAILERS_EMPTY_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;
/** A YouTube video id (functions TRAILER_KEY) */
export const TRAILER_KEY = /^[\w-]{6,20}$/;
/** Who the player's page is from: YouTube refuses a web view that doesn't say, and wants the app's id as the domain */
export const TRAILER_PLAYER_ORIGIN = "https://com.tvtimerevived.app";
export const YOUTUBE_EMBED_URL = "https://www.youtube.com/embed/";
export const YOUTUBE_IFRAME_API_URL = "https://www.youtube.com/iframe_api";
export const YOUTUBE_ANDROID_PACKAGE = "com.google.android.youtube";
/** The player not up after this long → "Open in YouTube" */
export const TRAILER_GIVE_UP_MS = 15000;
/** From here down (share of the player's height) a drag is the seek bar's, never the page's swipe back */
export const TRAILER_SEEK_FROM = 0.5;
export enum TrailerState {
	IDLE = "idle",
	PLAYING = "playing",
	/** Nothing can play here: the card opens YouTube */
	BLOCKED = "blocked",
}
/** What the player's page tells the app */
export enum TrailerEvent {
	READY = "ready",
	ERROR = "error",
	OFFLINE = "offline",
	FULLSCREEN = "fullscreen",
	INLINE = "inline",
}
/** A just-added movie's credits are fetched in the background; after this the info page stops showing credit placeholders */
export const CREDITS_GIVE_UP_MS = 10000;
/** An info page's extras still loading after this long: one "taking longer than usual" note appears (the call is never aborted) */
export const SLOW_LOAD_MS = 6000;
/** TMDB crew job of a movie's director */
export enum CrewJob {
	DIRECTOR = "Director",
}
/** Longest search the searchTitles CF takes (functions SEARCH_MAX_QUERY_LENGTH) */
export const SEARCH_MAX_QUERY_LENGTH = 100;
/** Longest cast search the titleCastPage CF takes (functions CAST_SEARCH_MAX_LENGTH) */
export const CAST_SEARCH_MAX_LENGTH = 50;
/** Cast cards on the info page before View All (functions FEATURED_CAST_MAX) */
export const FEATURED_CAST_MAX = 10;
/** A tapped person / studio link still being looked up opens the fallback after this long */
export const SUBJECT_LINK_WAIT_MS = 4000;
/** The cast sheet's search waits this long after the last keystroke */
export const CAST_SEARCH_DEBOUNCE_MS = 250;

/** Watch count sheet actions (episode / season / movie) */
export enum WatchAction {
	REWATCH = "rewatch",
	NOT_WATCHED = "not_watched",
	WATCHED_ONCE_LESS = "watched_once_less",
	/** Info page only: back to a single watch */
	WATCHED_ONCE = "watched_once",
}

/** How much of a title the user has watched — search's Remove is refused past NONE */
export enum WatchProgress {
	NONE = "none",
	/** Show mid first watch */
	STARTED = "started",
	/** Movie watched, or show completed / in a rewatch */
	WATCHED = "watched",
}

/** Custom lists live in users/{uid}/customLists — a list is only a bookmark, never tracking */
export const CUSTOM_LISTS_COLLECTION = "customLists";
/** Name length / count caps (mirrored in firestore.rules) */
export const CUSTOM_LIST_NAME_MAX = 50;
export const CUSTOM_LIST_ITEM_MAX = 500;
/** Add to List sheet: Find list + Sort show once this many lists don't hold the title yet */
export const ADD_TO_LIST_SEARCH_MIN_LISTS = 3;
/** Add to List sheet: heading above the title's logo, and the line under it */
export const ADD_TO_LIST_HEADING = "Add Title to a List";
export const ADD_TO_LIST_SUBTITLE = "Organise titles into custom lists.";
export const CUSTOM_LIST_MAX = 50;
/** Custom lists the profile shows under Lists (the biggest), after the Recently Watched row */
export const PROFILE_LIST_COUNT = 5;
/** Range of the Profile settings stepper (0 = no lists under Recently Watched) */
export const PROFILE_LIST_COUNT_MIN = 0;
export const PROFILE_LIST_COUNT_MAX = 10;
/** users/{uid} fields behind the Profile settings (mirrored in firestore.rules) */
export const PROFILE_LIST_COUNT_FIELD = "profileListCount";
export const PROFILE_SHOW_COMPLETED_FIELD = "profileShowCompleted";
/** The list every user starts with — a normal list, renamable and deletable */
export const FAVORITES_LIST_NAME = "Favorites";
/** Its fixed doc id: two devices seeding at once write the same doc, never two Favorites */
export const FAVORITES_LIST_ID = "favorites";
/** users/{uid} field: the default Favorites was offered (kept server-side, so deleting it on one
 *  device doesn't bring it back on another) */
export const CUSTOM_LISTS_SEEDED_FIELD = "customListsSeeded";
/** New List popup (Light Yagami art): the title, and the lines under it — one picked each open */
export const NEW_LIST_TITLE = "A New List for a New World";
/** New List popup: the line under the title (create only; renaming has none) */
export const NEW_LIST_SUBTITLE = "Create custom lists to organise titles the way you want.";
export const NEW_LIST_HINTS = [
	"Let's list down some new ways to kill time.",
	"I'll take a potato chip… and list it!",
	"Every title goes in exactly as planned.",
	"Shinigami love apples. You'll love this list.",
] as const;
/** Sorts ahead of every other list (order falls back to createdAt, a huge number) */
export const FAVORITES_LIST_ORDER = -1;

/** How a list page lays out its titles */
export enum CustomListView {
	GRID = "grid",
	LIST = "list",
}

/** Exported lists: a JSON file the Import button reads back (also meant for sharing) */
export const LISTS_EXPORT_FORMAT = "watchloom-lists";
export const LISTS_EXPORT_VERSION = 1;

/** Whole-account export (Settings → Export My Data): tracking, watch history and lists.
 *  v2: an export can be narrowed (scope, filter) and carry only some parts (functions mirror) */
export const ACCOUNT_EXPORT_FORMAT = "watchloom-account";
export const ACCOUNT_EXPORT_VERSION = 2;
/** An account export file is ~1 MB per 10k watched episodes; this only stops a wrong file */
export const ACCOUNT_IMPORT_MAX_BYTES = 30 * 1024 * 1024;

/** Account export: which titles (functions ExportScope) */
export enum ExportScope {
	ALL = "all",
	MOVIES = "movies",
	TV = "tv",
	/** Custom lists only — no titles, progress or history (no second step) */
	LISTS = "lists",
}

/** Narrows an ExportScope (functions ExportFilter) */
export enum ExportFilter {
	ALL = "all",
	/** Movies on the watchlist, released, not watched yet */
	MOVIES_TO_WATCH = "moviesToWatch",
	/** Movies not released yet */
	MOVIES_UPCOMING = "moviesUpcoming",
	/** Shows that ended or were cancelled */
	TV_ENDED = "tvEnded",
	/** Shows still running */
	TV_ONGOING = "tvOngoing",
}

/** What an export carries per title beyond its id / type / name (functions ExportPart) */
export enum ExportPart {
	/** Status, next episode, rewatch count, dates */
	PROGRESS = "progress",
	/** Every watched episode / movie with its count and dates */
	HISTORY = "history",
	/** Custom lists */
	LISTS = "lists",
}

/** The export sheet's second step: how much of each title goes in */
export enum ExportContent {
	EVERYTHING = "everything",
	/** The ExportParts ticked */
	CHOSEN = "chosen",
	/** Titles only (id, type, name) */
	TITLES = "titles",
}

/** Fill of the shared 44px circular icon buttons (back, share) */
export enum CircleButtonTone {
	/** Translucent black — floating over artwork */
	OVERLAY = "overlay",
	SURFACE = "surface",
	SURFACE_LIGHT = "surfaceLight",
	/** Brightest grey (the border colour) — stands out on black */
	RAISED = "raised",
	/** Amber — a toggled-on state (the Add to List button once the title is listed) */
	ACCENT = "accent",
}

/** Watch History card status pill (label text) */
export enum HistoryPill {
	WATCHING = "Currently Watching",
	REWATCHING = "Rewatching",
	COMPLETED = "Completed",
	/** Stopped part-way (paused / paused rewatch) */
	PAUSED = "Incomplete",
}

/** Watch History sort order — each is a Firestore orderBy, so lists stay paginated */
export enum HistorySort {
	LAST_WATCHED = "lastWatched",
	TIME_SPENT = "timeSpent",
}

/** Watch History status filters (TV) — OR together, applied in the Firestore query */
/** Watch History: values pickable at once per facet (genres / keywords / countries / studios — the
 *  query's array-contains-any facet takes them all, and Firestore caps that list) */
export const HISTORY_FACET_MAX = 10;
/** Keyword chips the filter sheet lists before anything is typed (most common first) */
export const HISTORY_KEYWORD_SUGGESTIONS = 12;
/** A filtered view tops a short page up with at most this many more Firestore pages */
export const HISTORY_VIEW_REFILL_PAGES = 4;

export enum HistoryFilter {
	PAUSED = "paused",
	WATCHING = "watching",
	REWATCHING = "rewatching",
}

/** Watch History card bottom-right module */
export enum HistoryProgress {
	PERCENT = "percent",
	UP_TO_DATE = "upToDate",
	PAUSED = "paused",
}

/** One tag on a list card's tag line (the Watch History card's tags, plus Not Started) */
export enum ListTagKind {
	/** Currently Watching / Rewatching / Completed — optional rewatch count */
	STATUS = "status",
	PERCENT = "percent",
	UP_TO_DATE = "upToDate",
	PAUSED = "paused",
	WATCH_COUNT = "watchCount",
	/** On the watchlist, no episode watched yet (shows) — red */
	NOT_STARTED = "notStarted",
	/** On the watchlist, never watched (movies) */
	NOT_WATCHED = "notWatched",
	/** Ongoing / Ended (grid cards: a pill under the others, so the title gets the full width) */
	AIR_STATE = "airState",
}

export enum DocChangeType {
	ADDED = "added",
	MODIFIED = "modified",
	REMOVED = "removed",
}

export enum CloudFunction {
	ADD_SHOW = "addShow",
	REMOVE_SHOW = "removeShow",
	MARK_SEASON_WATCHED = "markSeasonWatched",
	IMPORT_MATCHES = "importMatches",
	REBUILD_UPCOMING = "rebuildUpcoming",
	REFRESH_SHOW = "refreshShow",
	DELETE_ACCOUNT = "deleteAccount",
	SEARCH_TITLES = "searchTitles",
	EXPORT_ACCOUNT_DATA = "exportAccountData",
	CANCEL_ACCOUNT_JOB = "cancelAccountJob",
	TITLE_EXTRAS = "titleExtras",
	TITLE_CAST_PAGE = "titleCastPage",
	SUBJECT_LINK = "subjectLink",
}

/** Callable error codes (web SDK prefixes them with "functions/") */
export enum CallableErrorCode {
	DEADLINE_EXCEEDED = "deadline-exceeded",
	UNAVAILABLE = "unavailable",
	ALREADY_EXISTS = "already-exists",
	CANCELLED = "cancelled",
}

/**
 * The import Cloud Function may still be running → wait for its lastImportAt: the call gave
 * up (timeout / dropped connection) or another import for this user holds the lock
 */
export const IMPORT_MAYBE_RUNNING_ERRORS: string[] = [
	CallableErrorCode.DEADLINE_EXCEEDED,
	CallableErrorCode.UNAVAILABLE,
	CallableErrorCode.ALREADY_EXISTS,
];

/** importMatches timeout (3600s) + slack: no lastImportAt by then → the import failed */
export const IMPORT_MAX_WAIT_MS = 62 * 60 * 1000;

/** Phone clock vs server timestamp tolerance when matching lastImportAt to this import */
export const IMPORT_CLOCK_SKEW_MS = 2 * 60 * 1000;

/** TMDB episode_type — only FINALE earns the card's FINALE tag (mirrors functions/shared/enums) */
export enum EpisodeType {
	STANDARD = "standard",
	FINALE = "finale",
	MID_SEASON = "mid_season",
}

/** Why the client asks refreshShow for a shared TMDB refresh (mirrors functions/shared/enums) */
export enum RefreshReason {
	/** Last catalog episode has aired and isn't a finale → TMDB may list new episodes */
	AIRED_NO_FINALE = "aired_no_finale",
	/** Catalog lacks a poster / real next-episode title / movie credits */
	MISSING_DATA = "missing_data",
	/** This client's TMDB season response differs from the catalog */
	STALE_SEASON = "stale_season",
}

const HOUR_MS = 60 * 60 * 1000;

/** Upcoming placeholder titles ("Episode 3"): re-ask TMDB for one season at most this often.
 *  The check was per session only — ~20 season fetches every launch for names TMDB doesn't
 *  have yet */
export const UPCOMING_TITLE_RECHECK_MS = 12 * HOUR_MS;

/** Server-side dedupe window per reason (functions REFRESH_COOLDOWN_MS) — a cached doc checked
 *  inside it needs no call */
export const REFRESH_COOLDOWN_MS: Record<RefreshReason, number> = {
	[RefreshReason.AIRED_NO_FINALE]: 6 * HOUR_MS,
	[RefreshReason.MISSING_DATA]: 6 * HOUR_MS,
	[RefreshReason.STALE_SEASON]: HOUR_MS / 2,
};

/** Last listed episode aired longer ago than this → the weekly sync has had its chance */
export const REFRESH_AIRED_WINDOW_DAYS = 14;

export enum Route {
	// Main tabs
	HOME = "Home",
	SEARCH = "Search",
	CALENDAR = "Calendar",
	PROFILE = "Profile",

	// Home top tabs
	WATCHLIST = "Watchlist",
	UPCOMING = "Upcoming",

	// Root stack
	SWIPE_TABS = "SwipeTabs",

	// Stack screens
	HOME_TABS = "HomeTabs",
	SHOW_DETAIL = "ShowDetail",
	SEARCH_MAIN = "SearchMain",
	SEARCH_INPUT = "SearchInput",
	SEARCH_RESULTS = "SearchResults",
	CALENDAR_MAIN = "CalendarMain",
	PROFILE_MAIN = "ProfileMain",
	SETTINGS = "Settings",
	APPEARANCE = "Appearance",
	NOTIFICATIONS = "Notifications",
	NOTIFICATION_TITLES = "NotificationTitles",
	NOTIFICATION_SUMMARIES = "NotificationSummaries",
	QUIET_HOURS = "QuietHours",
	PROFILE_PREFS = "ProfilePrefs",
	HOME_PREFS = "HomePrefs",
	CALENDAR_PREFS = "CalendarPrefs",
	WATCH_HISTORY = "WatchHistory",
	IMPORT_DATA = "ImportData",
	LIST_DETAIL = "ListDetail",
	LISTS = "Lists",
}

// Base URLs come from app/.env (EXPO_PUBLIC_* is inlined at build time; CI writes the file)
/** Public web app — share links + App Links / Universal Links domain */
export const WEB_BASE_URL = process.env.EXPO_PUBLIC_WEB_BASE_URL ?? "";
/** TMDB REST API base */
export const TMDB_API_BASE = process.env.EXPO_PUBLIC_TMDB_API_BASE ?? "";
/** Web only: tmdbProxy CF path for logged-out visitors (unset on mobile) */
export const TMDB_PROXY_BASE = process.env.EXPO_PUBLIC_TMDB_PROXY_BASE ?? "";
/** Distribution channel this build was made for — CI writes it; unset locally (never force-updated) */
export const RELEASE_CHANNEL = process.env.EXPO_PUBLIC_RELEASE_CHANNEL ?? "";

export enum ReleaseChannel {
	DEV = "dev",
	PROD = "prod",
}

/** Analytics label for a build with no release channel (local / dev build, never published) */
export const LOCAL_RELEASE_CHANNEL = "local";

/** Version fields on analytics: Mixpanel super properties + Firebase Analytics user properties */
export enum VersionProperty {
	APP_VERSION = "app_version",
	APP_BUILD = "app_build",
	RELEASE_CHANNEL = "release_channel",
}

/** config/app field holding the minimum build number per channel (set by CI on [force-update]) */
export const MIN_BUILD_FIELD: Record<ReleaseChannel, string> = {
	[ReleaseChannel.DEV]: "minBuildDev",
	[ReleaseChannel.PROD]: "minBuildProd",
};

/** config/release: each channel's latest APK + minimum build (CI writes it; public read — no
 *  secrets, and the login screen checks for updates too) */
export const RELEASE_CONFIG_DOC = ["config", "release"] as const;

/** Android package id (app.json) — the web's "Open in app" intent targets it */
export const ANDROID_APP_PACKAGE = "com.tvtimerevived.app";
/** GitHub's newest production release (public repo, no key): the web downloads its APK */
export const LATEST_RELEASE_API =
	"https://api.github.com/repos/HyperbolicTimeChamber/TV-TIME-SelfHosted-/releases/latest";
/** Its page — the fallback while the APK's address isn't known yet */
export const LATEST_RELEASE_PAGE =
	"https://github.com/HyperbolicTimeChamber/TV-TIME-SelfHosted-/releases/latest";

/** The channel this build checks for updates: CI's, or dev in a local dev build (test flow) */
export const UPDATE_CHANNEL: ReleaseChannel | null = (
	Object.values(ReleaseChannel) as string[]
).includes(RELEASE_CHANNEL)
	? (RELEASE_CHANNEL as ReleaseChannel)
	: // Web has no __DEV__ (and no updates)
		(globalThis as { __DEV__?: boolean }).__DEV__
		? ReleaseChannel.DEV
		: null;

/** FCM topic a channel's new-version pushes go to (CI sends `{ type: APP_UPDATE_MESSAGE }`) */
export const UPDATE_TOPIC: Record<ReleaseChannel, string> = {
	[ReleaseChannel.DEV]: "app-updates-dev",
	[ReleaseChannel.PROD]: "app-updates-prod",
};
/** Message of the callables' refusal of a build below the minimum (functions UPDATE_REQUIRED_MESSAGE) */
export const UPDATE_REQUIRED_MESSAGE = "update-required";
/** FCM data `type` of a new-version push */
export const APP_UPDATE_MESSAGE = "app_update";

/** FCM data `type` of notifyAirings' day-ahead correction push (functions NotificationType.AIRING) */
export const AIRING_MESSAGE = "airing";
/** FCM topic prefix: this device follows `title-{docId}` for every title it tracks (functions TITLE_TOPIC_PREFIX) */
export const TITLE_TOPIC_PREFIX = "title-";
/** One FCM instance may follow this many topics */
export const TITLE_TOPIC_MAX = 2000;
/** Topic (un)subscribes run this many at a time */
export const TITLE_TOPIC_BATCH = 5;
/** Android notification channel of the airing alerts */
export const AIRING_CHANNEL = "airings";
/** expo-background-task task that re-plans the alerts once a day */
export const AIRING_TASK = "airing-replan";
/** The daily task's minimum interval, in minutes (WorkManager; a minimum, not a schedule) */
export const AIRING_TASK_MINUTES = 24 * 60;
/** At most this many scheduled notifications (the reopen nudge included) */
export const AIRING_CAP = 60;
/** Re-plan waits this long after the last change (a mark burst plans once) */
export const AIRING_REPLAN_DEBOUNCE_MS = 3000;
/** First plan of a launch waits this long (the launch is busy) */
export const AIRING_LAUNCH_DELAY_MS = 5000;

/** What a scheduled alert is (notification `data.alert`; tap routing + notification_opened category) */
export enum AlertType {
	EPISODE = "episode",
	PREMIERE = "premiere",
	MOVIE = "movie",
	MOVIE_REMINDER = "movie_reminder",
	/** Overnight alerts of several titles, grouped at 9 am */
	MORNING = "morning",
	DIGEST = "digest",
	NUDGE = "nudge",
	/** Day before a season premiere */
	HEADSUP = "headsup",
	FINALE = "finale",
	SERIES_FINALE = "series_finale",
	SERIES_ENDED = "series_ended",
	NEW_SEASON = "new_season",
	DATE_CHANGED = "date_changed",
	DAILY = "daily",
	BACKLOG = "backlog",
	/** Alerts past the per-day cap, rolled into one */
	OVERFLOW = "overflow",
}

/** Stable notification ids: re-planning cancels / schedules by id, so it is idempotent */
export const ALERT_ID = {
	/** + docId + "-" + fire time (ms) */
	AIR: "air-",
	/** + local date YYYY-MM-DD */
	MORNING: "morning-",
	/** + local date of the Sunday */
	DIGEST: "digest-",
	/** + docId + "-" + release date */
	MOVIE: "movie-",
	/** + docId + "-" + release date */
	REMINDER: "reminder-",
	NUDGE: "reopen-nudge",
	HEADSUP: "headsup-",
	DAILY: "daily-",
	BACKLOG: "backlog-",
	OVERFLOW: "overflow-",
	/** + a key: one-off alerts (title ended, new season, moved air time) */
	EVENT: "evt-",
} as const;

/** Previously Watched: a local mark is replayed on page loads for this long */
export const HISTORY_CHANGE_KEEP_MS = 10 * 60_000;
/** A load begun this soon after a mark may still have read before its write (the row shows before it's saved) */
export const HISTORY_WRITE_LEAD_MS = 30_000;
/** A server-stamped watch may read this much older than the device's own time for it */
export const HISTORY_CLOCK_SKEW_MS = 60_000;

/** Buttons on an alert (notification action identifiers) */
export enum AlertAction {
	MARK_WATCHED = "mark_watched",
}
/** expo-notifications task that runs an alert's button with the app in the background or closed */
export const ALERT_ACTION_TASK = "alert-action";
/** Notification category prefix: one category per button label (letters, digits and _ only) */
export const ALERT_MARK_CATEGORY = "alert_mark";
/** A mark from an alert gives up after this long (a retry can't count twice, see onlyIfNext) */
export const ALERT_MARK_TIMEOUT_MS = 20_000;
/** Alert data: what a tapped "Mark watched" came to. Read by the patched Android builder (WatchloomMarkFeedback) */
export enum AlertMarkState {
	/** Shown without sound, gone by itself after a few seconds */
	DONE = "done",
}
/** Android can hand one tap to two listeners: the second answer within this time isn't shown */
export const ALERT_ANSWER_REPEAT_MS = 10_000;
/** Headless start: how long the saved session may take to come back */
export const ALERT_AUTH_WAIT_MS = 5_000;

/** What a tap on "Mark watched" came to */
export enum AlertMarkResult {
	MARKED = "marked",
	/** Watched already (here, on another device, or by an earlier tap): nothing written */
	ALREADY = "already",
	/** Not tracked any more: nothing written */
	NOT_TRACKED = "not_tracked",
	/** Signed out, or another account than the alert was planned for */
	SIGNED_OUT = "signed_out",
	FAILED = "failed",
}

/** Season bar of an episode alert: one letter per episode of the season */
export const SEASON_BAR = { WATCHED: "w", NEW: "n", REST: "o" } as const;
/** Longer seasons get no bar (the segments would be hairlines) */
export const SEASON_BAR_MAX = 60;
/** Episode rows an expanded alert has room for (Android cuts the card at 256dp) */
export const ALERT_LIST_ROWS = 3;
/** "Your Week Ahead": what its card is sent, more than it shows at once: a tapped day or "+N" shows the rest
 *  (WatchloomWeekCard.kt decides how much fits). Titles of a day (its COLUMNS), and days */
export const WEEK_DAY_TILES = 5;
export const WEEK_MAX_DAYS = 14;

/** Why the alerts are being planned */
export enum ReplanSource {
	FOREGROUND = "foreground",
	BACKGROUND = "background",
	PUSH = "push",
}

/** The APK a download is saved as (cache dir; replaced by each download) */
export const UPDATE_APK_FILE = "watchloom-update.apk";
/** Progress events are coalesced to this often (the notification can't redraw faster) */
export const UPDATE_PROGRESS_INTERVAL_MS = 500;
/** A startup read (app config, user flags) or an asked-for update check gives up after this */
export const STARTUP_READ_TIMEOUT_MS = 10_000;
/** How long Settings → Check for Updates says "You're up to date" before showing the version again */
export const UPDATE_CHECK_NOTE_MS = 4000;

/** Where Settings → Check for Updates stands */
export enum UpdateCheckState {
	IDLE = "idle",
	CHECKING = "checking",
	UP_TO_DATE = "up_to_date",
	FAILED = "failed",
}
/** Cards not out yet saved with the watchlist (soonest first), ready for a launch after they air */
export const PENDING_CARD_LIMIT = 40;
/** This many watchlist cards joining / leaving at once (a catch-up, launch or live) are applied as
 *  one list swap — no hold, grow-in or glide: animated, the catch-up's rows moved over a big
 *  distance and the screen shuffled for seconds */
export const WATCHLIST_BULK_CHANGE_CARDS = 5;
/** How cards joining the watchlist together come in (cardEntryMode) */
export enum CardEntryMode {
	/** Nothing joining */
	NONE = "none",
	/** One at a time: each grows in while the rows glide, the next only after that run is over */
	STAGED = "staged",
	/** A catch-up (WATCHLIST_BULK_CHANGE_CARDS or more): one list swap, no animation */
	SWAP = "swap",
}
/** One staged card's run: its grow-in and the rows' glide (400 ms) plus the list's flags clearing
 *  after them (200 ms), with a margin. The list is held still for this long — nothing else lands
 *  during the run */
export const CARD_ENTRY_RUN_MS = 800;
/** Cards still waiting to come in after this long all come in at once — a queue that keeps being
 *  restarted (live updates) can't leave cards hidden */
export const CARD_ENTRY_MAX_PENDING_MS = 20_000;
/** What keeps the watchlist still while the user is busy with it (utils/listHold) */
export enum HoldSource {
	TOUCH = "touch",
	SWIPE = "swipe",
	SCROLL = "scroll",
	FLING = "fling",
	SAVING = "saving",
}
/** The watchlist takes held-back changes this long after the user's last touch / scroll / saved mark */
export const LIST_QUIET_MS = 1000;
/** A touch / scroll whose end never came stops holding the watchlist after this */
export const LIST_HOLD_MAX_MS = 15_000;
/** The Profile page's gear: turns this far when tapped, most of it at once, */
export const GEAR_SPIN_DEG = 180;
export const GEAR_SPIN_MS = 500;
export const GEAR_SPIN_EASING = [0.23, 1, 0.32, 1] as const;
/** and Settings opens this far into it: opened at once, the page slid over a gear that had barely moved */
export const GEAR_OPEN_AFTER_MS = 200;
/** How long a hold-to-confirm button (deleting the account) is held before it acts */
export const HOLD_TO_CONFIRM_MS = 2000;
/** After the app resumes, the swipe pager is compared with the tab state once this has passed */
export const TAB_DESYNC_SETTLE_MS = 1000;
/** Pager position (in tabs: 1 = one full page) the tab state may differ by before it counts */
export const TAB_DESYNC_TOLERANCE = 0.05;

/** A watchlist card heals (Firestore re-read / refreshShow) only after staying on screen this
 *  long — cards scrolled past aren't worth a read or a call */
export const HEAL_VIEW_DWELL_MS = 600;

/** Android: threads RNFirebase runs callables on — must equal firebase.json
 *  react-native.android_task_executor_maximum_pool_size (a test checks) */
export const NATIVE_CALLABLE_THREADS = 10;
/** Of those, kept for calls the user is waiting on (search, add, marks…): background calls
 *  (refreshShow / heal addShow) can never take them */
export const FOREGROUND_RESERVED_THREADS = 7;

/** Stand-in "API key" meaning: no key — route TMDB calls through TMDB_PROXY_BASE */
export const TMDB_PROXY_KEY = "__tmdb_proxy__";

/** Mixpanel project token (app/.env; CI writes it). Unset → no tracking, so a fork never reports here */
export const MIXPANEL_TOKEN = process.env.EXPO_PUBLIC_MIXPANEL_TOKEN ?? "";
/** Mixpanel ingestion host — EU projects need https://api-eu.mixpanel.com. Unset → SDK default (US) */
export const MIXPANEL_SERVER_URL = process.env.EXPO_PUBLIC_MIXPANEL_SERVER_URL || undefined;

/** Mixpanel event names */
export enum AnalyticsEvent {
	APP_OPENED = "app_opened",
	EPISODE_MARKED_TRACKED = "episode_marked_tracked",
	/** An episode unwatched or its watch count lowered (debugs tracking-pointer bugs) */
	EPISODE_UNWATCHED = "episode_unwatched",
	EPISODE_TRACKING_SESSION_COMPLETED = "episode_tracking_session_completed",
	API_CALLED = "api_called",
	/** Aggregated Firestore reads / writes / deletes since the last flush */
	FIRESTORE_OPS = "firestore_ops",
	PAGE_VIEWED = "page_viewed",
	SIGN_UP_COMPLETED = "sign_up_completed",
	UPDATE_DRAWER_SHOWN = "update_drawer_shown",
	UPDATE_DRAWER_ACTION = "update_drawer_action",
	UPDATE_DOWNLOAD_FINISHED = "update_download_finished",
	/** First launch on a newer build */
	APP_UPDATED = "app_updated",
	/** The swipe pager's position disagreed with the tab state after the app resumed (diagnostic) */
	TAB_DESYNC = "tab_desync",
	/** The alert plan changed on this device (count scheduled / cancelled) */
	NOTIFICATION_SCHEDULED = "notification_scheduled",
	/** A local alert was tapped (category = AlertType) */
	NOTIFICATION_OPENED = "notification_opened",
	/** Something crashed and its error screen came up (area = screen / page) */
	ERROR_SCREEN_SHOWN = "error_screen_shown",
}

/** error_screen_shown keeps this much of the error's message */
export const ERROR_MESSAGE_MAX_CHARS = 200;

/** update_drawer_action `action` */
export enum UpdateDrawerAction {
	UPGRADE_NOW = "upgrade_now",
	RETRY = "retry",
	LATER = "later",
	CANCEL_DOWNLOAD = "cancel_download",
	INSTALL = "install",
	CLOSE_APP = "close_app",
}

/** update_download_finished `result` */
export enum UpdateDownloadResult {
	DONE = "done",
	FAILED = "failed",
	CANCELLED = "cancelled",
}

/** app_updated `source` */
export enum UpdateSource {
	DRAWER = "drawer",
	NOTIFICATION_OR_OTHER = "notification_or_other",
}

/** Mixpanel `client_platform` super property (backend adds cloud_function / script) */
export enum ClientPlatform {
	APP = "app",
	WEB = "web",
}

/** firestore_ops is sent at most this often (plus on background / tab hide) */
export const FIRESTORE_OPS_FLUSH_MS = 60 * 1000;
/** An account created this recently counts as a fresh sign-up on its first auth resolve */
export const SIGN_UP_WINDOW_MS = 10 * 60 * 1000;

/** app_opened `source` */
export enum AppOpenSource {
	ORGANIC = "organic",
	PUSH = "push",
	DEEP_LINK = "deep_link",
}

/** Offline (requireOnline refuses actions) only after this long offline without a break: Android's
 *  Wi-Fi ↔ cellular handover reports "not connected" for ~0.6 s */
export const OFFLINE_DELAY_MS = 2000;

/** Marks this far apart start a new episode_tracking_session */
export const TRACKING_SESSION_IDLE_MS = 5 * 60 * 1000;

/** Local Firebase Emulator Suite ports (firebase.json → emulators) — dev only */
export enum EmulatorPort {
	AUTH = 9099,
	FIRESTORE = 8080,
	FUNCTIONS = 5001,
}

/** Per-user subcollections the tracking delta sync reads (users/{uid}/…) */
export enum UserCollection {
	TRACKING = "tracking",
	/** One entry per deleted tracking doc (same id) — other devices drop their saved copy */
	TRACKING_DELETIONS = "trackingDeletions",
	/** tv / movie: every genre + keyword across the tracked titles, counted (CF-written) —
	 *  Watch History's filter choices */
	FACETS = "facets",
}

/** Server time of a tracking doc's last write — the delta listener reads only docs past it */
export const TRACKING_UPDATED_AT = "updatedAt";
/** Deletion log entries expire (Firestore TTL on `expireAt`) after this; a device last synced
 *  longer ago than the daily full fetch can't miss one */
export const TRACKING_DELETION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** The saved tracked ids are read again in full after this — well inside the deletion log's lifetime */
export const TRACKED_IDS_FULL_MS = 21 * 24 * 60 * 60 * 1000;
/** Delta listener starts this far before the last seen write (commit order vs timestamp order) */
export const TRACKING_SYNC_OVERLAP_MS = 60 * 1000;

/**
 * Words typed into Hall of Shame's filter search that don't spell a chip's label → the chips they
 * mean, revealed in their sections ("k drama" shows South Korea under COUNTRY and Drama under
 * GENRE). Keys: lower-case, letters / digits only. Genre names cover both TMDB lists (TV "Sci-Fi &
 * Fantasy", movie "Science Fiction"): only the ones the user's titles carry show. An alias with a
 * country (a regional genre) also offers one chip that turns its country + genre on together.
 * The regional part mirrors functions SEARCH_REGION_ALIASES — keep both in step.
 */
export interface FilterAlias {
	label: string;
	countries?: string[];
	genres?: string[];
	keywords?: string[];
}
const regional = (label: string, country: string, genre?: string): FilterAlias => ({
	label,
	countries: [country],
	...(genre ? { genres: [genre] } : {}),
});
const K_DRAMA = regional("K-Drama", "KR", "Drama");
const J_DRAMA = regional("J-Drama", "JP", "Drama");
const C_DRAMA = regional("C-Drama", "CN", "Drama");
const TW_DRAMA = regional("Taiwanese Drama", "TW", "Drama");
const THAI_DRAMA = regional("Thai Drama", "TH", "Drama");
const TURKISH_DRAMA = regional("Turkish Drama", "TR", "Drama");
const ANIME = regional("Anime", "JP", "Animation");
const DONGHUA = regional("Donghua", "CN", "Animation");
const TELENOVELA = regional("Telenovela", "MX", "Drama");
const BRITCOM = regional("Britcom", "GB", "Comedy");
const NORDIC_NOIR: FilterAlias = {
	label: "Nordic Noir",
	countries: ["SE", "DK", "NO", "IS", "FI"],
	genres: ["Crime"],
};
/** Country by what people call its people / language ("korean" → KR) */
const DEMONYMS: Record<string, string[]> = {
	KR: ["korean", "korea", "kr"],
	JP: ["japanese", "jp"],
	CN: ["chinese", "mandarin", "cn"],
	TW: ["taiwanese"],
	HK: ["hongkong", "cantonese", "hk"],
	TH: ["thai"],
	PH: ["filipino", "philippine", "pinoy"],
	ID: ["indonesian"],
	IN: ["indian", "hindi", "desi"],
	TR: ["turkish", "turkey"],
	GB: ["british", "uk", "english", "england", "brit", "brits"],
	US: ["american", "usa", "us", "america"],
	CA: ["canadian"],
	AU: ["australian", "aussie"],
	NZ: ["kiwi"],
	IE: ["irish"],
	FR: ["french"],
	DE: ["german"],
	ES: ["spanish", "spain"],
	IT: ["italian"],
	PT: ["portuguese"],
	NL: ["dutch"],
	BE: ["belgian"],
	SE: ["swedish"],
	NO: ["norwegian"],
	DK: ["danish"],
	FI: ["finnish"],
	IS: ["icelandic"],
	PL: ["polish"],
	RU: ["russian"],
	UA: ["ukrainian"],
	MX: ["mexican"],
	BR: ["brazilian"],
	AR: ["argentine", "argentinian"],
	CO: ["colombian"],
	IL: ["israeli"],
	EG: ["egyptian"],
	ZA: ["southafrican"],
	NG: ["nigerian", "nollywood"],
};
/** Genre synonyms → TMDB genre names (TV and movie lists) */
const GENRE_WORDS: Array<[string[], string[]]> = [
	[
		["scifi", "sf", "sciencefiction", "space"],
		["Sci-Fi & Fantasy", "Science Fiction"],
	],
	[
		["fantasy", "magic"],
		["Sci-Fi & Fantasy", "Fantasy"],
	],
	[
		["action", "actionadventure"],
		["Action & Adventure", "Action"],
	],
	[["adventure"], ["Action & Adventure", "Adventure"]],
	[
		["war", "military", "politics", "political"],
		["War & Politics", "War"],
	],
	[["cartoon", "cartoons", "animated", "animation"], ["Animation"]],
	[
		["docs", "doc", "docu", "docuseries", "documentaries", "documentary", "truecrime"],
		["Documentary"],
	],
	[["sitcom", "sitcoms", "comedies", "funny"], ["Comedy"]],
	[
		["kids", "children", "childrens", "family"],
		["Kids", "Family"],
	],
	[["reality", "realitytv", "gameshow"], ["Reality"]],
	[
		["thriller", "thrillers", "suspense"],
		["Thriller", "Mystery", "Crime"],
	],
	[
		["detective", "whodunit", "mysteries"],
		["Mystery", "Crime"],
	],
	[["romance", "romantic", "love"], ["Romance"]],
	[["scary", "horror", "slasher"], ["Horror"]],
	[
		["history", "historical", "period"],
		["History", "War & Politics"],
	],
	[["musical", "musicals", "music"], ["Music"]],
	[["soap", "soaps", "soapopera"], ["Soap"]],
	[["talkshow", "latenight"], ["Talk"]],
	[["western", "westerns", "cowboy"], ["Western"]],
	[["telefilm", "tvmovie"], ["TV Movie"]],
];
/** Common words for TMDB keywords whose own names read differently */
const KEYWORD_WORDS: Array<[string[], string[]]> = [
	[["romcom", "romcoms"], ["romantic comedy"]],
	[
		["superhero", "superheroes", "capes"],
		["superhero", "based on comic"],
	],
	[
		["timetravel", "timeloop"],
		["time travel", "time loop"],
	],
	[["zombie", "zombies", "undead"], ["zombie"]],
	[["vampire", "vampires"], ["vampire"]],
	[
		["isekai", "anotherworld"],
		["isekai", "isekai (another world)"],
	],
	[
		["shonen", "shounen"],
		["shounen", "shonen"],
	],
	[
		["shojo", "shoujo"],
		["shoujo", "shojo"],
	],
	[["seinen"], ["seinen"]],
	[
		["mecha", "robots"],
		["mecha", "robot"],
	],
	[
		["dystopia", "dystopian", "postapocalyptic"],
		["dystopia", "post-apocalyptic future"],
	],
	[["miniseries", "limitedseries"], ["miniseries"]],
	[["basedonbook", "bookadaptation", "novel"], ["based on novel or book"]],
	[["basedonmanga", "manga"], ["based on manga"]],
	[["basedontruestory", "truestory"], ["based on true story"]],
	[["coming of age", "comingofage"], ["coming of age"]],
	[["highschool", "school"], ["high school"]],
	[["serialkiller"], ["serial killer"]],
	[["heist", "heists"], ["heist"]],
	[["lgbt", "lgbtq", "queer", "gay"], ["lgbt"]],
];
const buildFilterAliases = (): Record<string, FilterAlias> => {
	const out: Record<string, FilterAlias> = {};
	const squashKey = (k: string) => k.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
	const add = (key: string, alias: FilterAlias) => {
		const k = squashKey(key);
		const had = out[k];
		// Two tables naming one word ("romance": genre + keyword) → both shown
		out[k] = had
			? {
					label: had.label,
					countries: [...new Set([...(had.countries ?? []), ...(alias.countries ?? [])])],
					genres: [...new Set([...(had.genres ?? []), ...(alias.genres ?? [])])],
					keywords: [...new Set([...(had.keywords ?? []), ...(alias.keywords ?? [])])],
				}
			: alias;
	};
	for (const [code, words] of Object.entries(DEMONYMS))
		for (const w of words) add(w, { label: w, countries: [code] });
	for (const [words, genres] of GENRE_WORDS) for (const w of words) add(w, { label: w, genres });
	for (const [words, keywords] of KEYWORD_WORDS)
		for (const w of words) add(w, { label: w, keywords });
	// Regional genres last: their label / apply chip win over a demonym of the same word
	const regions: Array<[string[], FilterAlias]> = [
		[["kdrama", "kdramas", "koreandrama", "koreandramas", "koreanseries", "koreanshow"], K_DRAMA],
		[["jdrama", "jdramas", "japanesedrama", "japanesedramas"], J_DRAMA],
		[["cdrama", "cdramas", "chinesedrama", "chinesedramas"], C_DRAMA],
		[["twdrama", "twdramas", "taiwanesedrama", "taiwanesedramas"], TW_DRAMA],
		[["thaidrama", "thaidramas", "lakorn", "thaibl"], THAI_DRAMA],
		[["turkishdrama", "turkishdramas", "turkishseries", "dizi"], TURKISH_DRAMA],
		[["anime", "japaneseanimation"], ANIME],
		[["donghua", "chineseanimation", "chineseanime"], DONGHUA],
		[["bollywood"], regional("Bollywood", "IN")],
		[["telenovela", "telenovelas", "novela"], TELENOVELA],
		[["britcom", "britishcomedy"], BRITCOM],
		[["nordicnoir", "scandinoir", "scandi"], NORDIC_NOIR],
		[["kmovie", "koreanmovie", "koreanfilm"], regional("Korean Film", "KR")],
		[["jmovie", "japanesemovie", "japanesefilm"], regional("Japanese Film", "JP")],
	];
	for (const [words, alias] of regions)
		for (const w of words) {
			const k = squashKey(w);
			out[k] = { ...alias, keywords: out[k]?.keywords };
		}
	return out;
};
export const FILTER_ALIASES: Record<string, FilterAlias> = buildFilterAliases();

/** facets/{mediaType}{FACET_INDEX_SUFFIX} ("tvIndex"): title id → its facet codes — the filter
 *  drawer hides choices no title shares with the ones picked. Mirrors functions */
export const FACET_INDEX_SUFFIX = "Index";
/** Keywords per title the index keeps (functions FACET_INDEX_KEYWORDS) */
export const FACET_INDEX_KEYWORDS = 8;
export enum FacetCode {
	GENRE = "g:",
	COUNTRY = "c:",
	STUDIO = "s:",
	KEYWORD = "k:",
}

/** Country chip names (TMDB origin_country codes); a code not listed shows as the code */
export const COUNTRY_NAMES: Record<string, string> = {
	US: "United States",
	GB: "United Kingdom",
	CA: "Canada",
	AU: "Australia",
	NZ: "New Zealand",
	IE: "Ireland",
	KR: "South Korea",
	JP: "Japan",
	CN: "China",
	TW: "Taiwan",
	HK: "Hong Kong",
	TH: "Thailand",
	PH: "Philippines",
	ID: "Indonesia",
	MY: "Malaysia",
	SG: "Singapore",
	VN: "Vietnam",
	IN: "India",
	PK: "Pakistan",
	TR: "Turkey",
	IL: "Israel",
	EG: "Egypt",
	ZA: "South Africa",
	NG: "Nigeria",
	FR: "France",
	DE: "Germany",
	ES: "Spain",
	IT: "Italy",
	PT: "Portugal",
	NL: "Netherlands",
	BE: "Belgium",
	CH: "Switzerland",
	AT: "Austria",
	SE: "Sweden",
	NO: "Norway",
	DK: "Denmark",
	FI: "Finland",
	IS: "Iceland",
	PL: "Poland",
	CZ: "Czechia",
	HU: "Hungary",
	RO: "Romania",
	GR: "Greece",
	RU: "Russia",
	UA: "Ukraine",
	MX: "Mexico",
	BR: "Brazil",
	AR: "Argentina",
	CO: "Colombia",
	CL: "Chile",
	PE: "Peru",
	VE: "Venezuela",
};

/** Longest search the "Other Countries" sheet takes */
export const COUNTRY_SEARCH_MAX_LENGTH = 40;

/** Where to Watch countries (TMDB's /watch/providers/regions list): ISO 3166-1 code -> English
 *  name. Static because Hermes has no reliable Intl.DisplayNames. A code not listed falls back to
 *  COUNTRY_NAMES, then shows as the code */
export const WATCH_REGION_NAMES: Record<string, string> = {
	AE: "United Arab Emirates",
	AG: "Antigua and Barbuda",
	AL: "Albania",
	AR: "Argentina",
	AT: "Austria",
	AU: "Australia",
	AZ: "Azerbaijan",
	BA: "Bosnia and Herzegovina",
	BB: "Barbados",
	BE: "Belgium",
	BG: "Bulgaria",
	BH: "Bahrain",
	BM: "Bermuda",
	BO: "Bolivia",
	BR: "Brazil",
	BS: "Bahamas",
	BY: "Belarus",
	BZ: "Belize",
	CA: "Canada",
	CH: "Switzerland",
	CL: "Chile",
	CO: "Colombia",
	CR: "Costa Rica",
	CV: "Cape Verde",
	CY: "Cyprus",
	CZ: "Czechia",
	DE: "Germany",
	DK: "Denmark",
	DO: "Dominican Republic",
	DZ: "Algeria",
	EC: "Ecuador",
	EE: "Estonia",
	EG: "Egypt",
	ES: "Spain",
	FI: "Finland",
	FJ: "Fiji",
	FR: "France",
	GB: "United Kingdom",
	GF: "French Guiana",
	GG: "Guernsey",
	GH: "Ghana",
	GI: "Gibraltar",
	GQ: "Equatorial Guinea",
	GR: "Greece",
	GT: "Guatemala",
	HK: "Hong Kong",
	HN: "Honduras",
	HR: "Croatia",
	HU: "Hungary",
	ID: "Indonesia",
	IE: "Ireland",
	IL: "Israel",
	IN: "India",
	IQ: "Iraq",
	IS: "Iceland",
	IT: "Italy",
	JM: "Jamaica",
	JO: "Jordan",
	JP: "Japan",
	KE: "Kenya",
	KR: "South Korea",
	KW: "Kuwait",
	LB: "Lebanon",
	LC: "Saint Lucia",
	LI: "Liechtenstein",
	LT: "Lithuania",
	LU: "Luxembourg",
	LV: "Latvia",
	LY: "Libya",
	MA: "Morocco",
	MC: "Monaco",
	MD: "Moldova",
	ME: "Montenegro",
	MK: "North Macedonia",
	MT: "Malta",
	MU: "Mauritius",
	MX: "Mexico",
	MY: "Malaysia",
	MZ: "Mozambique",
	NE: "Niger",
	NG: "Nigeria",
	NI: "Nicaragua",
	NL: "Netherlands",
	NO: "Norway",
	NP: "Nepal",
	NZ: "New Zealand",
	OM: "Oman",
	PA: "Panama",
	PE: "Peru",
	PF: "French Polynesia",
	PG: "Papua New Guinea",
	PH: "Philippines",
	PK: "Pakistan",
	PL: "Poland",
	PS: "Palestine",
	PT: "Portugal",
	PY: "Paraguay",
	QA: "Qatar",
	RO: "Romania",
	RS: "Serbia",
	RU: "Russia",
	SA: "Saudi Arabia",
	SC: "Seychelles",
	SE: "Sweden",
	SG: "Singapore",
	SI: "Slovenia",
	SK: "Slovakia",
	SM: "San Marino",
	SN: "Senegal",
	SV: "El Salvador",
	TC: "Turks and Caicos Islands",
	TH: "Thailand",
	TN: "Tunisia",
	TR: "Turkey",
	TT: "Trinidad and Tobago",
	TW: "Taiwan",
	TZ: "Tanzania",
	UA: "Ukraine",
	UG: "Uganda",
	US: "United States",
	UY: "Uruguay",
	VA: "Vatican City",
	VE: "Venezuela",
	XK: "Kosovo",
	YE: "Yemen",
	ZA: "South Africa",
	ZM: "Zambia",
	ZW: "Zimbabwe",
};

/** Corner radius of list cards — watchlist rows match the calendar cards */
export const CARD_RADIUS = 16;
/** From this size in both directions two pages sit side by side (open foldable, tablet); also in plugins/withFoldableRotation.js */
export const WIDE_MIN_DP = 600;


/** Which tracked titles get episode alerts */
export enum EpisodeScope {
	/** Watching / rewatching and caught up (the default) */
	CAUGHT_UP = "caughtUp",
	/** Watching / rewatching, caught up or not */
	WATCHING = "watching",
	/** Every tracked, unpaused show */
	TRACKED = "tracked",
}

/** What quiet hours do with an alert that lands inside them */
export enum QuietMode {
	/** Wait for the morning hour (several titles arrive as one) */
	DEFER = "defer",
	/** Drop it */
	DROP = "drop",
	/** Premieres, finales and movie releases still arrive; the rest wait */
	IMPORTANT = "important",
}

export enum PictureStyle {
	RICH = "rich",
	PLAIN = "plain",
}

/** What the weekly digest's card looks like (the values are read by WatchloomWeekCard.kt) */
export enum DigestLayout {
	/** A column per day, its posters piled up under it */
	STRIP = "strip",
	/** A row per day */
	DAYS = "days",
}

export enum AlertPriority {
	HIGH = "high",
	DEFAULT = "default",
	LOW = "low",
}

export enum LockVisibility {
	PUBLIC = "public",
	PRIVATE = "private",
	SECRET = "secret",
}

/** The one-tap alert bundles of Settings → Notifications; CUSTOM = switches no bundle matches */
export enum NotifyPreset {
	ESSENTIAL = "essential",
	BALANCED = "balanced",
	EVERYTHING = "everything",
	CUSTOM = "custom",
}

/** Previously Watched, rows per fetch: the app scrolls back through them, the web only reads the newest */
export const HISTORY_PAGE = { episodes: 20, movies: 10 } as const;
export const HISTORY_PAGE_WEB = { episodes: 5, movies: 5 } as const;
/** Kept on the phone for the day, newest first: scrolling back over these after a restart reads nothing */
export const HISTORY_SAVED_ROWS = { episodes: 60, movies: 30 } as const;
/** Previously Watched rows the Watch List opens with */
export const PREV_WATCHED_CACHE_SIZE = 30;

/** Statuses the Watch List shows */
export const ACTIVE_WATCH_STATUSES: readonly WatchStatus[] = [
	WatchStatus.WATCHING,
	WatchStatus.REWATCHING,
	WatchStatus.PLAN_TO_WATCH,
];

/** The Home lists the filter button serves */
export enum HomeList {
	WATCHLIST = "watchlist",
	UPCOMING = "upcoming",
}

/** Home filter: docs per page of the one-type query (paged by document id) */
export const TRACKING_TYPE_PAGE_SIZE = 200;

/** Home filter button: one run of its morph, open ↔ closed (ms) */
export const FILTER_ANIM_MS = 420;
/** Room a list leaves at its end so the last card clears the filter button */
export const FILTER_BUTTON_CLEARANCE = 80;

/** The filter's choices, top to bottom (the nearest to the button last) */
export const FILTER_CHOICES: ReadonlyArray<{ key: MediaFilter; label: string; icon: IconName }> = [
	{ key: MediaFilter.ALL, label: "All", icon: IconName.GRID },
	{ key: MediaFilter.TV, label: "TV", icon: IconName.TV },
	{ key: MediaFilter.MOVIE, label: "Movies", icon: IconName.FILM },
];

interface EndOfListText {
	subtitle: string;
	tagline: string;
	button: string;
}

/** "All caught up" card, by filter (title is "Yay!" for all) */
export const END_OF_LIST_TEXT: Record<MediaFilter, EndOfListText> = {
	[MediaFilter.ALL]: {
		subtitle: "You're all caught up.",
		tagline: "Now don't go getting productive on us. Add some more things to watch.",
		button: "+ Add Shows & Movies",
	},
	[MediaFilter.TV]: {
		subtitle: "You're all caught up on shows.",
		tagline: "Whatever will you do with your evenings? Add some more shows to watch.",
		button: "+ Add Shows",
	},
	[MediaFilter.MOVIE]: {
		subtitle: "You're all caught up on movies.",
		tagline: "The popcorn's getting cold. Add some more movies to watch.",
		button: "+ Add Movies",
	},
};

/** Upcoming with nothing (of the picked type), by filter */
export const UPCOMING_EMPTY_CARD_TITLE = "Nothing Upcoming to Watch?";
export const UPCOMING_EMPTY_CARD_TEXT: Record<MediaFilter, EndOfListText> = {
	[MediaFilter.ALL]: {
		subtitle: "Aw. Who saw that coming?",
		tagline: "Your schedule's as empty as a cancelled show's future. Add something now. Trust us.",
		button: "+ Add Shows & Movies",
	},
	[MediaFilter.TV]: {
		subtitle: "Aw. No shows on the horizon.",
		tagline: "Your schedule's as empty as a cancelled show's future. Add something now. Trust us.",
		button: "+ Add Shows",
	},
	[MediaFilter.MOVIE]: {
		subtitle: "Aw. No movies on the horizon.",
		tagline:
			"Your movie nights are as empty as a cancelled show's future. Add something now. Trust us.",
		button: "+ Add Movies",
	},
};

/** Offline with pages missing and nothing saved for the picked type */
export const FILTER_OFFLINE_TEXT: Record<MediaType, string> = {
	[MediaType.TV]: "Connect to see all your shows",
	[MediaType.MOVIE]: "Connect to see all your movies",
};

/** Font scale limit of a list card's one-row tags: past it "Currently Watching" pushed the percent off the card */
export const COMPACT_PILL_MAX_SCALE = 1.1;
