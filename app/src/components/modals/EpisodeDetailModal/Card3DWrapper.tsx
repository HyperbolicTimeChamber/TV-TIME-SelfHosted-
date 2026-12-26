import { memo } from "react";
import { Animated, Platform } from "react-native";
import { SIDE_BLUR, SIDE_ROTATE_DEG, SIDE_SCALE, sideShift } from "../../../utils/carouselDepth";
import { SIDE_DIM } from "./constants";
import { styles } from "./styles";

/** `filter: blur` on a view: Android 12+ only (React Native ignores it elsewhere) */
const CAN_BLUR = Platform.OS === "android" && Platform.Version >= 31;

/** A carousel card's depth, following the scroll: sharp and full size in the centre, smaller, tilted and
 *  blurred to the sides */
export const Card3DWrapper = memo(function Card3DWrapper({
	index,
	scrollX,
	cardW,
	snap,
	children,
}: {
	index: number;
	scrollX: Animated.Value;
	cardW: number;
	/** One card to the next */
	snap: number;
	children: React.ReactNode;
}) {
	const inputRange = [(index - 1) * snap, index * snap, (index + 1) * snap];

	const scale = scrollX.interpolate({
		inputRange,
		outputRange: [SIDE_SCALE, 1, SIDE_SCALE],
		extrapolate: "clamp",
	});
	const shift = sideShift(cardW);
	const translateX = scrollX.interpolate({
		inputRange,
		outputRange: [-shift, 0, shift],
		extrapolate: "clamp",
	});
	const rotateY = scrollX.interpolate({
		inputRange,
		outputRange: [`${SIDE_ROTATE_DEG}deg`, "0deg", `-${SIDE_ROTATE_DEG}deg`],
		extrapolate: "clamp",
	});
	const recede = scrollX.interpolate({
		inputRange,
		outputRange: CAN_BLUR ? [SIDE_BLUR, 0, SIDE_BLUR] : [SIDE_DIM, 1, SIDE_DIM],
		extrapolate: "clamp",
	});

	return (
		<Animated.View
			style={[
				styles.cardWrapper,
				{
					width: cardW,
					transform: [{ perspective: 800 }, { translateX }, { scale }, { rotateY }],
				},
				CAN_BLUR ? { filter: [{ blur: recede }] } : { opacity: recede },
			]}
		>
			{children}
		</Animated.View>
	);
});
