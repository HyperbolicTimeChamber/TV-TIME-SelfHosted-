/**
 * Watch List: scrolling up through Previously Watched never ends. Older rows are fetched ahead and kept back, and join
 * the list while it stands still: on Android the list makes up for rows above by setting its scroll, which stops a
 * fling dead
 */

/** Above the first row, for the spinner: seen only by getting to the top before the next rows are in */
export const HISTORY_ROOM = 56;
/** Rows that join at once */
export const HISTORY_REVEAL_ROWS = 20;
/** Screens left above the view when the next rows are wanted */
const NEAR_SCREENS = 2;
/** Scrolled this far up past "What's Up Next": opening the list, or going down it, asks for nothing */
const INTO_HISTORY_PX = 40;

/** Close enough to the oldest row to want more. `upNextY`: where "What's Up Next" sits, 0 = not known */
export function nearOldest(scrollY: number, listH: number, upNextY: number): boolean {
	"worklet";
	return listH > 0 && upNextY > 0 && scrollY < upNextY - INTO_HISTORY_PX && scrollY < listH * NEAR_SCREENS;
}

/** What to do about older rows right now */
export function historyStep(s: {
	near: boolean;
	/** No finger scrolling, no fling, no jump, nothing just added */
	still: boolean;
	/** Loaded rows not in the list yet */
	hidden: number;
	/** The server has more */
	hasMore: boolean;
	loading: boolean;
	/** The last load brought nothing (offline): not again until the next scroll */
	gaveUp: boolean;
}): { reveal: boolean; load: boolean } {
	return {
		reveal: s.near && s.still && s.hidden > 0,
		load: s.near && s.hasMore && !s.loading && !s.gaveUp && s.hidden < HISTORY_REVEAL_ROWS,
	};
}
