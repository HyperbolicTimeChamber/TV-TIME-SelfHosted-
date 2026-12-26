import React from "react";
import { LIMITS } from "../../utils/notifyConfig";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import { Collapse } from "../../components/AccordionArrow";
import SettingsPage from "./SettingsPage";
import { Detail, HourStepper, NumberSlider, Section, SwitchRow, WeekdayChoice } from "./NotificationControls";

/** Settings → Notifications → Summaries & reminders: the digests, and the nudges to come back */
export default function NotificationSummariesScreen() {
	const { prefs, edit } = useNotifyPrefs();
	return (
		<SettingsPage title="Summaries & reminders">
			<Section title="Summaries">
				<SwitchRow
					first
					label="Weekly digest"
					hint="What is coming up in the days ahead"
					value={prefs.weeklyDigest.on}
					onChange={(v) => edit((p) => void (p.weeklyDigest.on = v))}
				/>
				<Collapse open={prefs.weeklyDigest.on}>
					<Detail label="Day">
						<WeekdayChoice value={prefs.weeklyDigest.weekday} onChange={(v) => edit((p) => void (p.weeklyDigest.weekday = v))} />
					</Detail>
					<Detail inline label="Time">
						<HourStepper label="Weekly digest time" value={prefs.weeklyDigest.hour} onChange={(v) => edit((p) => void (p.weeklyDigest.hour = v))} />
					</Detail>
					<Detail label="Covers the next" unit="days">
						<NumberSlider
							label="Weekly digest covers days"
							value={prefs.weeklyDigest.windowDays}
							limit={LIMITS.windowDays}
							unit="day"
							onChange={(v) => edit((p) => void (p.weeklyDigest.windowDays = v))}
						/>
					</Detail>
				</Collapse>
				<SwitchRow
					label="Daily digest"
					hint="One morning alert listing what airs today"
					value={prefs.dailyDigest.on}
					onChange={(v) => edit((p) => void (p.dailyDigest.on = v))}
				/>
				<Collapse open={prefs.dailyDigest.on}>
					<Detail inline label="Time">
						<HourStepper label="Daily digest time" value={prefs.dailyDigest.hour} onChange={(v) => edit((p) => void (p.dailyDigest.hour = v))} />
					</Detail>
				</Collapse>
			</Section>

			<Section title="Reminders">
				<SwitchRow
					first
					label="Catch-up reminder"
					hint="A weekly count of episodes you haven't watched yet"
					value={prefs.backlog.on}
					onChange={(v) => edit((p) => void (p.backlog.on = v))}
				/>
				<Collapse open={prefs.backlog.on}>
					<Detail label="Day">
						<WeekdayChoice value={prefs.backlog.weekday} onChange={(v) => edit((p) => void (p.backlog.weekday = v))} />
					</Detail>
					<Detail inline label="Time">
						<HourStepper label="Catch-up time" value={prefs.backlog.hour} onChange={(v) => edit((p) => void (p.backlog.hour = v))} />
					</Detail>
				</Collapse>
				<SwitchRow
					label="Reopen reminder"
					hint="A nudge after a while without opening Watchloom"
					value={prefs.nudge.on}
					onChange={(v) => edit((p) => void (p.nudge.on = v))}
				/>
				<Collapse open={prefs.nudge.on}>
					<Detail label="After" unit="days">
						<NumberSlider
							label="Reopen reminder after days"
							value={prefs.nudge.days}
							limit={LIMITS.nudgeDays}
							unit="day"
							onChange={(v) => edit((p) => void (p.nudge.days = v))}
						/>
					</Detail>
				</Collapse>
			</Section>
		</SettingsPage>
	);
}
