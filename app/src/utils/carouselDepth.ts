/** Info modal carousel depth (app + web): the centre card is sharp and full size, its neighbours sit back */

/** A side card's size next to the centre one */
export const SIDE_SCALE = 0.82;
export const SIDE_ROTATE_DEG = 12;
/** A side card's blur (dp / CSS px) */
export const SIDE_BLUR = 4;
/** Room left between the centre card and a side one */
export const SIDE_GAP = 8;

/** How far a side card moves towards the centre: it shrinks around its own middle, which alone would
 *  pull it off the screen's edge */
export const sideShift = (cardW: number) => Math.max(0, (cardW * (1 - SIDE_SCALE)) / 2 - SIDE_GAP);

/** 0 = the centre card, 1 = a full step away or further */
export const depthOf = (distance: number) => Math.min(1, Math.abs(distance));
