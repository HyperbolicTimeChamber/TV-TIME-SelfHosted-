import React from "react";
import { StyleSheet, View } from "react-native";
import { QuietMode } from "../../enums";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import { Collapse } from "../../components/AccordionArrow";
import QuietDial from "../../components/QuietDial";
import { spacing } from "../../theme";
import SettingsPage from "./SettingsPage";
import { Choices, Detail, HourRow, Section, SwitchRow, WeekdaysChoice } from "./NotificationControls";

const QUIET_MODE_OPTIONS = [
	{ value: QuietMode.DEFER, label: "Hold Them" },
	{ value: QuietMode.IMPORTANT, label: "Big Ones Only" },
	{ value: QuietMode.DROP, label: "Skip Them" },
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
			<Section>
				<SwitchRow
					first
					label="Quiet hours"
					hint="Keeps your phone quiet overnight"
					value={prefs.quiet.on}
					onChange={(v) => edit((p) => void (p.quiet.on = v))}
				/>
			</Section>
			<Collapse open={prefs.quiet.on}>
				<QuietDial
					start={prefs.quiet.startHour}
					end={prefs.quiet.endHour}
					onChange={(start, end) =>
						edit((p) => {
							p.quiet.startHour = start;
							p.quiet.endHour = end;
						})
					}
				/>
				<Section>
					<View style={styles.top}>
						<WeekdaysChoice value={prefs.quiet.days} onChange={(v) => edit((p) => void (p.quiet.days = v))} />
					</View>
					<Detail own label="Alerts in that time" note={QUIET_MODE_HINTS[prefs.quiet.mode]}>
						<Choices options={QUIET_MODE_OPTIONS} value={prefs.quiet.mode} onChange={(v) => edit((p) => void (p.quiet.mode = v))} />
					</Detail>
					<Collapse open={prefs.quiet.mode !== QuietMode.DROP}>
						<HourRow
							own
							label="Held alerts arrive at"
							value={prefs.quiet.morningHour}
							onChange={(v) => edit((p) => void (p.quiet.morningHour = v))}
						/>
					</Collapse>
				</Section>
			</Collapse>
		</SettingsPage>
	);
}

const styles = StyleSheet.create({ top: { paddingTop: spacing.md } });
