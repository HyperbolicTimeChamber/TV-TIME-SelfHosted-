import { StyleSheet } from "react-native";
import { colors, spacing, typography, themedStyles } from "../../theme";

export const BLUR_RADIUS = 0.5;

export const styles = themedStyles(() => StyleSheet.create({
	pages: { flexDirection: "row" },
	page: { flex: 1 },
	scrollContent: { paddingBottom: spacing.xxl * 2 },
	container: {
		flex: 1,
		backgroundColor: colors.background,
	},
	profileSection: {
		marginHorizontal: spacing.lg,
		paddingTop: spacing.xl,
	},
	header: {
		alignItems: "center",
		marginTop: -65,
		zIndex: 4,
		backgroundColor: "rgba(0, 0, 0, 0.5)",
		alignSelf: "center",
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.xs,
		borderRadius: 16,
		overflow: "hidden",
		maxWidth: "70%",
	},
	// Hall of Shame pill + Settings gear circle, one row
	actionRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		marginTop: spacing.xl,
		marginHorizontal: spacing.lg,
	},
	settingsCircle: { width: 56, height: 56, borderRadius: 28 },
	avatarOverlay: {
		position: "absolute",
		top: 0,
		bottom: 0,
		left: 0,
		right: 0,
		justifyContent: "center",
		alignItems: "center",
		zIndex: 3,
		// Only the avatar takes touches; the stat cards around it keep theirs
		pointerEvents: "box-none",
	},
	avatar: {
		width: 100,
		height: 100,
		borderRadius: 50,
		borderWidth: 3,
		borderColor: colors.background,
	},
	avatarPlaceholder: {
		backgroundColor: colors.surfaceLight,
		justifyContent: "center",
		alignItems: "center",
	},
	avatarText: {
		...typography.title,
		fontSize: 32,
	},
	name: {
		...typography.title,
		color: colors.onImage,
	},
	email: {
		...typography.caption,
		color: colors.onImageSecondary,
		marginTop: 2,
	},
	statsGrid: {
		gap: spacing.sm,
	},
	statsRow: {
		flexDirection: "row",
		gap: spacing.sm,
	},
	statCard: {
		backgroundColor: colors.cardDark,
		borderRadius: 12,
		padding: spacing.lg,
		minHeight: 110,
		overflow: "hidden",
	},
	statCardOverlay: {
		backgroundColor: "rgba(0, 0, 0, 0.55)",
	},
	statNumber: {
		...typography.title,
		color: colors.onImage,
		fontSize: 32,
		marginTop: spacing.xs,
	},
	statLoader: {
		height: 38,
		marginTop: spacing.xs,
	},
	statLabel: {
		...typography.caption,
		color: colors.onImage,
		backgroundColor: "rgba(0, 0, 0, 0.5)",
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs / 2,
		borderRadius: 10,
		overflow: "hidden",
	},
	section: {
		marginTop: spacing.xl,
		paddingHorizontal: spacing.lg,
	},
	sectionTitle: {
		...typography.subtitle,
		marginBottom: spacing.md,
	},
	genreSection: {
		marginBottom: spacing.lg,
	},
	genreTitle: {
		...typography.caption,
		color: colors.text,
		marginBottom: spacing.sm,
	},
	completedPoster: {
		width: 80,
		height: 120,
		borderRadius: 6,
	},
	completedLoader: {
		marginTop: spacing.xl,
		alignItems: "center",
	},
}));
