import { useRef } from "react";
import { motion } from "motion/react";
import { SearchTab } from "@app/enums";
import { usePillGlide } from "../../hooks/usePillGlide";
import styles from "./styles/SearchScreen.module.scss";

const TABS = [
	{ key: SearchTab.TRENDING, label: "Trending" },
	{ key: SearchTab.UPCOMING, label: "Upcoming" },
];

/** Trending | Upcoming over the start page's cards; the underline glides like the tab pills (app DiscoverSwitch) */
export default function DiscoverSwitch({
	active,
	onChange,
}: Readonly<{ active: SearchTab; onChange: (tab: SearchTab) => void }>) {
	const track = useRef<HTMLDivElement>(null);
	const line = usePillGlide(track, active);
	return (
		<div className={styles.switch} role="tablist" ref={track}>
			<motion.span className={styles.switchLine} style={line} />
			{TABS.map((tab) => (
				<button
					key={tab.key}
					type="button"
					role="tab"
					aria-selected={tab.key === active}
					className={styles.switchWord}
					onClick={() => onChange(tab.key)}
				>
					{tab.label}
				</button>
			))}
		</div>
	);
}
