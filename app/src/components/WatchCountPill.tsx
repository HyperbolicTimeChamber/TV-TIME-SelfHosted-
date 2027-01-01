import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, tint, themedStyles } from "../theme";
import { COMPACT_PILL_MAX_SCALE } from "../enums";

interface Props {
	count: number;
	label?: string;
	/** The smaller size on a list card's tag line (Watch History's cards use the full size) */
	compact?: boolean;
	/** Over a backdrop beside the back / share buttons: their dark overlay fill */
	overlay?: boolean;
	/** On a themed card (Watch History's), not on a photo */
	onCard?: boolean;
}

/**
 * "Watch Count" + the count in a lighter grey circle on the pill's right end — the one pill Watch
 * History's cards and a list card's tag line both show. The right padding equals the vertical
 * padding, so the circle sits concentric with the rounded end.
 */
export default function WatchCountPill({
	count,
	label = "Watch Count",
	compact = false,
	overlay = false,
	onCard = false,
}: Readonly<Props>) {
	const size = compact ? compactStyles : fullStyles;
	const maxScale = compact ? COMPACT_PILL_MAX_SCALE : undefined;
	return (
		<View style={[styles.pill, size.pill, overlay && styles.overlay, onCard && styles.cardPill]}>
			<Text
				maxFontSizeMultiplier={maxScale}
				style={[styles.text, size.text, onCard && styles.cardText]}
			>
				{label}
			</Text>
			<View style={[styles.circle, size.circle, onCard && styles.cardCircle]}>
				<Text
					maxFontSizeMultiplier={maxScale}
					style={[styles.text, size.text, onCard && styles.cardText]}
				>
					{count}
				</Text>
			</View>
		</View>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	pill: {
		flexDirection: "row",
		alignItems: "center",
		borderRadius: 999,
		// Image glass: white at 22% — translucent over the photo, in every theme
		backgroundColor: tint(colors.onImage, 0.22),
	},
	overlay: { backgroundColor: colors.badgeOverlay },
	cardPill: { backgroundColor: colors.cardChip },
	cardCircle: { backgroundColor: colors.cardChipStrong },
	cardText: { color: colors.onCard },
	// No extra font padding: Android adds it above the digits, which pushed the count off-centre
	text: { color: colors.onImage, fontWeight: "700", includeFontPadding: false },
	circle: {
		alignItems: "center",
		justifyContent: "center",
		// Lighter than the pill (white 40% vs 22%)
		backgroundColor: tint(colors.onImage, 0.4),
	},
}));

const fullStyles = StyleSheet.create({
	pill: { gap: 6, paddingLeft: 10, paddingRight: 5, paddingVertical: 5 },
	text: { fontSize: 14, lineHeight: 18 },
	circle: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6 },
});

const compactStyles = StyleSheet.create({
	// 26 tall (the 18 circle + 4 + 4), like the other tags on the line
	pill: { gap: 4, paddingLeft: 8, paddingRight: 4, paddingVertical: 4 },
	text: { fontSize: 11, lineHeight: 16 },
	circle: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4 },
});
