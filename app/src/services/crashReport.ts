import { Platform } from "react-native";
import { getCrashlytics, recordError } from "@react-native-firebase/crashlytics";
import { MIXPANEL_TOKEN } from "../enums";
import { useUiStore } from "../stores";
import { trackErrorScreen } from "./mixpanel";

/**
 * An error screen came up: Crashlytics (app; web has none) and a Mixpanel event. Never throws: it
 * runs while the app is already recovering.
 * @returns whether a report went out (offline or without tracking set up: no)
 */
export function reportCrash(error: Error, area: string): boolean {
	try {
		recordError(getCrashlytics(), error, `ErrorScreen:${area}`);
		trackErrorScreen(area, error);
		const hasReporter = Platform.OS !== "web" || !!MIXPANEL_TOKEN;
		return hasReporter && useUiStore.getState().isConnected !== false;
	} catch {
		return false;
	}
}
