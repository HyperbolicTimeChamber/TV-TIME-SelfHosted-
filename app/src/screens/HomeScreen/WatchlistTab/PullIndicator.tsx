import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Reanimated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { colors, spacing, themedStyles, typography } from "../../../theme";
import { PULL_HOLD, PULL_ROOM, PULL_TRIGGER, pulledBy } from "../../../utils/pullForOlder";

/** What the room above the Watch List shows: it rides with the rows, just above the first one */
export default function PullIndicator({
	scroll,
	armed,
	loading,
	hasMore,
}: Readonly<{ scroll: SharedValue<number>; armed: boolean; loading: boolean; hasMore: boolean }>) {
	const ride = useAnimatedStyle(() => ({
		opacity: Math.min(1, pulledBy(scroll.value) / PULL_HOLD),
		transform: [{ translateY: pulledBy(scroll.value) - PULL_ROOM }],
	}));
	const arrow = useAnimatedStyle(() => ({
		transform: [{ rotate: `${Math.min(1, pulledBy(scroll.value) / PULL_TRIGGER) * 180}deg` }],
	}));
	const label = !hasMore ? "That's everything" : armed ? "Release to load" : "Pull for older";
	return (
		<Reanimated.View style={[styles.room, ride]} pointerEvents="none">
			<View style={styles.content}>
				{loading ? (
					<ActivityIndicator size="small" color={colors.primary} />
				) : (
					<>
						{hasMore && (
							<Reanimated.View style={arrow}>
								<Ionicons
									name="arrow-down"
									size={18}
									color={armed ? colors.primary : colors.textSecondary}
								/>
							</Reanimated.View>
						)}
						<Text allowFontScaling={false} style={styles.label}>
							{label}
						</Text>
					</>
				)}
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
		content: {
			height: PULL_HOLD,
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: spacing.sm,
		},
		label: { ...typography.caption, color: colors.textSecondary },
	}),
);
