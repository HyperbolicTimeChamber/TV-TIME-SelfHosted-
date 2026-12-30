import { StyleSheet, TouchableOpacity, View } from "react-native";
import Icon from "./Icon";
import { IconName } from "../enums";
import { colors, spacing, themedStyles } from "../theme";

const FAB_SIZE = 56;

interface Props {
	/** Distance from the bottom of the parent (include the safe-area inset where needed) */
	bottom: number;
	onPress: () => void;
	/** Sort (or filters) changed from the default — shows a dot */
	customised: boolean;
	accessibilityLabel: string;
}

/** Floating red sort button, bottom-right — opens a SortSheet */
export default function SortFab({ bottom, onPress, customised, accessibilityLabel }: Props) {
	return (
		<TouchableOpacity
			style={[styles.fab, { bottom }]}
			onPress={onPress}
			accessibilityLabel={accessibilityLabel}
		>
			<Icon name={IconName.OPTIONS} size={24} color={colors.onPrimary} />
			{customised && <View style={styles.dot} />}
		</TouchableOpacity>
	);
}

/** Height + gap a list should leave at its end so the last row clears the button */
export const SORT_FAB_CLEARANCE = 72;

const styles = themedStyles(() => StyleSheet.create({
	fab: {
		position: "absolute",
		right: spacing.lg,
		width: FAB_SIZE,
		height: FAB_SIZE,
		borderRadius: FAB_SIZE / 2,
		backgroundColor: colors.primary,
		alignItems: "center",
		justifyContent: "center",
	},
	// Not at default
	dot: {
		position: "absolute",
		top: 12,
		right: 12,
		width: 9,
		height: 9,
		borderRadius: 5,
		backgroundColor: colors.onPrimary,
	},
}));
