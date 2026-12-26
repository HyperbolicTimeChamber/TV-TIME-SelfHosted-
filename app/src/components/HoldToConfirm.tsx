import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	StyleSheet,
	Text,
	View,
	type LayoutChangeEvent,
} from "react-native";
import Reanimated, {
	Easing,
	ReduceMotion,
	cancelAnimation,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { colors, themedStyles, typography } from "../theme";
import { HOLD_TO_CONFIRM_MS } from "../enums";

/** Let go early: the fill runs back */
const BACK_MS = 220;

interface Props {
	label: string;
	onConfirm: () => void;
	/** The action is running: a spinner, no presses */
	loading?: boolean;
}

/**
 * Hold to confirm, for what can't be undone (deleting the account): red words whose half of the popup fills red while
 * held and runs the action once full. Let go early and nothing happens. Screen readers get a plain button
 */
export default function HoldToConfirm({ label, onConfirm, loading = false }: Props) {
	const [width, setWidth] = useState(0);
	const held = useSharedValue(0);
	// The popup closed mid-hold: the fill stops, and nothing it still reports counts
	const open = useRef(true);
	useEffect(() => {
		open.current = true;
		return () => {
			open.current = false;
			cancelAnimation(held);
		};
	}, [held]);
	const confirm = () => {
		if (!open.current) return;
		Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
		onConfirm();
	};
	const goBack = () => {
		held.value = withTiming(0, { duration: BACK_MS });
	};
	const start = () => {
		Haptics.selectionAsync().catch(() => {});
		held.value = withTiming(
			1,
			{
				duration: HOLD_TO_CONFIRM_MS * (1 - held.value),
				easing: Easing.linear,
				// Reduced motion ends an animation at once: a mere touch would confirm
				reduceMotion: ReduceMotion.Never,
			},
			(full) => {
				if (!full) return;
				runOnJS(confirm)();
				held.value = withTiming(0, { duration: BACK_MS });
			},
		);
	};
	const fill = useAnimatedStyle(() => ({ width: held.value * width }), [width]);
	return (
		<Pressable
			style={styles.button}
			disabled={loading}
			onPressIn={start}
			onPressOut={goBack}
			onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled: loading, busy: loading }}
			accessibilityActions={[{ name: "activate" }]}
			onAccessibilityAction={() => !loading && confirm()}
		>
			{loading ? (
				<ActivityIndicator size="small" color={colors.destructiveRed} />
			) : (
				<>
					<Text style={styles.label}>{label}</Text>
					{/* The same words in white, uncovered with the fill */}
					<Reanimated.View style={[styles.fill, fill]} pointerEvents="none">
						<View style={[styles.fillInner, { width }]}>
							<Text style={[styles.label, styles.labelOnFill]}>{label}</Text>
						</View>
					</Reanimated.View>
				</>
			)}
		</Pressable>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		button: {
			flex: 1,
			height: 52,
			overflow: "hidden",
			alignItems: "center",
			justifyContent: "center",
		},
		fill: {
			position: "absolute",
			left: 0,
			top: 0,
			bottom: 0,
			overflow: "hidden",
			backgroundColor: colors.destructiveRed,
		},
		fillInner: { flex: 1, alignItems: "center", justifyContent: "center" },
		label: { ...typography.subtitle, fontSize: 15, color: colors.destructiveRed },
		labelOnFill: { color: colors.onPrimary },
	}),
);
