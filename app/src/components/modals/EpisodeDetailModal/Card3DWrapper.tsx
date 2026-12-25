import { memo } from "react";
import { Animated } from "react-native";
import { SIDE_SCALE, SIDE_ROTATE, SIDE_OPACITY } from "./constants";
import { styles } from "./styles";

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
	const rotateY = scrollX.interpolate({
		inputRange,
		outputRange: [SIDE_ROTATE, "0deg", `-${SIDE_ROTATE.replace("-", "")}`],
		extrapolate: "clamp",
	});
	const opacity = scrollX.interpolate({
		inputRange,
		outputRange: [SIDE_OPACITY, 1, SIDE_OPACITY],
		extrapolate: "clamp",
	});

	return (
		<Animated.View
			style={[
				styles.cardWrapper,
				{
					width: cardW,
					transform: [{ perspective: 800 }, { scale }, { rotateY }],
					opacity,
				},
			]}
		>
			{children}
		</Animated.View>
	);
});
