import { SheetCollapse } from "../../components/BottomSheet";
import TickSlider from "../../components/TickSlider";
import { CALENDAR_LOAD_STEP } from "@app/enums";
import { useAppPrefsStore } from "@app/stores/appPrefsStore";
import { CALENDAR_LOAD_LIMIT, loadDaysLabel } from "@app/utils/appPrefs";
import SettingsPage from "./SettingsPage";
import { SettingsSection, SettingsSwitch } from "./SettingsParts";
import styles from "./styles/SettingsPlaceholder.module.scss";

/** Settings -> Calendar (app CalendarPrefsScreen): the page on or off, and how much it loads */
export default function CalendarPrefsScreen() {
	const enabled = useAppPrefsStore((s) => s.prefs.calendarEnabled);
	const days = useAppPrefsStore((s) => s.prefs.calendarLoadDays);
	const update = useAppPrefsStore((s) => s.update);
	return (
		<SettingsPage title="Calendar">
			<SettingsSection>
				<SettingsSwitch
					label="Show Calendar"
					hint="Off removes the page and its tab-bar icon, and nothing is loaded for it."
					checked={enabled}
					onChange={(calendarEnabled) => update({ calendarEnabled })}
				/>
				<SheetCollapse open={enabled}>
					<div className={styles.slider}>
						<span className={styles.rowText}>
							Load ahead <span className={styles.sliderUnit}>(days)</span>
						</span>
						<span className={styles.rowHint}>
							{days === 0
								? "Loads the current month. Other months load when you ask for them."
								: `Loads today and the next ${days} days. Other dates load when you ask for them.`}
						</span>
						<TickSlider
							aria-label="Days of the Calendar to load"
							value={days / CALENDAR_LOAD_STEP}
							limit={CALENDAR_LOAD_LIMIT}
							onChange={(steps) => update({ calendarLoadDays: steps * CALENDAR_LOAD_STEP })}
							shown={days}
							bubble={days === 0 ? loadDaysLabel(0) : undefined}
							words={loadDaysLabel(days)}
						/>
					</div>
				</SheetCollapse>
			</SettingsSection>
		</SettingsPage>
	);
}
