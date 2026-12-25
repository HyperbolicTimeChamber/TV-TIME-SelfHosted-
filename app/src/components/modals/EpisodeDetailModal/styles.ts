import { StyleSheet } from "react-native";
import { colors, spacing, typography, themedStyles } from "../../../theme";
import { CARD_WIDTH, CARD_HEIGHT, CARD_GAP, IMAGE_HEIGHT, META_OVERLAP } from "./constants";

export const styles = themedStyles(() => StyleSheet.create({
	root: { flex: 1 },
	carousel: { width: "100%" },
	backdrop: { backgroundColor: colors.overlayMedium },
	modalOverlay: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
	cardWrapper: {
		width: CARD_WIDTH,
		marginRight: CARD_GAP,
	},
	cardContent: {
		width: CARD_WIDTH,
		height: CARD_HEIGHT,
		backgroundColor: colors.background,
		borderRadius: 12,
		overflow: "hidden",
	},
	imageContainer: {
		height: IMAGE_HEIGHT,
	},
	// Same fill as the text skeletons (border): surfaceLight vanished on the card's black at the
	// shimmer's 0.3–0.6 opacity
	imageSkeleton: {
		...(StyleSheet.absoluteFill as object),
		backgroundColor: colors.border,
	},
	still: {
		width: "100%",
		height: IMAGE_HEIGHT,
	},
	imageGradient: {
		position: "absolute",
		bottom: -1,
		left: 0,
		right: 0,
		height: 100,
	},
	stillPlaceholder: {
		width: "100%",
		height: IMAGE_HEIGHT,
		backgroundColor: colors.surfaceLight,
		justifyContent: "center",
		alignItems: "center",
	},
	stillPlaceholderText: {
		fontSize: 40,
		fontWeight: "700",
		color: colors.textMuted,
		letterSpacing: 2,
	},
	metaSection: {
		paddingHorizontal: spacing.lg,
		marginTop: META_OVERLAP,
	},
	// CardMeasure's copy of metaSection: the same text, without the pull-up over the image
	measureMeta: {
		paddingHorizontal: spacing.lg,
	},
	// Natural height (Watch on follows right under it); shrinks — and scrolls — only when the card
	// is capped
	overviewContainer: {
		flexShrink: 1,
		marginHorizontal: spacing.lg,
	},
	cardSpacer: { flexGrow: 1 },
	titlePill: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		borderWidth: 1.5,
		borderColor: colors.text,
		borderRadius: 14,
		paddingHorizontal: spacing.sm,
		paddingVertical: 3,
		marginBottom: spacing.sm,
	},
	titlePillText: {
		fontSize: 11,
		fontWeight: "600",
		color: colors.text,
		flexShrink: 1,
		letterSpacing: 0.5,
	},
	titlePillArrowText: {
		fontSize: 14,
		color: colors.text,
		marginLeft: spacing.xs,
	},
	label: {
		...typography.subtitle,
		fontSize: 16,
		fontWeight: "700",
		color: colors.text,
		letterSpacing: 1,
		paddingHorizontal: spacing.sm,
	},
	episodeTitle: {
		...typography.title,
		color: colors.text,
		marginBottom: spacing.xs,
		fontSize: 18,
		paddingHorizontal: spacing.sm,
	},
	metaRow: {
		flexDirection: "row",
		marginTop: spacing.md,
	},
	meta: {
		...typography.caption,
		color: colors.textSecondary,
	},
	overview: {
		...typography.body,
		color: colors.textSecondary,
		marginTop: spacing.sm,
		lineHeight: 20,
		fontSize: 13,
		textAlign: "justify",
	},
	overviewEmpty: {
		fontStyle: "italic",
		textAlign: "left",
		opacity: 0.7,
	},
	// "Watch on" row under the description: the text's side margins, room above the buttons
	watchOn: { marginHorizontal: spacing.lg, marginTop: spacing.xs, marginBottom: spacing.md },
	watchButton: {
		backgroundColor: colors.watchedGreen,
		paddingVertical: spacing.md,
		marginHorizontal: spacing.lg,
		marginBottom: spacing.lg,
		borderRadius: 8,
		alignItems: "center",
	},
	actionButtonText: {
		...typography.subtitle,
		fontSize: 14,
		color: colors.onPrimary,
	},
	// Skip sits on the neutral grey, not a colored fill
	skipButtonText: { color: colors.text },
	watchedButtonRow: {
		flexDirection: "row",
		gap: spacing.sm,
		marginHorizontal: spacing.lg,
		marginBottom: spacing.lg,
	},
	unwatchButton: {
		flex: 1,
		paddingVertical: spacing.md,
		borderRadius: 8,
		alignItems: "center",
		backgroundColor: colors.destructiveRed,
	},
	rewatchButton: {
		flex: 1,
		backgroundColor: colors.stopBlue,
		paddingVertical: spacing.md,
		borderRadius: 8,
		alignItems: "center",
	},
	skipButton: {
		flex: 1,
		backgroundColor: colors.surfaceLight,
		paddingVertical: spacing.md,
		borderRadius: 8,
		alignItems: "center",
	},
	markInRow: {
		flex: 2,
		backgroundColor: colors.watchedGreen,
		paddingVertical: spacing.md,
		borderRadius: 8,
		alignItems: "center",
	},
	buttonInner: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.sm,
	},
	buttonBadge: {
		width: 22,
		height: 22,
		borderRadius: 11,
		backgroundColor: colors.text,
		alignItems: "center",
		justifyContent: "center",
	},
	buttonBadgeText: {
		fontSize: 11,
		fontWeight: "700",
	},
	dotRow: {
		flexDirection: "row",
		justifyContent: "center",
		alignItems: "center",
		gap: 6,
		marginTop: spacing.sm,
	},
	dot: {
		width: 6,
		height: 6,
		borderRadius: 3,
		backgroundColor: colors.textMuted,
		opacity: 0.4,
	},
	dotActive: {
		width: 8,
		height: 8,
		borderRadius: 4,
		opacity: 1,
		backgroundColor: colors.text,
	},
	skeletonBody: {
		padding: spacing.lg,
		gap: spacing.sm,
	},
	skeletonTitle: {
		height: 16,
		width: "60%",
		borderRadius: 4,
		backgroundColor: colors.border,
		marginBottom: spacing.sm,
	},
	skeletonLine: {
		height: 12,
		borderRadius: 4,
		backgroundColor: colors.border,
		marginBottom: spacing.sm,
	},
	skeletonLineShort: {
		height: 12,
		width: "70%",
		borderRadius: 4,
		backgroundColor: colors.border,
	},
}));
