import React from "react";
import { useAppPrefsStore } from "../../stores/appPrefsStore";
import { HOME_TAB_OPTIONS } from "../../utils/appPrefs";
import SettingsPage from "./SettingsPage";
import { Chips, Detail, Section } from "./NotificationControls";

/** Settings -> Home: which of Home's tabs the app opens on (this device) */
export default function HomePrefsScreen() {
	const homeTab = useAppPrefsStore((s) => s.prefs.homeTab);
	const update = useAppPrefsStore((s) => s.update);
	return (
		<SettingsPage title="Home">
			<Section title="Start tab">
				<Detail
					flush
					label="Open Home on"
					hint="Shown when you open the app, and again when you come back to it. Saved on this device."
				>
					<Chips options={HOME_TAB_OPTIONS} value={homeTab} onChange={(value) => update({ homeTab: value })} />
				</Detail>
			</Section>
		</SettingsPage>
	);
}
