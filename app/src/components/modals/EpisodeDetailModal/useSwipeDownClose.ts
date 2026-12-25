import { useCallback, useEffect, useMemo, useRef } from "react";
import { useWindowDimensions } from "react-native";
import { Gesture, type GestureType } from "react-native-gesture-handler";
import {
	Easing,
	interpolate,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { IMAGE_HEIGHT } from "./constants";

/** Finger travel before a touch is a drag: under it a tap, or the sideways swipe to another episode */
const DRAG_SLOP = 10;
/** Let go past this, or with a flick this fast (px/s), and the modal closes */
const CLOSE_DISTANCE = 100;
const CLOSE_VELOCITY = 800;
const EXIT_MS = 220;
const EXIT_EASE = Easing.bezier(0.32, 0.72, 0, 1);
/** Short of it: back in place without passing it */
const SNAP_BACK = { damping: 30, stiffness: 260, overshootClamping: true } as const;

/**
 * Pull the info card down to close it: it follows the finger, the dimmed page clearing behind it. Sideways drags
 * stay the carousel's. A description that is scrolled down scrolls back up first (from the picture it always closes)
 */
export function useSwipeDownClose(visible: boolean, onClose: () => void) {
	const { height } = useWindowDimensions();
	const y = useSharedValue(0);
	const downX = useSharedValue(0);
	const downY = useSharedValue(0);
	const onPicture = useSharedValue(false);
	/** The description on screen isn't at its top */
	const scrolled = useSharedValue(false);
	const latest = useRef(onClose);
	latest.current = onClose;
	const close = useCallback(() => latest.current(), []);

	useEffect(() => {
		if (!visible) return;
		y.value = 0;
		scrolled.value = false;
	}, [visible, y, scrolled]);

	const panRef = useRef<GestureType | undefined>(undefined);
	const pan = useMemo(
		() =>
			Gesture.Pan()
				.withRef(panRef)
				.manualActivation(true)
				.onTouchesDown((e) => {
					"worklet";
					downX.value = e.allTouches[0].absoluteX;
					downY.value = e.allTouches[0].absoluteY;
					onPicture.value = e.allTouches[0].y < IMAGE_HEIGHT;
				})
				.onTouchesMove((e, state) => {
					"worklet";
					const dx = e.allTouches[0].absoluteX - downX.value;
					const dy = e.allTouches[0].absoluteY - downY.value;
					if (
						e.numberOfTouches > 1 ||
						dy < -DRAG_SLOP ||
						(Math.abs(dx) > DRAG_SLOP && Math.abs(dx) > dy)
					) {
						state.fail();
						return;
					}
					if (dy <= DRAG_SLOP) return;
					if (scrolled.value && !onPicture.value) state.fail();
					else state.activate();
				})
				.onUpdate((e) => {
					"worklet";
					y.value = Math.max(0, e.translationY);
				})
				.onEnd((e, success) => {
					"worklet";
					const flicked = e.velocityY > CLOSE_VELOCITY && y.value > DRAG_SLOP;
					if (success && (flicked || y.value > CLOSE_DISTANCE)) {
						y.value = withTiming(height, { duration: EXIT_MS, easing: EXIT_EASE }, (finished) => {
							if (finished) runOnJS(close)();
						});
						return;
					}
					y.value = withSpring(0, SNAP_BACK);
				}),
		[y, downX, downY, onPicture, scrolled, height, close],
	);

	const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
	const backdropStyle = useAnimatedStyle(() => ({
		opacity: interpolate(y.value, [0, height * 0.7], [1, 0], "clamp"),
	}));
	const onDescriptionScroll = useCallback(
		(offset: number) => {
			scrolled.value = offset > 1;
		},
		[scrolled],
	);
	return { pan, panRef, cardStyle, backdropStyle, onDescriptionScroll };
}
