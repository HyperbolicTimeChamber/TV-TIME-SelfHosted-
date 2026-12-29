export interface CrashCopy {
	title: string;
	message: string;
}

/** A whole screen (or the app) broke */
export const CRASH_COPY: CrashCopy = {
	title: "That one knocked us out",
	message: "Something broke on this screen. Your shows and watch history are safe.",
};

/** One of the main tabs broke; the tab bar is still there */
export const tabCrashCopy = (tab: string): CrashCopy => ({
	title: `${tab} needs a minute`,
	message: "Something broke in this tab. The others still work.",
});

/** Web: a page's code couldn't load without a connection */
export const OFFLINE_PAGE_COPY: CrashCopy = {
	title: "You're offline",
	message: "This page hasn't been opened here before. Connect to the internet and try again.",
};

/** Web: a page's code failed to load (offline, or a newer version replaced it). React keeps that
 *  failure, so only a reload gets the page */
export const isPageLoadError = (error: Error): boolean =>
	/dynamically imported module|importing a module script failed|unable to preload css/i.test(
		error.message,
	);
