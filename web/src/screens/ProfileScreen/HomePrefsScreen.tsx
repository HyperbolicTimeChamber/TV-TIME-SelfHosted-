import { useAppPrefsStore } from "@app/stores/appPrefsStore";
import { HOME_TAB_OPTIONS } from "@app/utils/appPrefs";
import SlidingTabs from "../../components/SlidingTabs";
import SettingsPage from "./SettingsPage";
import { SettingsSection } from "./SettingsParts";
import styles from "./styles/SettingsPlaceholder.module.scss";

const HOME_TABS = HOME_TAB_OPTIONS.map(({ value, label }) => ({ key: value, label }));

/** Settings -> Home (app HomePrefsScreen): which of Home's tabs a visit opens on (this browser) */
export default function HomePrefsScreen() {
	const homeTab = useAppPrefsStore((s) => s.prefs.homeTab);
	const update = useAppPrefsStore((s) => s.update);
	return (
		<SettingsPage title="Home">
			<SettingsSection title="Open Home on">
				<div className={styles.choices}>
					<span className={styles.rowHint}>
						Shown when you open the app, and again when you come back to it. Saved in this browser.
					</span>
					<SlidingTabs
						className={styles.choiceTabs}
						tabs={HOME_TABS}
						activeKey={homeTab}
						onTabPress={(value) => update({ homeTab: value })}
					/>
				</div>
			</SettingsSection>
		</SettingsPage>
	);
}
