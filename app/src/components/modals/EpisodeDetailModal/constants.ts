import { Animated, FlatList } from "react-native";

export const CARD_GAP = 1;
export const IMAGE_HEIGHT = 180;
/** The text block rides up over the image's fade by this much */
export const META_OVERLAP = -65;
/** Wait this long (ms) for a still / backdrop before the show's poster stands in (same wait as title logos → name) */
export const POSTER_FALLBACK_DELAY_MS = 2000;

export const SIDE_SCALE = 0.88;
export const SIDE_ROTATE = "12deg";
export const SIDE_OPACITY = 1;

export const AnimatedFlatList = Animated.createAnimatedComponent(
	FlatList,
) as unknown as typeof FlatList;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(dateStr: string): string {
	const [y, m, d] = dateStr.split("-");
	return `${Number.parseInt(d, 10)} ${MONTHS[Number.parseInt(m, 10) - 1]} ${y}`;
}

export function epKey(s: number, e: number): string {
	return `S${String(s).padStart(2, "0")}E${String(e).padStart(2, "0")}`;
}
