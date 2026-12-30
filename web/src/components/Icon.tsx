import { memo, type CSSProperties } from "react";
import type { IconName } from "@app/enums";
import { ICON_BOX, ICON_DRAWINGS, ICON_STROKE } from "@app/utils/iconDrawings";

interface Props {
	name: IconName;
	size?: number;
	color?: string;
	/** The solid drawing, where the set has one (on states, the active tab) */
	filled?: boolean;
	className?: string;
	style?: CSSProperties;
}

/** The app's one icon component (app components/Icon): a size × size box. Decorative */
function Icon({
	name,
	size = 24,
	color = "currentColor",
	filled,
	className,
	style,
}: Readonly<Props>) {
	const drawing = ICON_DRAWINGS[name];
	const shapes = (filled && drawing.filled) || drawing.outline;
	return (
		<svg
			width={size}
			height={size}
			viewBox={`0 0 ${ICON_BOX} ${ICON_BOX}`}
			className={className}
			style={style}
			aria-hidden
			focusable="false"
		>
			{shapes.map(({ d, fill, width = ICON_STROKE }) => (
				<path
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
		</svg>
	);
}

export default memo(Icon);
