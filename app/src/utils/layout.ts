import { WIDE_MIN_DP } from "../enums";

/** Which half of a two-sided layout something belongs to */
export enum PaneSide {
	LEFT = "left",
	RIGHT = "right",
}

/**
 * An open foldable (or a tablet): roomy in both directions, so two pages fit side by side. A phone turned
 * sideways is wide but short, and a foldable sharing its screen with another app is narrow: both stay one-sided
 */
export function isWideWindow(width: number, height: number): boolean {
	return Math.min(width, height) >= WIDE_MIN_DP;
}

/** The width one page has: half the window when two are side by side */
export function paneWidthOf(width: number, height: number): number {
	return isWideWindow(width, height) ? width / 2 : width;
}

/** The half that was touched (the middle counts as the left one) */
export function sideOf(x: number, width: number): PaneSide {
	return x > width / 2 ? PaneSide.RIGHT : PaneSide.LEFT;
}

/** How far in from each edge something sits to stay on its half */
export function paneInsets(side: PaneSide, width: number): { left: number; right: number } {
	const half = width / 2;
	return side === PaneSide.RIGHT ? { left: half, right: 0 } : { left: 0, right: half };
}

/** How many of `count` items to show so that they and one closing tile fill whole rows */
export function fillRows(count: number, columns: number): number {
	const rows = Math.floor((count + 1) / columns);
	return rows < 1 ? count : rows * columns - 1;
}
