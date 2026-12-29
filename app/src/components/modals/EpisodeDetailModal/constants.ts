import { Animated, FlatList } from "react-native";

export const CARD_GAP = 1;
export const IMAGE_HEIGHT = 180;
/** The text block rides up over the image's fade by this much */
export const META_OVERLAP = -65;
/** Wait this long (ms) for a still / backdrop before the show's poster stands in (same wait as title logos → name) */
export const POSTER_FALLBACK_DELAY_MS = 2000;

/** Side cards where a view can't be blurred (iOS, Android 11 and older): dimmed instead */
export const SIDE_DIM = 0.45;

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
