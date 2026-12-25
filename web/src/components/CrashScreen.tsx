import type { CrashCopy } from "@app/utils/crashCopy";
import styles from "./styles/CrashScreen.module.scss";

interface Props {
	copy: CrashCopy;
	onRetry: () => void;
	/** Omit where the tab bar is the way out */
	secondary?: { label: string; onPress: () => void };
	reported: boolean;
	/** Inside a tab: a smaller picture */
	compact?: boolean;
}

/** What shows in place of a page that crashed (app CrashScreen) */
export default function CrashScreen({ copy, onRetry, secondary, reported, compact }: Props) {
	return (
		<div className={styles.container} role="alert">
			<img
				className={`${styles.art} ${compact ? styles.artCompact : ""}`}
				src="/crashed.webp"
				width={1100}
				height={723}
				alt=""
			/>
			<h1 className={styles.title}>{copy.title}</h1>
			<p className={styles.message}>{copy.message}</p>
			<div className={styles.actions}>
				<button type="button" className={styles.primary} onClick={onRetry}>
					Try Again
				</button>
				{secondary && (
					<button type="button" className={styles.secondary} onClick={secondary.onPress}>
						{secondary.label}
					</button>
				)}
			</div>
			{reported && <span className={styles.reported}>Error report sent</span>}
		</div>
	);
}
