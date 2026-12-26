import { useCallback, useState } from "react";
import type { LayoutChangeEvent } from "react-native";

/**
 * Android only stretches a page that scrolls; one that fits felt stuck. `minHeight` makes its content a hair taller
 * than the scroll view, so pulling it stretches as on any other
 */
export function useAlwaysStretches() {
	const [height, setHeight] = useState(0);
	const onLayout = useCallback((e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height), []);
	return { onLayout, minHeight: height > 0 ? height + 1 : undefined };
}
