import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

/**
 * A light tick for values going by under the finger. Android: the system's own short tick. `selectionAsync` there is
 * a faint 50 ms buzz, and each new one cuts the last short, so a drag over several values felt like nothing
 */
export function tickHaptic() {
	const tick =
		Platform.OS === "android"
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick)
			: Haptics.selectionAsync();
	tick.catch(() => {});
}
