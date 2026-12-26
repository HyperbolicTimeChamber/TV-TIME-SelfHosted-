import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { NumberLimit } from "@app/utils/notifyConfig";
import {
	SLIDER_KNOB,
	SLIDER_KNOB_GROW,
	fractionToValue,
	grabOffset,
	tickFractions,
	touchToFraction,
	valueToFraction,
} from "@app/utils/sliderMath";
import { cssVars } from "../utils/cssVars";
import styles from "./styles/TickSlider.module.scss";

/** Sideways travel before a press drags the knob */
const DRAG_PX = 4;
const TICK_VIBRATE_MS = 5;

interface Props {
	value: number;
	limit: NumberLimit;
	onChange: (value: number) => void;
	"aria-label": string;
	/** What a screen reader says for the value */
	words: string;
	/** The number in the knob (default: the value) */
	shown?: number;
	/** The bubble's text while it's pressed (default: the number) */
	bubble?: string;
}

/** The settings slider (app TickSlider): its value in the knob, and in a bubble above while it's pressed */
export default function TickSlider({
	value,
	limit,
	onChange,
	"aria-label": label,
	words,
	shown = value,
	bubble = String(shown),
}: Props) {
	const area = useRef<HTMLDivElement>(null);
	const [pressed, setPressed] = useState(false);
	const press = useRef<{ x: number; grab: number | null; dragging: boolean } | null>(null);
	const last = useRef(value);
	useEffect(() => {
		last.current = value;
	}, [value]);
	const fraction = valueToFraction(value, limit);

	const set = (next: number) => {
		if (next === last.current) return;
		last.current = next;
		navigator.vibrate?.(TICK_VIBRATE_MS);
		onChange(next);
	};
	const setFromX = (x: number) => {
		const width = area.current?.getBoundingClientRect().width ?? 0;
		set(fractionToValue(touchToFraction(x, width, SLIDER_KNOB), limit));
	};
	const xOf = (e: { clientX: number }) => e.clientX - (area.current?.getBoundingClientRect().left ?? 0);
	const onDown = (e: globalThis.PointerEvent) => {
		// Kept from the page's swipe-back (motion's own listener on an element around this one)
		e.stopPropagation();
		if (e.button !== 0) return;
		const x = xOf(e);
		const width = area.current?.getBoundingClientRect().width ?? 0;
		press.current = { x, grab: grabOffset(x, fraction, width), dragging: false };
		area.current?.setPointerCapture?.(e.pointerId);
		setPressed(true);
	};
	// A listener of its own: React hears a press at the root, after the swipe-back already has
	const down = useRef(onDown);
	useEffect(() => {
		down.current = onDown;
	});
	useEffect(() => {
		const el = area.current;
		const listen = (e: globalThis.PointerEvent) => down.current(e);
		el?.addEventListener("pointerdown", listen);
		return () => el?.removeEventListener("pointerdown", listen);
	}, []);
	const onMove = (e: PointerEvent) => {
		const p = press.current;
		if (!p) return;
		const x = xOf(e);
		if (!p.dragging && Math.abs(x - p.x) < DRAG_PX) return;
		p.dragging = true;
		setFromX(x - (p.grab ?? 0));
	};
	const end = () => {
		press.current = null;
		setPressed(false);
	};
	const onUp = (e: PointerEvent) => {
		const p = press.current;
		if (p && !p.dragging && p.grab === null) setFromX(xOf(e));
		end();
	};
	const onKeyDown = (e: KeyboardEvent) => {
		const next = {
			ArrowRight: last.current + 1,
			ArrowUp: last.current + 1,
			ArrowLeft: last.current - 1,
			ArrowDown: last.current - 1,
			Home: limit.min,
			End: limit.max,
		}[e.key];
		if (next === undefined) return;
		e.preventDefault();
		set(Math.min(limit.max, Math.max(limit.min, next)));
	};

	return (
		<div
			ref={area}
			className={styles.area}
			style={cssVars({ "--f": fraction })}
			role="slider"
			tabIndex={0}
			aria-label={label}
			aria-valuemin={limit.min}
			aria-valuemax={limit.max}
			aria-valuenow={value}
			aria-valuetext={words}
			onPointerMove={onMove}
			onPointerUp={onUp}
			onPointerCancel={end}
			onLostPointerCapture={end}
			onKeyDown={onKeyDown}
		>
			<div className={styles.track}>
				{tickFractions(limit).map((f) => (
					<i key={f} className={styles.mark} style={cssVars({ "--at": f })} />
				))}
				<div className={styles.fill} />
			</div>
			<div className={styles.knob} style={pressed ? { transform: `scale(${SLIDER_KNOB_GROW})` } : undefined}>{shown}</div>
			{pressed && (
				<div className={styles.bubbleLayer} aria-hidden>
					<i className={styles.arrow} />
					<span className={styles.bubble} style={cssVars({ "--w": `${Math.max(44, bubble.length * 9 + 22)}px` })}>
						{bubble}
					</span>
				</div>
			)}
		</div>
	);
}
