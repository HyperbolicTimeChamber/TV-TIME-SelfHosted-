import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type PointerEvent as ReactPointerEvent,
} from "react";
import { useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import {
	LAG_SPRING,
	LIFT_SCALE,
	LIFT_SPRING,
	gripAt,
	heldTilt,
} from "@app/utils/dragTilt";

/** The shadow starts this small under the card and grows out as it lifts (app SHADOW_FROM) */
const SHADOW_FROM = 0.92;

/**
 * A picked-up row (app DragLift): it rises, its shadow growing out from under it, tilted by where it is held
 * and how it is dragged. `pickUp` when the hold registers; letting go puts it down by itself
 */
export function useDragLift({
	onLift,
	onPutDown,
}: { onLift?: () => void; onPutDown?: () => void } = {}) {
	const still = useReducedMotion();
	const [lifted, setLifted] = useState(false);
	/** 0 lying in the list … 1 held */
	const target = useMotionValue(0);
	const height = useSpring(target, LIFT_SPRING);
	const grip = useMotionValue(0);
	/** The pointer (not the row's own y: that jumps back a slot each time the row changes places) */
	const fingerY = useMotionValue(0);
	const trailY = useSpring(fingerY, LAG_SPRING);

	const rotate = useTransform(() => {
		const y = fingerY.get();
		const tilt = heldTilt(grip.get(), y, y - trailY.get());
		return still ? 0 : tilt * height.get();
	});
	const scale = useTransform(() => 1 + (LIFT_SCALE - 1) * height.get());
	// Turns and grows around the pointer: the held spot stays under it
	const originX = useTransform(() => (grip.get() + 1) / 2);
	const shadowOpacity = useTransform(() => Math.max(0, Math.min(1, height.get())));
	const shadowScale = useTransform(() => SHADOW_FROM + (1 - SHADOW_FROM) * height.get());

	const callbacks = useRef({ onLift, onPutDown });
	callbacks.current = { onLift, onPutDown };
	const release = useRef<(() => void) | null>(null);
	useEffect(() => () => release.current?.(), []);

	const pickUp = useCallback(
		(e: PointerEvent | ReactPointerEvent, row: Element) => {
			release.current?.();
			const box = row.getBoundingClientRect();
			grip.set(gripAt(e.clientX - box.left, box.width));
			const { pointerId } = e;
			// Carries on from the last drag's value, so there's no jump for the spring to swing from
			const base = e.clientY - fingerY.get();
			const move = (ev: PointerEvent) => {
				if (ev.pointerId === pointerId) fingerY.set(ev.clientY - base);
			};
			const end = (ev: PointerEvent) => {
				if (ev.pointerId !== pointerId) return;
				release.current?.();
				setLifted(false);
				callbacks.current.onPutDown?.();
			};
			release.current = () => {
				release.current = null;
				target.set(0);
				window.removeEventListener("pointermove", move);
				window.removeEventListener("pointerup", end);
				window.removeEventListener("pointercancel", end);
			};
			window.addEventListener("pointermove", move);
			window.addEventListener("pointerup", end);
			window.addEventListener("pointercancel", end);
			target.set(1);
			setLifted(true);
			callbacks.current.onLift?.();
		},
		[target, grip, fingerY],
	);

	return {
		lifted,
		pickUp,
		cardStyle: { rotate, scale, originX },
		shadowStyle: { opacity: shadowOpacity, scale: shadowScale },
	};
}
