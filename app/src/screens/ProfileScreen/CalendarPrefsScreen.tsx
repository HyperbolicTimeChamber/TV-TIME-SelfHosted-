import React from "react";
import { CALENDAR_LOAD_STEP } from "../../enums";
import { useAppPrefsStore } from "../../stores/appPrefsStore";
import { CALENDAR_LOAD_LIMIT, loadDaysLabel } from "../../utils/appPrefs";
import SettingsPage from "./SettingsPage";
import TickSlider from "../../components/TickSlider";
import { Detail, Section, SwitchRow } from "./NotificationControls";

/** Settings -> Calendar: whether the Calendar page exists, and how much it loads (this device) */
export default function CalendarPrefsScreen() {
	const enabled = useAppPrefsStore((s) => s.prefs.calendarEnabled);
	const days = useAppPrefsStore((s) => s.prefs.calendarLoadDays);
	const update = useAppPrefsStore((s) => s.update);
	return (
		<SettingsPage title="Calendar">
			<Section title="Page">
				<SwitchRow
					first
					label="Show Calendar"
					hint="Off removes the page and its tab-bar icon, and nothing is loaded for it."
					value={enabled}
					onChange={(calendarEnabled) => update({ calendarEnabled })}
				/>
			</Section>
			{enabled && (
				<Section title="Data">
					<Detail
						flush
						label="Load ahead"
						unit="days"
						hint={
							days === 0
								? "Loads the current month. Other months load when you ask for them."
								: `Loads today and the next ${days} days. Other dates load when you ask for them.`
						}
					>
						<TickSlider
							label="Days of the Calendar to load"
							value={days / CALENDAR_LOAD_STEP}
							limit={CALENDAR_LOAD_LIMIT}
							onChange={(steps) => update({ calendarLoadDays: steps * CALENDAR_LOAD_STEP })}
							shown={days}
							bubble={days === 0 ? loadDaysLabel(0) : undefined}
							words={loadDaysLabel(days)}
						/>
					</Detail>
				</Section>
			)}
		</SettingsPage>
	);
}
