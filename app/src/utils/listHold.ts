import { HoldSource, LIST_HOLD_MAX_MS, LIST_QUIET_MS } from "../enums";

/**
 * Whether the user is busy with a list (a finger on it, swiping, scrolling, a mark saving), and for how long after.
 * Read when the list's data changes, so touching it renders nothing by itself
 */
export function createListHold(now: () => number = () => Date.now()) {
	const since = new Map<HoldSource, number>();
	let lastUsed = -Infinity;
	return {
		start(source: HoldSource) {
			lastUsed = now();
			since.set(source, lastUsed);
		},
		end(source: HoldSource) {
			if (since.delete(source)) lastUsed = now();
		},
		/** Used just now, with no start / end of its own (a wheel scroll) */
		note() {
			lastUsed = now();
		},
		/** Ms until the list can change: 0 = now. A source whose end never came stops counting after LIST_HOLD_MAX_MS */
		quietIn(): number {
			const t = now();
			// A time ahead of now (the clock was set back) doesn't count: it would hold until then
			const within = (at: number, ms: number) => t >= at && t - at < ms;
			for (const at of since.values()) if (within(at, LIST_HOLD_MAX_MS)) return LIST_QUIET_MS;
			return within(lastUsed, LIST_QUIET_MS) ? lastUsed + LIST_QUIET_MS - t : 0;
		},
	};
}

/** The Watch List's (one on screen at a time) */
export const watchlistHold = createListHold();
