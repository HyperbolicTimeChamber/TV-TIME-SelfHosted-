import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Reanimated, {
	Easing,
	ReduceMotion,
	cancelAnimation,
	useAnimatedProps,
	useAnimatedReaction,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
	type SharedValue,
} from "react-native-reanimated";
import { colors, themedStyles } from "../../../theme";
import { PULL_HOLD, PULL_ROOM, PULL_TRIGGER, pulledBy } from "../../../utils/pullForOlder";

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

const SIZE = 28;
const STROKE = 3;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
/** How much of the ring is drawn while it spins */
const SPIN_ARC = 0.75;
const TURN_MS = 800;

/**
 * The room above the Watch List: a ring that rides with the rows, fills as the room is pulled open, takes the brand
 * colour once letting go loads, and spins while it does. Nothing older left: empty room
 */
export default function PullIndicator({
	scroll,
	armed,
	loading,
	hasMore,
}: Readonly<{ scroll: SharedValue<number>; armed: boolean; loading: boolean; hasMore: boolean }>) {
	const turn = useSharedValue(0);
	useEffect(() => {
		if (!loading) return;
		turn.value = withRepeat(
			withTiming(turn.value + 360, {
				duration: TURN_MS,
				easing: Easing.linear,
				reduceMotion: ReduceMotion.Never,
			}),
			-1,
			false,
			undefined,
			ReduceMotion.Never,
		);
		return () => cancelAnimation(turn);
	}, [loading, turn]);
	// Closed again: the next pull fills from the top
	useAnimatedReaction(
		() => !loading && pulledBy(scroll.value) === 0,
		(closed, was) => {
			if (closed && !was) turn.value = 0;
		},
		[loading],
	);

	const ride = useAnimatedStyle(() => ({
		opacity: Math.min(1, pulledBy(scroll.value) / PULL_HOLD),
		transform: [{ translateY: pulledBy(scroll.value) - PULL_ROOM }],
	}));
	const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value - 90}deg` }] }));
	const arc = useAnimatedProps(() => {
		const drawn = loading ? SPIN_ARC : Math.min(1, pulledBy(scroll.value) / PULL_TRIGGER);
		return { strokeDashoffset: LENGTH * (1 - drawn) };
	}, [loading]);

	if (!hasMore && !loading) return null;
	return (
		<Reanimated.View style={[styles.room, ride]} pointerEvents="none">
			<View style={styles.content}>
				<Reanimated.View
					style={spin}
					accessible={loading}
					accessibilityRole="progressbar"
					accessibilityLabel="Loading older episodes"
				>
					<Svg width={SIZE} height={SIZE}>
						<Circle
							cx={SIZE / 2}
							cy={SIZE / 2}
							r={RADIUS}
							stroke={colors.border}
							strokeWidth={STROKE}
							fill="none"
						/>
						<AnimatedCircle
							cx={SIZE / 2}
							cy={SIZE / 2}
							r={RADIUS}
							stroke={armed || loading ? colors.primary : colors.textSecondary}
							strokeWidth={STROKE}
							strokeLinecap="round"
							strokeDasharray={[LENGTH, LENGTH]}
							fill="none"
							animatedProps={arc}
						/>
					</Svg>
				</Reanimated.View>
			</View>
		</Reanimated.View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		room: {
			position: "absolute",
			top: 0,
			left: 0,
			right: 0,
			height: PULL_ROOM,
			justifyContent: "flex-end",
		},
		content: { height: PULL_HOLD, alignItems: "center", justifyContent: "center" },
	}),
);
