import React, { useRef } from "react";
import {
	View,
	Text,
	TouchableOpacity,
	StyleSheet,
	LayoutChangeEvent,
	StyleProp,
	ViewStyle,
} from "react-native";
import Reanimated from "react-native-reanimated";
import { usePillGlide } from "../hooks/usePillGlide";
import { colors, spacing, typography, themedStyles } from "../theme";

interface Tab {
	key: string;
	label: string;
}

interface Props {
	tabs: Tab[];
	activeKey: string;
	onTabPress: (key: string) => void;
	/** Container overrides (e.g. transparent background on a black top bar) */
	style?: StyleProp<ViewStyle>;
}

export default function SlidingTabs({ tabs, activeKey, onTabPress, style }: Props) {
	const activeIndex = tabs.findIndex((t) => t.key === activeKey);
	const tabWidths = useRef<number[]>([]);
	const tabOffsets = useRef<number[]>([]);
	const [, redraw] = React.useReducer((n: number) => n + 1, 0);

	const handleLayout = (index: number) => (e: LayoutChangeEvent) => {
		const { x, width } = e.nativeEvent.layout;
		const changed = tabWidths.current[index] !== width || tabOffsets.current[index] !== x;
		tabWidths.current[index] = width;
		tabOffsets.current[index] = x;
		// The pill takes the measured tabs: again when they change size (unfolded, turned)
		if (changed && tabWidths.current.filter(Boolean).length === tabs.length) redraw();
	};

	const measured = tabWidths.current.filter(Boolean).length === tabs.length && activeIndex >= 0;
	const pill = usePillGlide(
		activeIndex,
		measured ? tabOffsets.current[activeIndex] : 0,
		measured ? tabWidths.current[activeIndex] : 0,
	);

	return (
		<View style={[styles.container, style]}>
			<View style={styles.track}>
			<Reanimated.View style={[styles.pill, pill]} />
			{tabs.map((tab, index) => (
				<TouchableOpacity
					key={tab.key}
					style={styles.tab}
					onPress={() => onTabPress(tab.key)}
					onLayout={handleLayout(index)}
					activeOpacity={0.7}
					accessibilityRole="tab"
					accessibilityState={{ selected: tab.key === activeKey }}
				>
					<Text
						allowFontScaling={false}
						numberOfLines={1}
						style={[styles.tabText, tab.key === activeKey && styles.tabTextActive]}
					>
						{tab.label}
					</Text>
				</TouchableOpacity>
			))}
			</View>
		</View>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	container: {
		flexDirection: "row",
		backgroundColor: colors.surface,
		borderBottomLeftRadius: 8,
		borderBottomRightRadius: 8,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.sm,
	},
	// Same look as SegmentedControl: grey rounded track, red pill on the pick
	track: {
		// Fills the row: its tabs are flex: 1, so a content-sized track collapsed them to nothing
		flex: 1,
		flexDirection: "row",
		position: "relative",
		padding: 3,
		borderRadius: 14,
		backgroundColor: colors.surfaceLight,
	},
	pill: {
		position: "absolute",
		// left / width: usePillGlide (tab offsets include the track's padding)
		top: 3,
		bottom: 3,
		borderRadius: 11,
		backgroundColor: colors.primary,
	},
	tab: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		minHeight: 34,
		borderRadius: 11,
	},
	tabText: {
		...typography.caption,
		fontWeight: "600",
		color: colors.textSecondary,
	},
	tabTextActive: {
		color: colors.onPrimary,
	},
}));
