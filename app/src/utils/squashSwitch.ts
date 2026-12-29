/**
 * On / off switch (app + web). The thumb stretches and thins as it crosses, squashes up against the far end,
 * fuller for a moment, and settles round. Its front edge goes at once and stops dead (never out of the track); the
 * back one leaves later, which is the stretch, and arrives with too much speed, which is the squash
 */
export const SWITCH_LEAD = { mass: 1, stiffness: 900, damping: 60 } as const;
export const SWITCH_TRAIL = { mass: 1, stiffness: 300, damping: 13 } as const;
/** Without it the edges cross almost together: the thumb grew 1 px and the whole thing read as a plain slide */
export const SWITCH_TRAIL_DELAY_MS = 70;

export const SWITCH_W = 50;
export const SWITCH_H = 30;
export const SWITCH_PAD = 3;
export const THUMB = SWITCH_H - 2 * SWITCH_PAD;
/** A switch has settled by now: for a change that takes its page down with it, which waits this long */
export const SWITCH_SETTLED_MS = 560;
/** Track colour change */
export const SWITCH_FADE_MS = 180;

/** Height at full stretch / full squash (1 = round); the squash may only grow into the track's padding */
const THIN = 0.74;
const FULL = 1.16;
/** Stretched / squashed by this share of its width = all the way */
const STRETCH_FULL = 0.6;
const SQUASH_FULL = 0.18;

/** The thumb's left and right edge, at rest */
export function thumbEdges(on: boolean): { left: number; right: number } {
	const left = on ? SWITCH_W - SWITCH_PAD - THUMB : SWITCH_PAD;
	return { left, right: left + THUMB };
}

/** The thumb's height (1 = round) at this width */
export function thumbHeight(width: number): number {
	"worklet";
	const by = width / THUMB - 1;
	return by >= 0
		? 1 - (1 - THIN) * Math.min(1, by / STRETCH_FULL)
		: 1 + (FULL - 1) * Math.min(1, -by / SQUASH_FULL);
}
