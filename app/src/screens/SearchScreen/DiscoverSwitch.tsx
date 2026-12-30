import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, type LayoutChangeEvent } from "react-native";
import Reanimated from "react-native-reanimated";
import { usePillGlide } from "../../hooks/usePillGlide";
import { colors, spacing, themedStyles } from "../../theme";
import { SearchTab } from "../../enums";

const WORD_GAP = 24;
const TABS = [
	{ key: SearchTab.TRENDING, label: "Trending" },
	{ key: SearchTab.UPCOMING, label: "Upcoming" },
];

/** Trending | Upcoming over the start page's cards; the underline glides like the tab pills */
export default function DiscoverSwitch({
	active,
	onChange,
}: Readonly<{ active: SearchTab; onChange: (tab: SearchTab) => void }>) {
	const index = TABS.findIndex((t) => t.key === active);
	// Each word as wide as its text, so the line starts and ends with it
	const [places, setPlaces] = useState<{ x: number; width: number }[]>([]);
	const place = (at: number) => (e: LayoutChangeEvent) => {
		const { x, width } = e.nativeEvent.layout;
		setPlaces((prev) => {
			if (prev[at]?.x === x && prev[at]?.width === width) return prev;
			const next = [...prev];
			next[at] = { x, width };
			return next;
		});
	};
	const line = usePillGlide(index, places[index]?.x ?? 0, places[index]?.width ?? 0);
	return (
		<View style={styles.row} accessibilityRole="tablist">
			<Reanimated.View style={[styles.line, line]} />
			{TABS.map((tab, at) => (
				<TouchableOpacity
					key={tab.key}
					style={styles.word}
					onLayout={place(at)}
					onPress={() => onChange(tab.key)}
					activeOpacity={0.7}
					accessibilityRole="tab"
					accessibilityState={{ selected: tab.key === active }}
				>
					<Text
						allowFontScaling={false}
						numberOfLines={1}
						style={[styles.label, tab.key === active && styles.labelActive]}
					>
						{tab.label}
					</Text>
				</TouchableOpacity>
			))}
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		row: {
			flexDirection: "row",
			alignSelf: "flex-start",
			gap: WORD_GAP,
			paddingHorizontal: spacing.xs,
		},
		// left / width: usePillGlide
		line: {
			position: "absolute",
			bottom: 4,
			height: 3,
			borderRadius: 2,
			backgroundColor: colors.primary,
		},
		word: { height: 44, justifyContent: "center" },
		label: { fontSize: 17, fontWeight: "600", color: colors.textSecondary },
		labelActive: { color: colors.text },
	}),
);
