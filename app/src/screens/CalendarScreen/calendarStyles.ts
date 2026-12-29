import { StyleSheet } from "react-native";
import { colors, spacing, typography, themedStyles } from "../../theme";
import { CARD_MIN_HEIGHT } from "./listStyles";

/** Calendar size, also the animation progress value: week strip → month → full screen */
export enum CalendarMode {
	WEEK = 0,
	MONTH = 1,
	FULL = 2,
}

/** Height of one week row in week / month view */
export const ROW_MONTH = 52;
export const WEEKDAY_ROW = 22;
/** Today button (header, top right): wide enough for "TODAY" at 9px, short enough for the 52px header */
const TODAY_BOX_W = 46;
const TODAY_BOX_H = 42;

export const styles = themedStyles(() => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background },
	// Month name centred, today button on the right
	header: {
		height: 52,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.lg,
	},
	monthTitle: { ...typography.title, fontSize: 20, letterSpacing: 1 },
	// Today: the date over a small TODAY label, in a box that fits the 52px header
	todayButton: {
		position: "absolute",
		right: spacing.lg,
		width: TODAY_BOX_W,
		height: TODAY_BOX_H,
		borderRadius: 9,
		borderWidth: 1.5,
		borderColor: colors.text,
		alignItems: "center",
		justifyContent: "center",
	},
	todayButtonNumber: {
		color: colors.text,
		fontSize: 18,
		lineHeight: 20,
		fontWeight: "700",
		includeFontPadding: false,
	},
	todayButtonLabel: {
		color: colors.text,
		fontSize: 9,
		lineHeight: 10,
		fontWeight: "800",
		letterSpacing: 0.6,
		includeFontPadding: false,
	},
	weekdays: { flexDirection: "row", height: WEEKDAY_ROW, paddingHorizontal: 4 },
	weekday: { flex: 1, textAlign: "center", fontSize: 11, color: colors.textSecondary },
	body: { flex: 1 },
	// The month, and beside it (open foldable) the day's list
	pages: { flexDirection: "row" },
	calendar: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
	weekRow: { flexDirection: "row", paddingHorizontal: 4 },
	cell: { flex: 1, padding: 1.5 },
	tile: {
		flex: 1,
		borderRadius: 6,
		backgroundColor: colors.surface,
		paddingTop: 4,
		borderWidth: 1,
		borderColor: "transparent",
		overflow: "hidden",
	},
	// Selected day: outlined cell
	tileSelected: { borderColor: colors.textSecondary },
	dimmed: { opacity: 0.35 },
	dayNumberBox: {
		alignSelf: "center",
		minWidth: 22,
		height: 20,
		borderRadius: 6,
		alignItems: "center",
		justifyContent: "center",
	},
	// Today: the whole cell in faded red
	tileToday: { backgroundColor: `${colors.primary}66` },
	dayNumber: { fontSize: 12, fontWeight: "600", color: colors.text },
	sunday: { color: colors.primary },
	markArea: { flex: 1, marginTop: 3 },
	bars: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		bottom: 0,
		paddingHorizontal: 3,
		gap: 2,
	},
	bar: { height: 3, borderRadius: 2 },
	chips: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		bottom: 0,
		paddingHorizontal: 2,
		gap: 2,
	},
	// Line height / gap match CHIP_LINE_H / CHIP_GAP in MonthGrid
	chip: {
		fontSize: 9,
		lineHeight: 12,
		color: colors.text,
		borderRadius: 3,
		paddingHorizontal: 2,
		overflow: "hidden",
	},
	// "+n more": a quieter chip in its kind's colour (tinted fill, coloured text) — reads as
	// "more of these", not as one more title
	chipMore: {
		fontSize: 9,
		lineHeight: 12,
		fontWeight: "700",
		borderRadius: 3,
		paddingHorizontal: 3,
		overflow: "hidden",
	},
	chipMoreShow: { color: colors.text, backgroundColor: `${colors.primary}59` },
	chipMoreMovie: { color: colors.text, backgroundColor: `${colors.moviePurple}59` },
	// Opaque layer over the calendar; its top edge is the calendar's visible bottom
	listArea: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		overflow: "hidden",
		backgroundColor: colors.background,
	},
	// "15 THU" over each day's list
	dayHeader: {
		flexDirection: "row",
		alignItems: "baseline",
		gap: 6,
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.lg,
		paddingBottom: spacing.md,
	},
	dayHeaderNumber: { ...typography.title, fontSize: 26 },
	// Plain label, no red fill — reads like the other day headers
	todayTag: {},
	todayTagText: { ...typography.title, fontSize: 18, letterSpacing: 1 },
	dayHeaderWeekday: {
		fontSize: 12,
		fontWeight: "700",
		color: colors.textSecondary,
		letterSpacing: 1,
	},
	skeletonHeader: {
		width: 120,
		height: 26,
		borderRadius: 6,
		marginHorizontal: spacing.lg,
		marginTop: spacing.lg,
		marginBottom: spacing.md,
		backgroundColor: colors.surfaceLight,
	},
	skeletonCard: {
		height: CARD_MIN_HEIGHT,
		marginHorizontal: spacing.lg,
		marginBottom: spacing.md,
		borderRadius: 16,
		backgroundColor: colors.surfaceLight,
	},
	// Full view popup's gesture root: no visuals (its native view can't round or clip on Android)
	popupRoot: { alignSelf: "stretch" },
	// Full view: a day's cards in a popup
	dayPopup: {
		backgroundColor: colors.background,
		borderRadius: 20,
		borderWidth: 1,
		borderColor: colors.border,
		paddingBottom: spacing.sm,
		overflow: "hidden",
	},
	// One day in the full-view popup's pager: fills the popup's fixed height
	popupPage: {
		flex: 1,
	},
	modalContent: {
		backgroundColor: colors.surface,
		borderRadius: 16,
		width: 200,
		height: 350,
		paddingVertical: spacing.lg,
		alignItems: "center",
	},
	modalTitle: { ...typography.subtitle, marginBottom: spacing.md },
	yearList: { flex: 1, width: "100%" },
	yearItem: { height: 52, justifyContent: "center", alignItems: "center" },
	yearItemActive: {
		backgroundColor: colors.primary,
		marginHorizontal: spacing.lg,
		borderRadius: 8,
	},
	yearItemText: { ...typography.body, fontSize: 18, color: colors.textSecondary },
	yearItemTextActive: { color: colors.onPrimary, fontWeight: "700" },
}));
