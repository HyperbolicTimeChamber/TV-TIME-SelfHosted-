import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import Reanimated from "react-native-reanimated";
import { usePillGlide } from "../../hooks/usePillGlide";
import { colors, themedStyles } from "../../theme";
import { SearchTab } from "../../enums";

const WORD_W = 86;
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
	const line = usePillGlide(index, index * (WORD_W + WORD_GAP), WORD_W);
	return (
		<View style={styles.row} accessibilityRole="tablist">
			<Reanimated.View style={[styles.line, line]} />
			{TABS.map((tab) => (
				<TouchableOpacity
					key={tab.key}
					style={styles.word}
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
		row: { flexDirection: "row", alignSelf: "flex-start", gap: WORD_GAP },
		// left / width: usePillGlide
		line: {
			position: "absolute",
			bottom: 4,
			height: 3,
			borderRadius: 2,
			backgroundColor: colors.primary,
		},
		word: { width: WORD_W, height: 44, alignItems: "center", justifyContent: "center" },
		label: { fontSize: 17, fontWeight: "600", color: colors.textSecondary },
		labelActive: { color: colors.text },
	}),
);
