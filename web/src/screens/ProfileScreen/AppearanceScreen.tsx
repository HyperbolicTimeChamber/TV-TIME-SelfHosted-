import { useState } from "react";
import { ACCENT_OPTIONS, THEME_OPTIONS, type ThemePrefs } from "@app/theme";
import { setThemePrefs, useThemePrefs } from "../../theme/applyTheme";
import { SettingsSection } from "./SettingsParts";
import ThemePreview from "./ThemePreview";
import SettingsPage from "./SettingsPage";
import styles from "./styles/SettingsPlaceholder.module.scss";

/** Appearance (app AppearanceScreen): theme + accent color, applied at once (CSS variables) */
export default function AppearanceScreen() {
	const prefs = useThemePrefs();
	// The option being applied (as the app): the routes remount on the change; its spinner shows the
	// tap landed and other taps wait until it has
	const [pending, setPending] = useState<string | null>(null);
	const apply = (key: string, next: ThemePrefs) => {
		if (pending) return;
		if (next.mode === prefs.mode && next.accent === prefs.accent) return;
		setPending(key);
		// Two frames: the spinner is painted before the remount starts
		requestAnimationFrame(() => requestAnimationFrame(() => setThemePrefs(next)));
	};

	return (
		<SettingsPage title="Appearance">
			<SettingsSection title="Preview">
				<ThemePreview />
			</SettingsSection>

			<SettingsSection title="Theme">
				{THEME_OPTIONS.map((option) => (
					<button
						key={option.mode}
						className={styles.row}
						disabled={!!pending}
						aria-busy={pending === option.mode}
						onClick={() => apply(option.mode, { ...prefs, mode: option.mode })}
					>
						<span className={styles.rowText}>{option.label}</span>
						{pending === option.mode ? (
							<span className={styles.spinner} aria-hidden />
						) : (
							<span
								className={`${styles.radio} ${option.mode === prefs.mode ? styles.radioOn : ""}`}
							/>
						)}
					</button>
				))}
			</SettingsSection>

			<SettingsSection title="Accent color">
				<div className={styles.swatches}>
					{ACCENT_OPTIONS.map((option) => (
						<button
							key={option.id}
							className={styles.swatchWrap}
							disabled={!!pending}
							aria-busy={pending === option.id}
							onClick={() => apply(option.id, { ...prefs, accent: option.id })}
						>
							<span
								className={`${styles.swatch} ${option.id === prefs.accent ? styles.swatchOn : ""}`}
								style={{
									background:
										option.accent === option.primary
											? option.primary
											: `linear-gradient(${option.primary} 50%, ${option.accent} 50%)`,
								}}
							>
								{pending === option.id && (
									<span className={styles.swatchBusy}>
										<span className={styles.spinner} aria-hidden />
									</span>
								)}
							</span>
							{option.label}
						</button>
					))}
				</div>
			</SettingsSection>
		</SettingsPage>
	);
}
