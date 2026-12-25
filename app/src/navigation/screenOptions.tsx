import { StyleSheet, Text } from "react-native";
import { colors, themedStyles } from "../theme";

/** Native header title drawn as a Text: the platform's own one grows with the phone's font size */
function HeaderTitle({ children }: Readonly<{ children?: string }>) {
	return (
		<Text allowFontScaling={false} numberOfLines={1} style={styles.headerTitle}>
			{children}
		</Text>
	);
}

export const stackScreenOptions = themedStyles(() => ({
	headerStyle: { backgroundColor: colors.background },
	headerTintColor: colors.text,
	headerTitle: HeaderTitle,
	headerBackTitle: "",
	contentStyle: { backgroundColor: colors.background },
}));

/**
 * Screens with a swipe-back (SwipeBackView / Watch History's pager): a transparent modal keeps the
 * screen underneath drawn, so the swipe reveals it — a regular native-stack push leaves it black
 */
export const swipeBackScreenOptions = {
	headerShown: false,
	presentation: "transparentModal" as const,
	animation: "slide_from_right" as const,
	contentStyle: { backgroundColor: "transparent" },
};

const styles = themedStyles(() =>
	StyleSheet.create({
		headerTitle: { fontSize: 20, fontWeight: "600", color: colors.text },
	}),
);
