import { StyleSheet, Text, TouchableOpacity } from "react-native";
import { colors, spacing, themedStyles, typography } from "../theme";

/** The full-width buttons under a full-screen message (CrashScreen, ErrorState): primary is filled */
export function MessageButton({
	label,
	onPress,
	secondary = false,
}: Readonly<{ label: string; onPress: () => void; secondary?: boolean }>) {
	return (
		<TouchableOpacity
			style={[styles.button, secondary && styles.secondary]}
			onPress={onPress}
			activeOpacity={secondary ? 0.7 : 0.8}
		>
			<Text style={[styles.text, secondary && styles.secondaryText]}>{label}</Text>
		</TouchableOpacity>
	);
}

/** The message itself, between the title and the buttons */
export function MessageText({ children }: Readonly<{ children: string }>) {
	return <Text style={styles.message}>{children}</Text>;
}

const styles = themedStyles(() =>
	StyleSheet.create({
		message: {
			...typography.body,
			color: colors.textSecondary,
			textAlign: "center",
			lineHeight: 21,
			marginTop: spacing.sm,
			marginBottom: spacing.xl,
		},
		button: {
			alignSelf: "stretch",
			backgroundColor: colors.primary,
			paddingVertical: spacing.md + 2,
			borderRadius: 12,
			alignItems: "center",
		},
		secondary: { backgroundColor: colors.surface, marginTop: spacing.sm },
		text: { ...typography.subtitle, fontSize: 15, color: colors.onPrimary },
		secondaryText: { color: colors.text },
	}),
);
