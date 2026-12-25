import { useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { isWideWindow, paneWidthOf } from "../../../utils/layout";
import { CARD_GAP } from "./constants";

/** A card's share of the page it is on: one of two side by side has less room to show its neighbours */
const WIDTH_SHARE = 0.82;
const WIDE_WIDTH_SHARE = 0.88;
/** The least a card is tall: this share of the screen, up to MIN_HEIGHT_CAP */
const MIN_HEIGHT_SHARE = 0.55;
const MIN_HEIGHT_CAP = 460;
/** Cards grow to fit the longest description, up to this share (then the description scrolls) */
const MAX_HEIGHT_SHARE = 0.82;

export interface CarouselSize {
	cardW: number;
	/** One card to the next */
	snap: number;
	sidePadding: number;
	minCardH: number;
	maxCardH: number;
}

/** The info modal's card sizes for the window as it is now (folded, unfolded, turned) */
export function useCarouselSize(): CarouselSize {
	const { width, height } = useWindowDimensions();
	return useMemo(() => {
		const page = paneWidthOf(width, height);
		const cardW = Math.round(page * (isWideWindow(width, height) ? WIDE_WIDTH_SHARE : WIDTH_SHARE));
		return {
			cardW,
			snap: cardW + CARD_GAP,
			sidePadding: Math.round((page - cardW) / 2),
			minCardH: Math.min(height * MIN_HEIGHT_SHARE, MIN_HEIGHT_CAP),
			maxCardH: Math.round(height * MAX_HEIGHT_SHARE),
		};
	}, [width, height]);
}
