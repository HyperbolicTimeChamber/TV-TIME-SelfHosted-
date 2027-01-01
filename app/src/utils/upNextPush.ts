import { UP_NEXT_TITLE, rowKey } from "./watchlistList";

/**
 * Watch List: a row joining Previously Watched makes its room upwards. "What's Up Next" stays where it is on screen and
 * the history above slides up, by scrolling the list as far as the row pushed "What's Up Next" down
 */

/** One scroll making room: from `from`, by `by` px */
export type PushRun = { from: number; by: number };
export const NO_RUN: PushRun = { from: 0, by: 0 };

/**
 * How far "What's Up Next" is moved down by now: as far as the list has really scrolled, not as far as it was told to.
 * A scroll reaches the screen a frame after a row's own move, and the cards shook by that
 */
export function pushedBy(run: PushRun, scrollY: number): number {
	"worklet";
	return Math.min(run.by, Math.max(0, scrollY - run.from));
}

const UP_NEXT_KEY = rowKey({ type: "sectionHeader", title: UP_NEXT_TITLE });

/** "What's Up Next" and everything under it */
export function inUpNext(key: string | undefined): boolean {
	return !!key && (key === UP_NEXT_KEY || key === "caughtUp" || key.startsWith("show_"));
}
