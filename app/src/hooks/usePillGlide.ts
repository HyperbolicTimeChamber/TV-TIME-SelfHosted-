import { useEffect, useRef } from "react";
import { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { FOLLOW_SPRING, LEAD_SPRING } from "../utils/pillGlide";

/**
 * Style (`left`, `width`) for a tab indicator that glides to the next tab, front edge first (utils/pillGlide).
 * `x` and `width`: the active tab's place; width 0 until it's measured. Reanimated's springs follow reduce-motion
 */
export function usePillGlide(active: number, x: number, width: number) {
	const start = useSharedValue(x);
	const end = useSharedValue(x + width);
	const placed = useRef<{ active: number; x: number } | null>(null);
	useEffect(() => {
		if (width <= 0) return;
		const from = placed.current;
		placed.current = { active, x };
		// First measure, or the tabs changed size (unfolded, turned): there at once
		if (!from || from.active === active) {
			start.value = x;
			end.value = x + width;
			return;
		}
		const forward = x > from.x;
		start.value = withSpring(x, forward ? FOLLOW_SPRING : LEAD_SPRING);
		end.value = withSpring(x + width, forward ? LEAD_SPRING : FOLLOW_SPRING);
	}, [active, x, width, start, end]);
	return useAnimatedStyle(() => ({
		left: start.value,
		width: Math.max(0, end.value - start.value),
	}));
}
