import Icon from "../../components/Icon";
import { PROFILE_LIST_COUNT_MAX, PROFILE_LIST_COUNT_MIN, IconName } from "@app/enums";
import { requireOnline } from "@app/utils/requireOnline";
import type { ProfilePrefs } from "@app/utils/profilePrefs";
import { useAppDispatch, useAppSelector } from "../../store";
import { saveProfilePrefs } from "../../store/authSlice";
import NameSection from "./NameSection";
import { SettingsSection, SettingsSwitch } from "./SettingsParts";
import SettingsPage from "./SettingsPage";
import styles from "./styles/SettingsPlaceholder.module.scss";

/** Settings -> Profile (app ProfilePrefsScreen): the name, lists on the profile and the completed rows */
export default function ProfilePrefsScreen() {
	const dispatch = useAppDispatch();
	const user = useAppSelector((s) => s.auth.user);
	const prefs = useAppSelector((s) => s.auth.profilePrefs);
	const atMin = prefs.listCount <= PROFILE_LIST_COUNT_MIN;
	const atMax = prefs.listCount >= PROFILE_LIST_COUNT_MAX;

	// Offline: the popup from requireOnline, nothing changes
	const change = (patch: Partial<ProfilePrefs>) => {
		if (!user || !requireOnline()) return;
		void dispatch(saveProfilePrefs({ uid: user.uid, patch }));
	};

	return (
		<SettingsPage title="Profile">
			<NameSection />

			<SettingsSection title="On your profile">
				<div className={styles.row}>
					<span className={styles.rowText}>
						Lists on Profile
						<span className={styles.rowHint}>
							The first lists in your Lists page order. Empty lists are never shown.
						</span>
					</span>
					<div className={styles.stepper}>
						<button
							className={styles.stepButton}
							disabled={atMin}
							onClick={() => change({ listCount: prefs.listCount - 1 })}
							aria-label="Show one fewer list"
						>
							<Icon name={IconName.REMOVE} size={20} />
						</button>
						<span className={styles.stepValue} aria-label={`${prefs.listCount} lists on profile`}>
							{prefs.listCount}
						</span>
						<button
							className={styles.stepButton}
							disabled={atMax}
							onClick={() => change({ listCount: prefs.listCount + 1 })}
							aria-label="Show one more list"
						>
							<Icon name={IconName.ADD} size={20} />
						</button>
					</div>
				</div>
				<SettingsSwitch
					label="Show Completed Rows"
					hint="Movies Watched and TV Shows Completed."
					checked={prefs.showCompleted}
					onChange={(showCompleted) => change({ showCompleted })}
				/>
			</SettingsSection>
		</SettingsPage>
	);
}
