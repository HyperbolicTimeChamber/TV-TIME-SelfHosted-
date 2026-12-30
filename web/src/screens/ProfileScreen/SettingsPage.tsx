import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CircleBackButton, CircleButtonSpacer } from "../../components/CircleButton";
import SwipeBackPage from "../../components/SwipeBackPage";
import styles from "./styles/SettingsPlaceholder.module.scss";

/** Every settings page: back button, centred title, swipe right to leave (app SettingsPage) */
export default function SettingsPage({
	title,
	className,
	children,
}: {
	title: string;
	/** On top of the page's own box */
	className?: string;
	children: ReactNode;
}) {
	const navigate = useNavigate();
	const back = () => navigate(-1);
	return (
		<SwipeBackPage onBack={back} className={`${styles.container} ${className ?? ""}`}>
			<div className={styles.headerRow}>
				<CircleBackButton onClick={back} />
				<h1 className={styles.headerTitle}>{title}</h1>
				<CircleButtonSpacer />
			</div>
			{children}
		</SwipeBackPage>
	);
}
