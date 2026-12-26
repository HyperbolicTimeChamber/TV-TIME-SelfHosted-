import { useEffect, useRef } from "react";
import { Pressable, StyleSheet } from "react-native";
import Reanimated, {
	interpolateColor,
	useAnimatedStyle,
	useSharedValue,
	withDelay,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { colors, themedStyles } from "../theme";
import {
	SWITCH_FADE_MS,
	SWITCH_H,
	SWITCH_LEAD,
	SWITCH_PAD,
	SWITCH_TRAIL,
	SWITCH_TRAIL_DELAY_MS,
	SWITCH_W,
	THUMB,
	thumbEdges,
	thumbHeight,
} from "../utils/squashSwitch";

interface Props {
	value: boolean;
	onValueChange: (value: boolean) => void;
	/** Track colour when on (default: the brand colour) */
	onColor?: string;
	accessibilityLabel: string;
}

/** The app's on / off switch: its thumb squashes across (utils/squashSwitch) */
export default function SquashSwitch({ value, onValueChange, onColor, accessibilityLabel }: Props) {
	const edges = thumbEdges(value);
	const left = useSharedValue(edges.left);
	const right = useSharedValue(edges.right);
	const on = useSharedValue(value ? 1 : 0);
	const drawn = useRef(value);
	useEffect(() => {
		if (drawn.current === value) return;
		drawn.current = value;
		const to = thumbEdges(value);
		const [front, back] = value ? [right, left] : [left, right];
		const [frontTo, backTo] = value ? [to.right, to.left] : [to.left, to.right];
		front.value = withSpring(frontTo, SWITCH_LEAD);
		back.value = withDelay(SWITCH_TRAIL_DELAY_MS, withSpring(backTo, SWITCH_TRAIL));
		on.value = withTiming(value ? 1 : 0, { duration: SWITCH_FADE_MS });
	}, [value, left, right, on]);

	// Plain strings: a worklet must not capture the mutable palette
	const offFill = colors.border;
	const onFill = onColor ?? colors.primary;
	const track = useAnimatedStyle(
		() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [offFill, onFill]) }),
		[offFill, onFill],
	);
	const thumb = useAnimatedStyle(() => {
		const width = Math.max(0, right.value - left.value);
		return { left: left.value, width, transform: [{ scaleY: thumbHeight(width) }] };
	});
	return (
		<Pressable
			onPress={() => onValueChange(!value)}
			hitSlop={10}
			accessibilityRole="switch"
			accessibilityLabel={accessibilityLabel}
			accessibilityState={{ checked: value }}
		>
			<Reanimated.View style={[styles.track, track]}>
				<Reanimated.View style={[styles.thumb, thumb]} />
			</Reanimated.View>
		</Pressable>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		track: { width: SWITCH_W, height: SWITCH_H, borderRadius: SWITCH_H / 2 },
		thumb: {
			position: "absolute",
			top: SWITCH_PAD,
			height: THUMB,
			borderRadius: THUMB / 2,
			backgroundColor: colors.onPrimary,
		},
	}),
);
