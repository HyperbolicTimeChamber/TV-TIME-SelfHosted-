import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Icon from "../../components/Icon";
import { IconName } from "../../enums";
import { SETTINGS_PAD, SETTINGS_RADIUS, colors, spacing, themedStyles, typography } from "../../theme";

/** Settings -> Appearance: a small watch list drawn with the theme and accent in use */
export default function ThemePreview() {
	return (
		<View style={styles.page} accessible accessibilityLabel="Preview of the theme">
			<View style={styles.tabs}>
				<View style={[styles.tab, styles.tabOn]}>
					<Text style={[styles.tabText, styles.tabTextOn]}>All</Text>
				</View>
				<View style={styles.tab}>
					<Text style={styles.tabText}>TV Shows</Text>
				</View>
				<View style={styles.tab}>
					<Text style={styles.tabText}>Movies</Text>
				</View>
			</View>
			<View style={styles.card}>
				<View style={styles.poster}>
					<Icon name={IconName.FILM} filled size={22} color={colors.onPrimary} />
				</View>
				<View style={styles.info}>
					<Text style={styles.title}>Your next show</Text>
					<Text style={styles.episode}>S01 | E04</Text>
					<Text style={styles.link}>See all episodes</Text>
				</View>
				<View style={styles.check}>
					<Icon name={IconName.CHECKMARK} size={18} color={colors.onPrimary} />
				</View>
			</View>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		page: {
			padding: SETTINGS_PAD,
			gap: spacing.md,
			borderRadius: SETTINGS_RADIUS,
			borderWidth: 1,
			borderColor: colors.border,
			backgroundColor: colors.background,
		},
		tabs: { flexDirection: "row", padding: 3, borderRadius: 10, backgroundColor: colors.surface },
		tab: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 8 },
		tabOn: { backgroundColor: colors.primary },
		tabText: { ...typography.caption, color: colors.textSecondary },
		tabTextOn: { color: colors.onPrimary },
		card: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			paddingRight: spacing.md,
			borderRadius: 12,
			overflow: "hidden",
			backgroundColor: colors.surface,
		},
		poster: {
			width: 54,
			height: 78,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.primary,
		},
		info: { flex: 1, gap: 2 },
		title: { ...typography.subtitle, fontSize: 15, color: colors.text },
		episode: { ...typography.caption, color: colors.textSecondary },
		link: { ...typography.caption, color: colors.accent },
		check: {
			width: 32,
			height: 32,
			borderRadius: 16,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.watchedGreen,
		},
	}),
);
