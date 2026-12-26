/**
 * Tab pill glide (app + web): the indicator's two edges run to the new tab on their own springs. The front one
 * leads, the back one follows later, so the pill reaches out to the tab and then draws itself in. Both stop dead
 */
export const LEAD_SPRING = { mass: 1, stiffness: 420, damping: 41 } as const;
export const FOLLOW_SPRING = { mass: 1, stiffness: 170, damping: 26 } as const;

/**
 * The same glide for an underline that follows a page under the finger: its edges at `progress` (0 = first tab,
 * 1 = second), in tab widths. The front edge runs ahead of the page and the back one trails it, whichever way it
 * goes, so half way over it spans one and a half tabs
 */
export function glideEdges(progress: number): { start: number; end: number } {
	"worklet";
	const p = Math.min(1, Math.max(0, progress));
	return { start: p * p, end: 2 - (1 - p) * (1 - p) };
}
