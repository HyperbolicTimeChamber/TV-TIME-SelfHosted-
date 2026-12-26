/**
 * Watch List: older Previously Watched rows load by pulling past the top. The room to pull into is part of the
 * list's own content (its top padding), so the finger drags it like any scroll and pushing back up closes it; only
 * letting go while it is open far enough loads. The list never rests inside it
 */

/** Room above the first row (px) */
export const PULL_ROOM = 120;
/** Open this much when the finger lifts → load */
export const PULL_TRIGGER = 76;
/** Kept open while the page loads (the spinner's room) */
export const PULL_HOLD = 56;

/** How far the room is open at this scroll offset */
export function pulledBy(scrollY: number): number {
	"worklet";
	return Math.max(0, Math.min(PULL_ROOM, PULL_ROOM - scrollY));
}

/** Finger lifted here: load older rows? */
export function loadsOnRelease(scrollY: number): boolean {
	return pulledBy(scrollY) >= PULL_TRIGGER;
}

/** Where the list comes to rest from here, or null if it is fine where it is */
export function restOffset(scrollY: number, loading: boolean): number | null {
	const rest = loading ? PULL_ROOM - PULL_HOLD : PULL_ROOM;
	return scrollY < rest - 0.5 ? rest : null;
}
