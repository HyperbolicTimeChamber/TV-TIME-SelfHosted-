import { ActivityIndicator, StyleSheet } from "react-native";
import Reanimated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { colors, themedStyles } from "../../../theme";
import { HISTORY_ROOM } from "../../../utils/historyScroll";

/** Over the Watch List's first row while there is more history: the user got to the top before it was in */
export default function HistorySpinner({ scroll }: Readonly<{ scroll: SharedValue<number> }>) {
	const ride = useAnimatedStyle(() => ({ transform: [{ translateY: -scroll.value }] }));
	return (
		<Reanimated.View style={[styles.room, ride]} pointerEvents="none">
			<ActivityIndicator color={colors.primary} accessibilityLabel="Loading older episodes" />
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
			height: HISTORY_ROOM,
			alignItems: "center",
			justifyContent: "center",
		},
	}),
);
