/**
 * The end of a fling: Android goes on moving a page by less than anyone sees, and spends the next tap on stopping it.
 * Below this speed the page is stopped for it, so the tap lands
 */
const DRIFT_PX_PER_MS = 0.06;
/** Measured over this long: single scroll events come too unevenly */
const DRIFT_WINDOW_MS = 48;

export interface DriftPoint {
	y: number;
	at: number;
}

/** The next point to measure from, or null when the page has come to a drift. `from`: null right after the finger left */
export function nextDriftPoint(from: DriftPoint | null, y: number, at: number): DriftPoint | null {
	"worklet";
	if (!from) return { y, at };
	const ms = at - from.at;
	if (ms < DRIFT_WINDOW_MS) return from;
	return Math.abs(y - from.y) / ms < DRIFT_PX_PER_MS ? null : { y, at };
}

/** A touch the page's scroll took on its way down, let go this soon and without moving, was a tap */
const TAP_MS = 300;
const TAKEN_AT_ONCE_MS = 60;
const STILL_PX = 1;
const STILL_PX_PER_MS = 0.05;

/** Android's scroll takes a touch for itself while its edge stretch settles: was this one meant for the row? */
export function wasTap(touch: {
	downAt: number;
	takenAt: number;
	upAt: number;
	movedY: number;
	velocityY: number;
}): boolean {
	return (
		touch.takenAt - touch.downAt < TAKEN_AT_ONCE_MS &&
		touch.upAt - touch.downAt < TAP_MS &&
		Math.abs(touch.movedY) <= STILL_PX &&
		Math.abs(touch.velocityY) < STILL_PX_PER_MS
	);
}
