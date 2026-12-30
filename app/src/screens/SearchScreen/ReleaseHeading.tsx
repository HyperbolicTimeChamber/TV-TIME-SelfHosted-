import { memo } from "react";
import { View, Text } from "react-native";
import { styles } from "./styles";

/** An Upcoming section's title and the days it covers, across the whole grid */
function ReleaseHeading({ title, range }: Readonly<{ title: string; range: string }>) {
	return (
		<View style={styles.releaseHeading}>
			<Text style={styles.releaseTitle}>{title}</Text>
			{range ? <Text style={styles.releaseRange}>{range}</Text> : null}
		</View>
	);
}

export default memo(ReleaseHeading);
