import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Spin } from "antd";
import { HOLD_TO_CONFIRM_MS } from "@app/enums";
import { cssVars } from "../utils/cssVars";
import styles from "./styles/HoldToConfirm.module.scss";

interface Props {
	label: string;
	onConfirm: () => void;
	/** The action is running: a spinner, no presses */
	loading?: boolean;
}

/** Hold to confirm (app HoldToConfirm): fills red while held, runs the action once full; let go early and nothing
 *  happens. Holding Enter or Space works too */
export default function HoldToConfirm({ label, onConfirm, loading = false }: Props) {
	const [holding, setHolding] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const stop = () => {
		if (timer.current) clearTimeout(timer.current);
		timer.current = null;
		setHolding(false);
	};
	const start = () => {
		if (loading || timer.current) return;
		setHolding(true);
		timer.current = setTimeout(() => {
			stop();
			navigator.vibrate?.(20);
			onConfirm();
		}, HOLD_TO_CONFIRM_MS);
	};
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);
	const isPressKey = (e: KeyboardEvent) => e.key === "Enter" || e.key === " ";
	return (
		<button
			type="button"
			className={`${styles.button} ${holding ? styles.holding : ""}`}
			style={cssVars({ "--hold": `${HOLD_TO_CONFIRM_MS}ms` })}
			disabled={loading}
			aria-label={label}
			onPointerDown={(e) => e.button === 0 && start()}
			onPointerUp={stop}
			onPointerLeave={stop}
			onPointerCancel={stop}
			onContextMenu={(e) => e.preventDefault()}
			onKeyDown={(e) => {
				if (!isPressKey(e)) return;
				e.preventDefault();
				if (!e.repeat) start();
			}}
			onKeyUp={(e) => isPressKey(e) && stop()}
			onBlur={stop}
		>
			{loading ? (
				<Spin size="small" />
			) : (
				<>
					{label}
					<span className={styles.fill} aria-hidden>
						{label}
					</span>
				</>
			)}
		</button>
	);
}
