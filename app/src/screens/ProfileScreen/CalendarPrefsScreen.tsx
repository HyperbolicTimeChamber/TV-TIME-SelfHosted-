import React, { useCallback, useEffect, useRef, useState } from "react";
import { CALENDAR_LOAD_STEP } from "../../enums";
import { useAppPrefsStore } from "../../stores/appPrefsStore";
import { SWITCH_SETTLED_MS } from "../../utils/squashSwitch";
import { CALENDAR_LOAD_LIMIT, loadDaysLabel } from "../../utils/appPrefs";
import { Collapse } from "../../components/AccordionArrow";
import SettingsPage from "./SettingsPage";
import TickSlider from "../../components/TickSlider";
import { Detail, Section, SwitchRow } from "./NotificationControls";

/** Settings -> Calendar: whether the Calendar page exists, and how much it loads (this device) */
export default function CalendarPrefsScreen() {
	const saved = useAppPrefsStore((s) => s.prefs.calendarEnabled);
	const days = useAppPrefsStore((s) => s.prefs.calendarLoadDays);
	const update = useAppPrefsStore((s) => s.update);
	// Saving it rebuilds the navigator (App.tsx: one tab more or less), this page included, and the new switch is
	// drawn already flipped. So the switch moves first, and it's saved once that has been seen (or on leaving)
	const [enabled, setEnabled] = useState(saved);
	const waiting = useRef<{ value: boolean; timer: ReturnType<typeof setTimeout> } | null>(null);
	const save = useCallback(() => {
		const change = waiting.current;
		if (!change) return;
		clearTimeout(change.timer);
		waiting.current = null;
		if (change.value !== useAppPrefsStore.getState().prefs.calendarEnabled) {
			update({ calendarEnabled: change.value });
		}
	}, [update]);
	useEffect(() => save, [save]);
	const flip = (value: boolean) => {
		setEnabled(value);
		if (waiting.current) clearTimeout(waiting.current.timer);
		waiting.current = { value, timer: setTimeout(save, SWITCH_SETTLED_MS) };
	};
	return (
		<SettingsPage title="Calendar">
			<Section>
				<SwitchRow
					first
					label="Show Calendar"
					hint="Off removes the page and its tab-bar icon, and nothing is loaded for it."
					value={enabled}
					onChange={flip}
				/>
				<Collapse open={enabled}>
					<Detail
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
				</Collapse>
			</Section>
		</SettingsPage>
	);
}
