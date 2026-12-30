import Icon from "../../components/Icon";
import { IconName } from "@app/enums";
import styles from "./styles/ThemePreview.module.scss";

/** Settings -> Appearance (app ThemePreview): a small watch list drawn with the theme and accent in use */
export default function ThemePreview() {
	return (
		<div className={styles.page} role="img" aria-label="Preview of the theme">
			<div className={styles.tabs}>
				<span className={styles.on}>All</span>
				<span>TV Shows</span>
				<span>Movies</span>
			</div>
			<div className={styles.card}>
				<span className={styles.poster}>
					<Icon name={IconName.FILM} filled size={22} />
				</span>
				<span className={styles.info}>
					<b>Your next show</b>
					<span>S01 | E04</span>
					<span className={styles.link}>See all episodes</span>
				</span>
				<span className={styles.check}>
					<Icon name={IconName.CHECKMARK} size={18} />
				</span>
			</div>
		</div>
	);
}
