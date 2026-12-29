/**
 * The picked-up card of a reorderable list (app + web). The held side stays under the finger; the free side
 * hangs a little and trails the drag on a spring. Held in the middle there is no free side: it keeps a small
 * tilt and wobbles about it while it is dragged.
 * Angles are degrees, clockwise (right side down) positive.
 */

/** This much of the card each side of its middle counts as a middle hold (0 = middle, 1 = edge) */
const MIDDLE_ZONE = 0.22;
/** The tilt a middle hold rests at */
const MIDDLE_TILT = -1.6;
/** How far the free side hangs, held just off the middle … held at the edge */
const SAG_MIN = 0.8;
const SAG_MAX = 2.4;
/** The most a fast drag tilts the card on top of that */
const LEAD_MAX = 11;
/** The free side this far (px) behind the finger is most of the way there */
const LAG_FULL = 50;
/** A middle hold rocks this much each way at most, once over and back every WOBBLE_EVERY px of drag */
const WOBBLE_MAX = 3;
const WOBBLE_EVERY = 150;
/** Cards next to the lifted one move away from it, less the further they are (px) */
const PART_BY = [9, 5, 2];

/** The free side's spring: a little loose, so it swings once when the finger stops */
export const LAG_SPRING = { mass: 1, stiffness: 170, damping: 14 } as const;
export const LIFT_SPRING = { mass: 1, stiffness: 420, damping: 24 } as const;
export const LIFT_SCALE = 1.05;
/** Back down on the drop: done before the list settles (react-native-reorderable-list: 200 ms) */
export const SETTLE_MS = 180;

/** Where a card is held: -1 its left edge, 0 its middle, 1 its right edge */
export function gripAt(x: number, width: number): number {
	"worklet";
	if (width <= 0) return 0;
	return Math.max(-1, Math.min(1, (x / width) * 2 - 1));
}

/** How much of a side hold it is: 0 anywhere in the middle zone, growing to ±1 at the edges */
export function sideOf(grip: number): number {
	"worklet";
	const past = Math.abs(grip) - MIDDLE_ZONE;
	return past <= 0 ? 0 : (Math.sign(grip) * past) / (1 - MIDDLE_ZONE);
}

/** Held still */
export function restTilt(grip: number): number {
	"worklet";
	const side = sideOf(grip);
	if (side === 0) return MIDDLE_TILT;
	return -Math.sign(side) * (SAG_MIN + (SAG_MAX - SAG_MIN) * Math.abs(side));
}

/** Dragged: `lag` = how far (px) the finger is below the trailing side */
export function leadTilt(grip: number, lag: number): number {
	"worklet";
	return sideOf(grip) * LEAD_MAX * Math.tanh(lag / LAG_FULL);
}

/** Dragged by the middle: it rocks as it travels (`y` = the drag so far), more the faster, and dies out with
 *  the lag when the finger stops. Nothing for a side hold: that one leads */
export function wobbleTilt(grip: number, y: number, lag: number): number {
	"worklet";
	if (sideOf(grip) !== 0) return 0;
	return WOBBLE_MAX * Math.tanh(lag / LAG_FULL) * Math.sin((y / WOBBLE_EVERY) * 2 * Math.PI);
}

/** The whole tilt of a held card */
export function heldTilt(grip: number, y: number, lag: number): number {
	"worklet";
	return restTilt(grip) + leadTilt(grip, lag) + wobbleTilt(grip, y, lag);
}

/** How far a card `distance` places below (+) or above (-) the lifted one moves away from it */
export function partBy(distance: number): number {
	"worklet";
	if (distance === 0) return 0;
	return Math.sign(distance) * (PART_BY[Math.abs(distance) - 1] ?? 0);
}

/** A row's place below (+) / above (-) the lifted one, while row `from` is over place `to` (0 = the lifted one) */
export function distanceFromLifted(index: number, from: number, to: number): number {
	"worklet";
	if (index === from) return 0;
	let place = index;
	if (index > from && index <= to) place = index - 1;
	else if (index < from && index >= to) place = index + 1;
	return place - to;
}
