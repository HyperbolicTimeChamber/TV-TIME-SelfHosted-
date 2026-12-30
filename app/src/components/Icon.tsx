import { memo } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { IconName } from "../enums";
import { colors } from "../theme";
import { ICON_BOX, ICON_DRAWINGS, ICON_STROKE } from "../utils/iconDrawings";

interface Props {
	name: IconName;
	size?: number;
	color?: string;
	/** The solid drawing, where the set has one (on states, the active tab) */
	filled?: boolean;
	style?: StyleProp<ViewStyle>;
}

/** The app's one icon component: a size × size box. Decorative (screen readers skip it) */
function Icon({ name, size = 24, color = colors.text, filled, style }: Readonly<Props>) {
	const drawing = ICON_DRAWINGS[name];
	const shapes = (filled && drawing.filled) || drawing.outline;
	return (
		<Svg
			width={size}
			height={size}
			viewBox={`0 0 ${ICON_BOX} ${ICON_BOX}`}
			style={style}
			accessible={false}
			importantForAccessibility="no-hide-descendants"
			accessibilityElementsHidden
		>
			{shapes.map(({ d, fill, width = ICON_STROKE }) => (
				<Path
					key={d}
					d={d}
					fill={fill ? color : "none"}
					fillRule={width ? "nonzero" : "evenodd"}
					stroke={width ? color : "none"}
					strokeWidth={width}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			))}
		</Svg>
	);
}

export default memo(Icon);
