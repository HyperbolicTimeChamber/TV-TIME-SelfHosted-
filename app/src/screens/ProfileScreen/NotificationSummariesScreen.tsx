import React from "react";
import { DigestLayout, PictureStyle } from "../../enums";
import { weekLayoutOf } from "../../utils/airingPlan";
import { LIMITS } from "../../utils/notifyConfig";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import { Collapse } from "../../components/AccordionArrow";
import SettingsPage from "./SettingsPage";
import WeekCardPreview from "./WeekCardPreview";
import { Choices, Detail, HourRow, NumberSlider, Section, SwitchRow, WeekdayChoice } from "./NotificationControls";

/** How the weekly digest looks */
const WEEK_CARDS = [
	{ value: DigestLayout.DAYS, label: "Day list" },
	{ value: DigestLayout.STRIP, label: "Poster strip" },
];

/** Settings → Notifications → Summaries & reminders: the digests, and the nudges to come back */
export default function NotificationSummariesScreen() {
	const { prefs, edit } = useNotifyPrefs();
	const pictures = prefs.look.picture === PictureStyle.RICH;
	const layout = weekLayoutOf(prefs.look);
	return (
		<SettingsPage title="Summaries & reminders">
			<Section title="Summaries">
				<SwitchRow
					first
					label="Weekly digest"
					hint="What is coming up in the days ahead: one alert for shows, one for movies"
					value={prefs.weeklyDigest.on}
					onChange={(v) => edit((p) => void (p.weeklyDigest.on = v))}
				/>
				<Collapse open={prefs.weeklyDigest.on}>
					<WeekdayChoice value={prefs.weeklyDigest.weekday} onChange={(v) => edit((p) => void (p.weeklyDigest.weekday = v))} />
					<HourRow label="Time" value={prefs.weeklyDigest.hour} onChange={(v) => edit((p) => void (p.weeklyDigest.hour = v))} />
					<Detail label="Covers the next" unit="days">
						<NumberSlider
							label="Weekly digest covers days"
							value={prefs.weeklyDigest.windowDays}
							limit={LIMITS.windowDays}
							unit="day"
							onChange={(v) => edit((p) => void (p.weeklyDigest.windowDays = v))}
						/>
					</Detail>
					<Detail
						label="Card style"
						note={pictures ? undefined : "Pictures are off for alerts, so the day list is used, without covers"}
					>
						{pictures ? (
							<Choices options={WEEK_CARDS} value={layout} onChange={(v) => edit((p) => void (p.look.weekLayout = v))} />
						) : null}
						<WeekCardPreview layout={layout} />
					</Detail>
				</Collapse>
				<SwitchRow
					label="Daily digest"
					hint="One morning alert listing what airs today"
					value={prefs.dailyDigest.on}
					onChange={(v) => edit((p) => void (p.dailyDigest.on = v))}
				/>
				<Collapse open={prefs.dailyDigest.on}>
					<HourRow label="Time" value={prefs.dailyDigest.hour} onChange={(v) => edit((p) => void (p.dailyDigest.hour = v))} />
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
					<WeekdayChoice value={prefs.backlog.weekday} onChange={(v) => edit((p) => void (p.backlog.weekday = v))} />
					<HourRow label="Time" value={prefs.backlog.hour} onChange={(v) => edit((p) => void (p.backlog.hour = v))} />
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
