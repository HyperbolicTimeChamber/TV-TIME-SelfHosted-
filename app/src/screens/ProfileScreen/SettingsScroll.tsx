import React from "react";
import { ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spacing } from "../../theme";
import { useAlwaysStretches } from "../../hooks/useAlwaysStretches";
import { RowTouchContext, useStopDrift } from "../../hooks/useStopDrift";

/**
 * A settings page's scroll: clear of the status bar and the nav bar, stretches at its ends also when the page fits,
 * and a tap right after scrolling counts
 */
export default function SettingsScroll({
	style,
	contentStyle,
	children,
}: Readonly<{
	style?: StyleProp<ViewStyle>;
	contentStyle?: StyleProp<ViewStyle>;
	children: React.ReactNode;
}>) {
	const { top, bottom } = useSafeAreaInsets();
	const { scroll, onRowTouch } = useStopDrift();
	const { onLayout, minHeight } = useAlwaysStretches();
	return (
		<RowTouchContext.Provider value={onRowTouch}>
			<ScrollView
				{...scroll}
				onLayout={onLayout}
				style={[style, { paddingTop: top }]}
				// The scroll view's own top padding isn't part of its content height
				contentContainerStyle={[contentStyle, { minHeight, paddingBottom: top + bottom + spacing.lg }]}
				keyboardShouldPersistTaps="handled"
			>
				{children}
			</ScrollView>
		</RowTouchContext.Provider>
	);
}
