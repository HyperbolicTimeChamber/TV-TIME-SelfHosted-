import React, { useRef, useEffect } from "react";
import {
	View,
	Text,
	TouchableOpacity,
	Animated,
	StyleSheet,
	LayoutChangeEvent,
	StyleProp,
	ViewStyle,
} from "react-native";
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
	const slideAnim = useRef(new Animated.Value(0)).current;
	const tabWidths = useRef<number[]>([]);
	const tabOffsets = useRef<number[]>([]);
	const [, redraw] = React.useReducer((n: number) => n + 1, 0);

	useEffect(() => {
		if (tabOffsets.current.length === tabs.length) {
			Animated.spring(slideAnim, {
				toValue: tabOffsets.current[activeIndex] || 0,
				useNativeDriver: true,
				tension: 180,
				friction: 20,
			}).start();
		}
	}, [activeIndex, slideAnim, tabs.length]);

	const handleLayout = (index: number) => (e: LayoutChangeEvent) => {
		const { x, width } = e.nativeEvent.layout;
		const changed = tabWidths.current[index] !== width;
		tabWidths.current[index] = width;
		tabOffsets.current[index] = x;
		if (tabWidths.current.filter(Boolean).length === tabs.length) {
			slideAnim.setValue(tabOffsets.current[activeIndex] || 0);
			// The pill takes the measured width: again when the tabs change size (unfolded, turned)
			if (changed) redraw();
		}
	};

	const pillWidth = tabWidths.current[activeIndex] || 0;

	return (
		<View style={[styles.container, style]}>
			<View style={styles.track}>
			<Animated.View
				style={[
					styles.pill,
					{
						width: pillWidth || `${100 / tabs.length}%`,
						transform: [{ translateX: slideAnim }],
					},
				]}
			/>
			{tabs.map((tab, index) => (
				<TouchableOpacity
					key={tab.key}
					style={styles.tab}
					onPress={() => onTabPress(tab.key)}
					onLayout={handleLayout(index)}
					activeOpacity={0.7}
				>
					<Text
						allowFontScaling={false}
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
		// Tab offsets include the track's padding: start the pill at the track edge
		left: 0,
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
