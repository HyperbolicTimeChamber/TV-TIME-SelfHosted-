import { useRef } from "react";
import { motion } from "motion/react";
import { usePillGlide } from "../hooks/usePillGlide";
import styles from "./styles/SlidingTabs.module.scss";

interface Props<K extends string> {
	tabs: Array<{ key: K; label: string }>;
	activeKey: K;
	onTabPress: (key: K) => void;
	/** Container overrides (e.g. transparent background on a black top bar) */
	className?: string;
}

/** Segmented pill tabs; the highlight glides between them, front edge first (app SlidingTabs) */
export default function SlidingTabs<K extends string>({
	tabs,
	activeKey,
	onTabPress,
	className = "",
}: Props<K>) {
	const track = useRef<HTMLDivElement>(null);
	const pill = usePillGlide(track, activeKey);
	return (
		<div className={`${styles.container} ${className}`} role="tablist">
			<div className={styles.track} ref={track}>
				<motion.span className={styles.pill} style={pill} />
			{tabs.map((tab) => {
				const active = tab.key === activeKey;
				return (
					<button
						key={tab.key}
						role="tab"
						aria-selected={active}
						className={styles.tab}
						onClick={() => onTabPress(tab.key)}
					>
						<span className={active ? styles.labelActive : styles.label}>{tab.label}</span>
					</button>
				);
			})}
			</div>
		</div>
	);
}
