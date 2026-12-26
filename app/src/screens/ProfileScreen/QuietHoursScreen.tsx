import React from "react";
import { QuietMode } from "../../enums";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import SettingsPage from "./SettingsPage";
import { Chips, Detail, HourStepper, Section, SwitchRow, WeekdaysChips } from "./NotificationControls";

const QUIET_MODE_OPTIONS = [
	{ value: QuietMode.DEFER, label: "Hold till morning" },
	{ value: QuietMode.IMPORTANT, label: "Let big ones through" },
	{ value: QuietMode.DROP, label: "Skip them" },
];
const QUIET_MODE_HINTS: Record<QuietMode, string> = {
	[QuietMode.DEFER]: "Overnight alerts wait and arrive together",
	[QuietMode.IMPORTANT]: "Premieres, finales and movie releases still arrive; the rest wait",
	[QuietMode.DROP]: "Alerts that land in quiet hours are never sent",
};

/** Settings → Notifications → Quiet hours: when alerts stay silent, and what happens to them meanwhile */
export default function QuietHoursScreen() {
	const { prefs, edit } = useNotifyPrefs();
	return (
		<SettingsPage title="Quiet hours">
			<Section title="Overnight">
				<SwitchRow
					first
					label="Quiet hours"
					hint={prefs.quiet.on ? QUIET_MODE_HINTS[prefs.quiet.mode] : "Alerts arrive whenever they happen"}
					value={prefs.quiet.on}
					onChange={(v) => edit((p) => void (p.quiet.on = v))}
				/>
				{prefs.quiet.on ? (
					<>
						<Detail label="From">
							<HourStepper label="Quiet hours start" value={prefs.quiet.startHour} onChange={(v) => edit((p) => void (p.quiet.startHour = v))} />
						</Detail>
						<Detail label="Until">
							<HourStepper label="Quiet hours end" value={prefs.quiet.endHour} onChange={(v) => edit((p) => void (p.quiet.endHour = v))} />
						</Detail>
						<Detail label="Held alerts arrive at">
							<HourStepper label="Morning alert time" value={prefs.quiet.morningHour} onChange={(v) => edit((p) => void (p.quiet.morningHour = v))} />
						</Detail>
						<Detail label="On these days">
							<WeekdaysChips value={prefs.quiet.days} onChange={(v) => edit((p) => void (p.quiet.days = v))} />
						</Detail>
						<Detail label="During quiet hours">
							<Chips options={QUIET_MODE_OPTIONS} value={prefs.quiet.mode} onChange={(v) => edit((p) => void (p.quiet.mode = v))} />
						</Detail>
					</>
				) : null}
			</Section>
		</SettingsPage>
	);
}
