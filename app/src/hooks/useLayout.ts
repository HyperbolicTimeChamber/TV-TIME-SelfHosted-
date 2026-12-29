import { useRef } from "react";
import { useWindowDimensions } from "react-native";
import { isWideWindow, paneInsets, paneWidthOf, PaneSide, sideOf } from "../utils/layout";

/** Two pages side by side (open foldable, tablet). Follows folding, rotating and split screen */
export function useWide(): boolean {
	const { width, height } = useWindowDimensions();
	return isWideWindow(width, height);
}

/** The width of the page this is drawn on: half the window when two are side by side */
export function usePaneWidth(): number {
	const { width, height } = useWindowDimensions();
	return paneWidthOf(width, height);
}

let lastTouchX = 0;
/** The app's root reports every touch: a sheet or popup opens on the half that was tapped */
export function noteTouch(x: number) {
	lastTouchX = x;
}

const NO_INSETS = { left: 0, right: 0 };

/** Room to leave left / right so a sheet or popup sits on the half it was opened from. Phones: none */
export function useSheetInsets(visible: boolean): { left: number; right: number } {
	const { width, height } = useWindowDimensions();
	const side = useRef(PaneSide.LEFT);
	const wasVisible = useRef(false);
	// Picked once per opening: touches inside the sheet must not move it
	if (visible && !wasVisible.current) side.current = sideOf(lastTouchX, width);
	wasVisible.current = visible;
	return isWideWindow(width, height) ? paneInsets(side.current, width) : NO_INSETS;
}

/** The same as margins, for a sheet that spans its container */
export function useSheetMargins(visible: boolean): { marginLeft: number; marginRight: number } {
	const { left, right } = useSheetInsets(visible);
	return { marginLeft: left, marginRight: right };
}
