import { useAppPrefsStore } from "@app/stores/appPrefsStore";
import { HOME_TAB_OPTIONS } from "@app/utils/appPrefs";
import SettingsPage from "./SettingsPage";
import { SettingsSection } from "./SettingsParts";
import styles from "./styles/SettingsPlaceholder.module.scss";

/** Settings -> Home (app HomePrefsScreen): which of Home's tabs a visit opens on (this browser) */
export default function HomePrefsScreen() {
	const homeTab = useAppPrefsStore((s) => s.prefs.homeTab);
	const update = useAppPrefsStore((s) => s.update);
	return (
		<SettingsPage title="Home">
			<SettingsSection title="Open Home on" role="radiogroup" aria-label="Open Home on">
				{HOME_TAB_OPTIONS.map((option) => {
					const on = option.value === homeTab;
					return (
						<button
							key={option.value}
							type="button"
							role="radio"
							aria-checked={on}
							className={styles.row}
							onClick={() => update({ homeTab: option.value })}
						>
							<span className={styles.rowText}>{option.label}</span>
							<span className={`${styles.radio} ${on ? styles.radioOn : ""}`} />
						</button>
					);
				})}
			</SettingsSection>
			<p className={styles.soon}>
				Shown when you open the app, and again when you come back to it. Saved in this browser.
			</p>
		</SettingsPage>
	);
}
