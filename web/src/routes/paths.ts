import { MediaType } from "@app/enums";

/** Web routes — mirror the app's screens; /show/... also matches share links */
/** Search page URL param: the All / TV / Movies filter, so coming back from a title keeps it */
export const SEARCH_TYPE_PARAM = "type";

/** Search page URL param: the start page's Trending (left out) / Upcoming switch */
export const SEARCH_TAB_PARAM = "tab";

export const Paths = {
	ROOT: "/",
	LOGIN: "/login",
	HOME: "/home",
	UPCOMING: "/home/upcoming",
	CALENDAR: "/calendar",
	SEARCH: "/search",
	SEARCH_INPUT: "/search/input",
	PROFILE: "/profile",
	SETTINGS: "/profile/settings",
	APPEARANCE: "/profile/settings/appearance",
	NOTIFICATIONS: "/profile/settings/notifications",
	PROFILE_PREFS: "/profile/settings/profile",
	HOME_PREFS: "/profile/settings/home",
	CALENDAR_PREFS: "/profile/settings/calendar",
	WATCH_HISTORY: "/profile/history",
	IMPORT: "/profile/import",
	LISTS: "/profile/lists",
	LIST: "/profile/lists/:listId",
	SHOW: "/show/:mediaType/:tmdbId",
} as const;

export const listPath = (listId: string) => `/profile/lists/${listId}`;

export const showPath = (mediaType: MediaType, tmdbId: number) =>
	`/show/${mediaType === MediaType.MOVIE ? "movie" : "tv"}/${tmdbId}`;
