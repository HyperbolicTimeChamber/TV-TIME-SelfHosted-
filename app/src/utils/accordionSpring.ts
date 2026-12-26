/**
 * How a dropdown opens and closes (app + web): a spring that runs a little past its end. Open, the content stretches
 * past its height and comes back; shut, what is below is pulled up a touch and comes back
 */
export const ACCORDION_SPRING = { mass: 1, stiffness: 320, damping: 22 } as const;
/** Going past the end by all of 1 would be this far: the same few px for a short dropdown and a long one */
const OVERSHOOT_PX = 110;
/** Shorter content than this gives less */
const FULL_GIVE_H = 60;

/** The corners above a dropdown turn between these points of the spring; the closing rebound stays under the first */
const CORNER_ROUND_AT = 0.02;
const CORNER_SQUARE_AT = 0.06;

/**
 * Bottom corners of a card whose dropdown hangs under it: square while it does, round again once it is all but in.
 * Not at the spring's end, which comes only after the bounce
 */
export function cornerAbove(progress: number, radius: number) {
	"worklet";
	const out = (progress - CORNER_ROUND_AT) / (CORNER_SQUARE_AT - CORNER_ROUND_AT);
	return radius * (1 - Math.min(1, Math.max(0, out)));
}

/** The box around the content (`height` tall in full) at a point of the spring: 0 = shut, 1 = open */
export function accordionBox(progress: number, height: number) {
	"worklet";
	const give = OVERSHOOT_PX * Math.min(1, height / FULL_GIVE_H);
	const past = progress > 1 ? (progress - 1) * give : 0;
	return {
		height: Math.min(1, Math.max(0, progress)) * height + past,
		/** The content fills the extra height */
		stretch: height > 0 ? 1 + past / height : 1,
		/** Margin under a shut box: 0 or a few px less */
		pull: progress < 0 ? progress * give : 0,
		opacity: Math.min(1, Math.max(0, progress)),
	};
}
