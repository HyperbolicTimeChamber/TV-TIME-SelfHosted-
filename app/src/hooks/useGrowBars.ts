import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";

/**
 * One value per bar, each growing 0 → 1, `staggerMs` apart, once `animate` is on (the Profile
 * screen's first appearance after launch); at 1 throughout without it, or with reduced motion
 */
export function useGrowBars(
	count: number,
	animate: boolean,
	{ durationMs, staggerMs }: { durationMs: number; staggerMs: number },
) {
	const bars = useRef<Animated.Value[]>([]);
	if (bars.current.length !== count) {
		bars.current = Array.from({ length: count }, () => new Animated.Value(animate ? 0 : 1));
	}

	useEffect(() => {
		if (!animate) return;
		const values = bars.current;
		// `animate` can turn on after mount (the screen is preloaded offscreen), so drop the bars
		// back to the baseline before growing them
		values.forEach((v) => v.setValue(0));
		let cancelled = false;
		AccessibilityInfo.isReduceMotionEnabled()
			.catch(() => false)
			.then((reduced) => {
				if (cancelled) return;
				if (reduced) {
					values.forEach((v) => v.setValue(1));
					return;
				}
				Animated.stagger(
					staggerMs,
					values.map((v) =>
						Animated.timing(v, {
							toValue: 1,
							duration: durationMs,
							easing: Easing.out(Easing.cubic),
							useNativeDriver: true,
						}),
					),
				).start();
			});
		return () => {
			cancelled = true;
		};
	}, [animate, count, durationMs, staggerMs]);

	return bars.current;
}
