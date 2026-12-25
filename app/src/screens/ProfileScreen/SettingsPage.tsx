import React from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, themedStyles } from "../../theme";
import { SettingsFrame, SettingsHeader } from "./SettingsFrame";

/** A settings sub-page: back button, centred title, swipe right to leave */
export default function SettingsPage({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	const { top, bottom } = useSafeAreaInsets();
	return (
		<SettingsFrame style={styles.container}>
			<ScrollView
				style={{ paddingTop: top }}
				contentContainerStyle={{ paddingBottom: top + bottom + spacing.lg }}
				keyboardShouldPersistTaps="handled"
			>
				<SettingsHeader title={title} />
				{children}
			</ScrollView>
		</SettingsFrame>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background },
	}),
);
