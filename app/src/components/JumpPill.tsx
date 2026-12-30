import { useEffect } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import Icon from "./Icon";
import { IconName } from "../enums";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { colors, spacing, themedStyles, typography } from "../theme";

const FADE_MS = 180;
const RISE = 16;

/** Over a list scrolled far up into its past: one tap back to where it opens */
export default function JumpPill({
	visible,
	label,
	onPress,
}: Readonly<{ visible: boolean; label: string; onPress: () => void }>) {
	const shown = useSharedValue(0);
	useEffect(() => {
		shown.value = withTiming(visible ? 1 : 0, { duration: FADE_MS });
	}, [visible, shown]);
	const style = useAnimatedStyle(() => ({
		opacity: shown.value,
		transform: [{ translateY: RISE * (1 - shown.value) }],
	}));
	return (
		<Reanimated.View
			style={[styles.wrap, style]}
			pointerEvents={visible ? "box-none" : "none"}
			accessibilityElementsHidden={!visible}
			importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
		>
			<Pressable
				style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
				onPress={onPress}
				hitSlop={8}
				accessibilityRole="button"
				accessibilityLabel={`Back to ${label}`}
			>
				<Icon name={IconName.ARROW_DOWN} size={16} color={colors.onPrimary} />
				<Text allowFontScaling={false} style={styles.label}>
					{label}
				</Text>
			</Pressable>
		</Reanimated.View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		wrap: { position: "absolute", left: 0, right: 0, bottom: spacing.lg, alignItems: "center" },
		pill: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.xs,
			minHeight: 40,
			paddingHorizontal: spacing.lg,
			borderRadius: 20,
			backgroundColor: colors.primary,
			boxShadow: "0 4px 14px rgba(0, 0, 0, 0.5)",
		},
		pressed: { opacity: 0.8 },
		label: { ...typography.subtitle, fontSize: 13, color: colors.onPrimary },
	}),
);
