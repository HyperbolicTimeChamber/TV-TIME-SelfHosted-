import React, { createContext, useContext } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import SwipeBackView, { useSwipeBackPop } from "../../components/SwipeBackView";
import { CircleBackButton, CIRCLE_BUTTON_SIZE } from "../../components/CircleButton";
import type { ProfileStackParamList } from "../../types";
import { spacing, typography, themedStyles } from "../../theme";

/** True for a settings page drawn beside the Settings list (open foldable): nothing to go back to */
export const SettingsPaneContext = createContext(false);

/** A settings page's outside: swipe right to leave. Beside the Settings list: just the page */
export function SettingsFrame({
	style,
	children,
}: Readonly<{ style: StyleProp<ViewStyle>; children: React.ReactNode }>) {
	const beside = useContext(SettingsPaneContext);
	const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParamList>>();
	const swipeBack = useSwipeBackPop(navigation);
	if (beside) return <View style={style}>{children}</View>;
	return (
		<SwipeBackView onBack={() => navigation.goBack()} {...swipeBack} style={style}>
			{children}
		</SwipeBackView>
	);
}

/** Back button and centred title. Beside the Settings list: the title alone, over the page's cards */
export function SettingsHeader({ title }: Readonly<{ title: string }>) {
	const beside = useContext(SettingsPaneContext);
	const navigation = useNavigation();
	return (
		<View style={[styles.row, beside && styles.rowBeside]}>
			{!beside && <CircleBackButton onPress={() => navigation.goBack()} />}
			<Text allowFontScaling={false} style={[styles.title, beside && styles.titleBeside]}>
				{title}
			</Text>
			{!beside && <View style={styles.spacer} />}
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		row: {
			flexDirection: "row",
			alignItems: "center",
			paddingHorizontal: spacing.sm,
			paddingVertical: spacing.sm,
		},
		// As tall as the Settings list's own header, so both sides' cards start level
		rowBeside: { height: CIRCLE_BUTTON_SIZE + spacing.sm * 2, paddingHorizontal: spacing.lg },
		spacer: { width: CIRCLE_BUTTON_SIZE },
		title: { ...typography.title, flex: 1, textAlign: "center", fontSize: 18 },
		titleBeside: { textAlign: "left" },
	}),
);
