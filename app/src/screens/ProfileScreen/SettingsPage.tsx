import React from "react";
import { StyleSheet } from "react-native";
import { colors, themedStyles } from "../../theme";
import { SettingsFrame, SettingsHeader } from "./SettingsFrame";
import SettingsScroll from "./SettingsScroll";

/** A settings sub-page: back button, centred title, swipe right to leave */
export default function SettingsPage({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<SettingsFrame style={styles.container}>
			<SettingsScroll>
				<SettingsHeader title={title} />
				{children}
			</SettingsScroll>
		</SettingsFrame>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background },
	}),
);
