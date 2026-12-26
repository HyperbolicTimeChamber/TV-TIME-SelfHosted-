import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import {
	SWITCH_LEAD,
	SWITCH_TRAIL,
	SWITCH_TRAIL_DELAY_MS,
	thumbEdges,
	thumbHeight,
} from "@app/utils/squashSwitch";
import styles from "./styles/SquashSwitch.module.scss";

interface Props {
	checked: boolean;
	onChange: (checked: boolean) => void;
	"aria-label": string;
}

/** The app's on / off switch: its thumb squashes across (app SquashSwitch) */
export default function SquashSwitch({ checked, onChange, "aria-label": label }: Props) {
	const still = useReducedMotion();
	const edges = thumbEdges(checked);
	const left = useMotionValue(edges.left);
	const right = useMotionValue(edges.right);
	const width = useTransform(() => Math.max(0, right.get() - left.get()));
	const scaleY = useTransform(() => thumbHeight(width.get()));
	const drawn = useRef(checked);
	useEffect(() => {
		if (drawn.current === checked) return;
		drawn.current = checked;
		const to = thumbEdges(checked);
		if (still) {
			left.jump(to.left);
			right.jump(to.right);
			return;
		}
		const front = { type: "spring", ...SWITCH_LEAD } as const;
		const back = { type: "spring", ...SWITCH_TRAIL, delay: SWITCH_TRAIL_DELAY_MS / 1000 } as const;
		animate(left, to.left, checked ? back : front);
		animate(right, to.right, checked ? front : back);
	}, [checked, still, left, right]);
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			className={`${styles.track} ${checked ? styles.on : ""}`}
			onClick={() => onChange(!checked)}
		>
			<motion.span className={styles.thumb} style={{ left, width, scaleY }} />
		</button>
	);
}
