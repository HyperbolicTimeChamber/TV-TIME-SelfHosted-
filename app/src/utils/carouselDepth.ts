/** Info modal carousel depth (app + web): the centre card is sharp and full size, the others sit back,
 *  smaller with every step away from it */

/** A card's size next to the one a step closer to the centre */
export const SIDE_SCALE = 0.82;
/** A side card's blur (dp / CSS px) */
export const SIDE_BLUR = 4;
/** Room left between two cards */
export const SIDE_GAP = 8;
/** Steps from the centre the app works out (further out is off any screen) */
export const SIDE_STEPS = 4;

/** A whole step's size, and how far it moves in, as a share of the card's width (before the gaps) */
function stepPose(step: number): { scale: number; share: number } {
	let scale = 1;
	let share = 0;
	for (let i = 0; i < step; i++) {
		const next = scale * SIDE_SCALE;
		// Both cards shrink around their own middle: the room that leaves between them
		share += 1 - (scale + next) / 2;
		scale = next;
	}
	return { scale, share };
}

/** A card `distance` steps from the centre (either side, between steps while swiping): its size, and its
 *  move towards the centre as a share of the card's width minus `gaps` times SIDE_GAP */
export function sidePose(distance: number): { scale: number; share: number; gaps: number } {
	const away = Math.abs(distance);
	const step = Math.floor(away);
	const part = away - step;
	const from = stepPose(step);
	const to = stepPose(step + 1);
	return {
		scale: from.scale + (to.scale - from.scale) * part,
		share: from.share + (to.share - from.share) * part,
		gaps: away,
	};
}

/** How far a side card moves towards the centre: shrinking alone would pull it off the screen's edge */
export function sideShift(cardW: number, distance = 1): number {
	const { share, gaps } = sidePose(distance);
	return Math.max(0, cardW * share - gaps * SIDE_GAP);
}

/** 0 = the centre card, 1 = a full step away or further */
export const depthOf = (distance: number) => Math.min(1, Math.abs(distance));
