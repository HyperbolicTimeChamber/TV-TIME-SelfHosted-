import type { ReactNode } from "react";
import Icon from "./Icon";
import { IconName } from "@app/enums";
import styles from "./styles/SearchSheet.module.scss";

/** A sheet's header with a search field (Cast, Other Countries). App: modals/SearchSheet */
export function SheetSearchHeader({
	title,
	subtitle,
	value,
	onChange,
	placeholder,
	maxLength,
	label,
}: {
	title: string;
	subtitle?: string;
	value: string;
	onChange: (text: string) => void;
	placeholder: string;
	maxLength: number;
	/** What the field searches, for a screen reader */
	label: string;
}) {
	return (
		<header className={styles.header}>
			<h2 className={styles.title}>{title}</h2>
			{subtitle && <p className={styles.subtitle}>{subtitle}</p>}
			<label className={styles.search}>
				<Icon name={IconName.SEARCH} size={16} />
				<input
					type="search"
					value={value}
					onChange={(e) => onChange(e.target.value)}
					placeholder={placeholder}
					maxLength={maxLength}
					aria-label={label}
					autoComplete="off"
				/>
				{value && (
					<button type="button" onClick={() => onChange("")} aria-label="Clear search">
						<Icon name={IconName.CLOSE_CIRCLE} size={18} />
					</button>
				)}
			</label>
		</header>
	);
}

/** Search's Nothing Found: Zoro climbing out of the sheet's bottom edge */
export function NothingFound({ children }: { children: ReactNode }) {
	return (
		<div className={styles.empty}>
			<p className={styles.emptyTitle}>NOTHING FOUND</p>
			<p className={styles.emptyHint}>{children}</p>
			<img className={styles.emptyArt} src="/no-results.webp" alt="" aria-hidden />
		</div>
	);
}
