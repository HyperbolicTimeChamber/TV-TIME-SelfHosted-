import { useEffect } from "react";
import {
	Easing,
	interpolate,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";

const OPEN_MS = 280;
const CLOSE_MS = 220;
/** iOS drawer curve, as the app's sheets */
const EASE = Easing.bezier(0.32, 0.72, 0, 1);

/** A place on screen (measureInWindow) */
export interface ScreenRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * A photo growing out of its thumbnail into `frame` and back (PhotoViewer, ProfilePhotoViewer).
 * `progress` 0 = on the thumbnail, 1 = open; `close` runs it back, then `onClose`
 */
export function useZoomFromThumb(
	origin: ScreenRect,
	frame: { left: number; top: number; width: number; height: number },
	onClose: () => void,
) {
	const startScale = Math.max(origin.width / frame.width, origin.height / frame.height);
	const startX = origin.x + origin.width / 2 - (frame.left + frame.width / 2);
	const startY = origin.y + origin.height / 2 - (frame.top + frame.height / 2);

	const progress = useSharedValue(0);
	useEffect(() => {
		progress.value = withTiming(1, { duration: OPEN_MS, easing: EASE });
	}, [progress]);
	const close = () => {
		progress.value = withTiming(0, { duration: CLOSE_MS, easing: EASE }, (finished) => {
			if (finished) runOnJS(onClose)();
		});
	};

	const fade = useAnimatedStyle(() => ({ opacity: progress.value }));
	const zoom = useAnimatedStyle(() => ({
		transform: [
			{ translateX: interpolate(progress.value, [0, 1], [startX, 0]) },
			{ translateY: interpolate(progress.value, [0, 1], [startY, 0]) },
			{ scale: interpolate(progress.value, [0, 1], [startScale, 1]) },
		],
	}));
	return { progress, startScale, fade, zoom, close };
}
