import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { colors, spacing, themedStyles, typography } from "../theme";
import type { CrashCopy } from "../utils/crashCopy";

const ART = require("../../assets/crashed.webp");
const ART_RATIO = 1100 / 723;
const ART_MAX_WIDTH = 330;
const ART_MAX_WIDTH_TAB = 270;
/** Short windows (landscape, split screen): the picture gives way to the text and buttons */
const ART_MAX_HEIGHT_SHARE = 0.35;
const CONTENT_MAX_WIDTH = 420;

interface Props {
	copy: CrashCopy;
	onRetry: () => void;
	/** Omit where the tab bar is the way out, or signed out */
	onHome?: () => void;
	reported: boolean;
	/** Inside a tab: a smaller picture */
	compact?: boolean;
}

/** What shows in place of a screen that crashed (ErrorBoundary) */
export default function CrashScreen({ copy, onRetry, onHome, reported, compact }: Readonly<Props>) {
	const { height } = useWindowDimensions();
	const maxWidth = Math.min(
		compact ? ART_MAX_WIDTH_TAB : ART_MAX_WIDTH,
		height * ART_MAX_HEIGHT_SHARE * ART_RATIO,
	);
	return (
		<ScrollView style={styles.root} contentContainerStyle={styles.page} bounces={false}>
			<View style={styles.content} accessibilityRole="alert">
				<Image source={ART} style={[styles.art, { maxWidth }]} contentFit="contain" />
				<Text style={styles.title}>{copy.title}</Text>
				<Text style={styles.message}>{copy.message}</Text>
				<TouchableOpacity style={styles.primaryButton} onPress={onRetry} activeOpacity={0.8}>
					<Text style={styles.primaryText}>Try Again</Text>
				</TouchableOpacity>
				{onHome && (
					<TouchableOpacity style={styles.secondaryButton} onPress={onHome} activeOpacity={0.7}>
						<Text style={styles.secondaryText}>Go to Watch List</Text>
					</TouchableOpacity>
				)}
				{reported && <Text style={styles.reported}>Error report sent</Text>}
			</View>
		</ScrollView>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		root: { flex: 1, backgroundColor: colors.background },
		page: {
			flexGrow: 1,
			alignItems: "center",
			justifyContent: "center",
			paddingHorizontal: spacing.xxl,
			paddingVertical: spacing.xxl,
		},
		content: { width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignItems: "center" },
		art: { width: "100%", aspectRatio: ART_RATIO, marginBottom: spacing.xxl },
		title: { ...typography.title, fontWeight: "700", textAlign: "center" },
		message: {
			...typography.body,
			color: colors.textSecondary,
			textAlign: "center",
			lineHeight: 21,
			marginTop: spacing.sm,
			marginBottom: spacing.xl,
		},
		primaryButton: {
			alignSelf: "stretch",
			backgroundColor: colors.primary,
			paddingVertical: spacing.md + 2,
			borderRadius: 12,
			alignItems: "center",
		},
		primaryText: { ...typography.subtitle, fontSize: 15, color: colors.onPrimary },
		secondaryButton: {
			alignSelf: "stretch",
			backgroundColor: colors.surface,
			paddingVertical: spacing.md + 2,
			borderRadius: 12,
			alignItems: "center",
			marginTop: spacing.sm,
		},
		secondaryText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		reported: { ...typography.caption, color: colors.textMuted, marginTop: spacing.xl },
	}),
);
