import type { ComponentPropsWithoutRef, ReactNode } from "react";
import type { IconType } from "react-icons";
import { IoChevronForward } from "react-icons/io5";
import SquashSwitch from "../../components/SquashSwitch";
import styles from "./styles/SettingsParts.module.scss";

/** A group of settings: its title above, its rows in one card (app NotificationControls Section) */
export function SettingsSection({
	title,
	children,
	...card
}: { title?: string; children: ReactNode } & Omit<ComponentPropsWithoutRef<"div">, "className" | "title">) {
	return (
		<section className={styles.group}>
			{title && <h2 className={styles.title}>{title}</h2>}
			<div className={styles.card} {...card}>
				{children}
			</div>
		</section>
	);
}

/** A row that does something: icon, name, a line on what it is, its current value. The chevron means it opens a page
 *  (app LinkRow) */
export function SettingsLink({
	icon: Icon,
	label,
	hint,
	value,
	opens = false,
	disabled,
	onClick,
}: {
	icon: IconType;
	label: string;
	hint?: string;
	value?: string;
	opens?: boolean;
	disabled?: boolean;
	onClick: () => void;
}) {
	return (
		<button type="button" className={styles.link} disabled={disabled} onClick={onClick}>
			<Icon size={20} className={styles.icon} aria-hidden />
			<span className={styles.text}>
				{label}
				{hint && <span className={styles.hint}>{hint}</span>}
			</span>
			{value && <span className={styles.value}>{value}</span>}
			{opens && <IoChevronForward size={18} className={styles.chevron} aria-hidden />}
		</button>
	);
}

/** An on / off row: a click anywhere on it switches it (app SwitchRow) */
export function SettingsSwitch({
	label,
	hint,
	checked,
	onChange,
}: {
	label: string;
	hint?: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<div className={styles.link} onClick={() => onChange(!checked)}>
			<span className={styles.text}>
				{label}
				{hint && <span className={styles.hint}>{hint}</span>}
			</span>
			{/* The switch itself answers its own click, and the keyboard */}
			<span onClick={(e) => e.stopPropagation()}>
				<SquashSwitch checked={checked} onChange={onChange} aria-label={label} />
			</span>
		</div>
	);
}
