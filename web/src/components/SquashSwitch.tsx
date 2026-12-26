import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { SWITCH_LEAD, SWITCH_TRAIL, thumbEdges, thumbHeight } from "@app/utils/squashSwitch";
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
		animate(left, to.left, { type: "spring", ...(checked ? SWITCH_TRAIL : SWITCH_LEAD) });
		animate(right, to.right, { type: "spring", ...(checked ? SWITCH_LEAD : SWITCH_TRAIL) });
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
