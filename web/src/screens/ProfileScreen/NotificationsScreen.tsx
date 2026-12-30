import { WEB_NOTIFICATIONS_NOTICE } from "@app/utils/settingsOptions";
import SettingsPage from "./SettingsPage";
import styles from "./styles/SettingsPlaceholder.module.scss";

/** Notifications: alerts are scheduled on the Android device, so the web only says so */
export default function NotificationsScreen() {
	return (
		<SettingsPage title="Notifications">
			<p className={styles.soon}>{WEB_NOTIFICATIONS_NOTICE}</p>
		</SettingsPage>
	);
}
