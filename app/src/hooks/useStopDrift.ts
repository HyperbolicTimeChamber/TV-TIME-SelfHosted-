import { createContext, useMemo, useRef } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from "react-native";
import { nextDriftPoint, wasTap, type DriftPoint } from "../utils/scrollDrift";

/** A row tells the page's scroll what a tap on it does, as the finger lands (null outside such a page) */
export const RowTouchContext = createContext<((press: () => void) => void) | null>(null);

/** For a page's ScrollView: a tap right after a scroll counts (utils/scrollDrift) */
export function useStopDrift() {
	const ref = useRef<ScrollView>(null);
	const from = useRef<DriftPoint | null>(null);
	const flinging = useRef(false);
	const touch = useRef<{ press: () => void; downAt: number } | null>(null);
	const taken = useRef<{ at: number; y: number } | null>(null);
	return useMemo(
		() => ({
			onRowTouch: (press: () => void) => {
				touch.current = { press, downAt: performance.now() };
			},
			scroll: {
				ref,
				scrollEventThrottle: 16,
				onScrollBeginDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
					flinging.current = false;
					taken.current = { at: performance.now(), y: e.nativeEvent.contentOffset.y };
				},
				onScrollEndDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
					const down = touch.current;
					const took = taken.current;
					touch.current = null;
					taken.current = null;
					if (!down || !took) return;
					const { contentOffset, velocity } = e.nativeEvent;
					const tapped = wasTap({
						downAt: down.downAt,
						takenAt: took.at,
						upAt: performance.now(),
						movedY: contentOffset.y - took.y,
						velocityY: velocity?.y ?? 0,
					});
					if (tapped) down.press();
				},
				onMomentumScrollBegin: () => {
					flinging.current = true;
					from.current = null;
				},
				onMomentumScrollEnd: () => {
					flinging.current = false;
				},
				onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
					if (!flinging.current) return;
					const { y } = e.nativeEvent.contentOffset;
					from.current = nextDriftPoint(from.current, y, performance.now());
					if (from.current) return;
					flinging.current = false;
					ref.current?.scrollTo({ y, animated: false });
				},
			},
		}),
		[],
	);
}
