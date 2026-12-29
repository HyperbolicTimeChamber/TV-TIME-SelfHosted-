import { StyleSheet, View } from "react-native";
import { DigestLayout } from "../../enums";
import { colors, spacing, themedStyles } from "../../theme";

const POSTER = { width: 26, height: 39 } as const;
/** Places a day's capsule spans, in order: the first day has two titles */
const STRIP_DAYS = [2, 1, 1, 1];
/** Covers in each day's row */
const LIST_DAYS = [2, 1, 1];

/** A sketch of the weekly digest's card, under the setting that picks it */
export default function WeekCardPreview({ layout }: Readonly<{ layout: DigestLayout }>) {
	return (
		<View style={styles.card} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
			<View style={styles.title} />
			{layout === DigestLayout.STRIP ? (
				<View style={styles.strip}>
					{STRIP_DAYS.map((places, day) => (
						<View key={day} style={{ flex: places }}>
							<View style={[styles.capsule, day === 0 && styles.first]} />
							<View style={styles.tiles}>
								{Array.from({ length: places }, (_, i) => (
									<View key={i} style={styles.tile}>
										<View style={styles.poster} />
									</View>
								))}
							</View>
						</View>
					))}
				</View>
			) : (
				LIST_DAYS.map((covers, day) => (
					<View key={day} style={styles.row}>
						<View style={styles.date} />
						<View style={styles.fan}>
							{Array.from({ length: covers }, (_, i) => (
								<View key={i} style={[styles.cover, { left: i * 8, zIndex: covers - i }]} />
							))}
						</View>
						<View style={styles.words}>
							<View style={styles.name} />
							<View style={styles.detail} />
						</View>
					</View>
				))
			)}
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		card: {
			height: 116,
			marginTop: spacing.md,
			padding: spacing.md,
			borderRadius: 16,
			backgroundColor: colors.surfaceLight,
		},
		title: { width: 92, height: 8, borderRadius: 4, backgroundColor: colors.text, opacity: 0.8, marginBottom: spacing.sm },
		strip: { flexDirection: "row", marginTop: spacing.xs },
		capsule: { height: 9, marginHorizontal: 3, borderRadius: 5, backgroundColor: colors.textMuted, opacity: 0.45 },
		first: { backgroundColor: colors.primary, opacity: 1 },
		tiles: { flexDirection: "row", marginTop: spacing.xs + 1 },
		tile: { flex: 1, alignItems: "center" },
		poster: { ...POSTER, borderRadius: 4, backgroundColor: colors.textMuted },
		row: { flexDirection: "row", alignItems: "center", marginTop: spacing.xs },
		date: { width: 14, height: 14, borderRadius: 4, backgroundColor: colors.primary, marginRight: spacing.sm },
		fan: { width: 28, height: 20 },
		cover: {
			position: "absolute",
			width: 14,
			height: 20,
			borderRadius: 3,
			borderRightWidth: 1,
			borderColor: colors.surfaceLight,
			backgroundColor: colors.textMuted,
		},
		words: { flex: 1, gap: 4 },
		name: { width: "55%", height: 6, borderRadius: 3, backgroundColor: colors.text, opacity: 0.7 },
		detail: { width: "34%", height: 5, borderRadius: 3, backgroundColor: colors.textMuted, opacity: 0.7 },
	}),
);
