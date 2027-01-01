import { memo, type ReactNode } from "react";
import { Animated, Platform, StyleSheet, View } from "react-native";
import { SIDE_BLUR, SIDE_STEPS, sidePose, sideShift } from "../../../utils/carouselDepth";
import { SIDE_DIM } from "./constants";
import { styles } from "./styles";

/** `filter: blur` on a view: Android 12+ only (React Native ignores it elsewhere) */
const CAN_BLUR = Platform.OS === "android" && Platform.Version >= 31;
/** The blurred copy covers its card this far (in steps) from the centre; from there out the sharp one fades,
 *  or its hard outline would show through the copy's soft edges */
const COVERED_AT = 0.6;
/** Never changes: the phone blurs each copy once, the swipe only fades it */
const BLUR = { filter: [{ blur: SIDE_BLUR }] };

/** What the wrapper asks its card to draw */
export interface CardLayer {
	/** The blurred copy: a picture of the card, nothing in it to press, measure or animate */
	copy: boolean;
	/** Where a view can't be blurred: how far the card's own picture is covered by a blurred one */
	pictureVeil?: Animated.AnimatedInterpolation<number>;
}

/** A carousel card's depth, following the scroll: sharp and full size in the centre, blurred to the sides and
 *  smaller with every step. The blur is a second, ready-blurred copy of the card fading in over it: blurring
 *  the card itself by a changing amount made the phone blur it again on every frame */
export const Card3DWrapper = memo(function Card3DWrapper({
	index,
	scrollX,
	cardW,
	snap,
	renderCard,
}: {
	index: number;
	scrollX: Animated.Value;
	cardW: number;
	/** One card to the next */
	snap: number;
	renderCard: (layer: CardLayer) => ReactNode;
}) {
	/** A value for the centre card, one where the copy has just covered it, and one for a side card */
	const byDepth = (centre: number, covered: number, side: number) =>
		scrollX.interpolate({
			inputRange: [-1, -COVERED_AT, 0, COVERED_AT, 1].map((step) => (index + step) * snap),
			outputRange: [side, covered, centre, covered, side],
			extrapolate: "clamp",
		});
	const inputRange = [(index - 1) * snap, index * snap, (index + 1) * snap];
	const steps = Array.from({ length: 2 * SIDE_STEPS + 1 }, (_, i) => i - SIDE_STEPS);
	const byStep = (valueAt: (step: number) => number) =>
		scrollX.interpolate({
			inputRange: steps.map((step) => (index + step) * snap),
			outputRange: steps.map(valueAt),
			extrapolate: "clamp",
		});
	const scale = byStep((step) => sidePose(step).scale);
	// Scrolled past it (step > 0) the card is on the left: in is to the right
	const translateX = byStep((step) => Math.sign(step) * sideShift(cardW, step));
	const veil = byDepth(0, 1, 1);
	const dim = scrollX.interpolate({
		inputRange,
		outputRange: [SIDE_DIM, 1, SIDE_DIM],
		extrapolate: "clamp",
	});

	return (
		<Animated.View
			style={[
				styles.cardWrapper,
				{
					width: cardW,
					transform: [{ translateX }, { scale }],
				},
			]}
		>
			<Animated.View style={{ opacity: CAN_BLUR ? byDepth(1, 1, 0) : dim }}>
				{renderCard({ copy: false, pictureVeil: CAN_BLUR ? undefined : veil })}
			</Animated.View>
			{CAN_BLUR && (
				<Animated.View
					style={[StyleSheet.absoluteFill, { opacity: veil }]}
					pointerEvents="none"
					importantForAccessibility="no-hide-descendants"
				>
					<View style={BLUR}>{renderCard({ copy: true })}</View>
				</Animated.View>
			)}
		</Animated.View>
	);
});
