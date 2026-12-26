import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors, themedStyles } from "../theme";

const WIDTH = 5;

/**
 * The point where a card's MOVIE label runs into the tag after it. As tall as the row makes it: at a fixed height it
 * fell short of the labels, whose height goes by the phone's font, and left a notch in the tag's edge
 */
export default function TagArrow({ style }: Readonly<{ style?: StyleProp<ViewStyle> }>) {
	return (
		<View style={[styles.join, style]}>
			{/* Out of the layout: a 100% height in it is taken of the whole card, and the tag grew to that */}
			<View style={StyleSheet.absoluteFill}>
				<Svg width="100%" height="100%" viewBox="0 0 10 10" preserveAspectRatio="none">
					<Path d="M0 0L10 5L0 10Z" fill={colors.moviePurple} />
				</Svg>
			</View>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		join: { width: WIDTH, alignSelf: "stretch", backgroundColor: colors.warningAmber },
	}),
);
