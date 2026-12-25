import { useEffect, useRef, type RefObject } from "react";

/** Let go past this, or with a flick this fast (px/ms), and it closes (app useSwipeDownClose) */
const CLOSE_DISTANCE = 100;
const CLOSE_VELOCITY = 0.8;
const FLICK_MIN = 24;
const EXIT_MS = 220;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** A scrolled-down box under the finger scrolls back up before anything closes */
function scrolledDown(from: EventTarget | null, root: HTMLElement): boolean {
	for (let el = from as HTMLElement | null; el && el !== root; el = el.parentElement) {
		if (el.scrollTop > 0) return true;
	}
	return false;
}

/**
 * Touch: pull `ref`'s element down to close. It follows the finger; sideways drags and scrolling stay the
 * browser's. The first move decides: once the browser has started a scroll it can't be taken over
 */
export function useSwipeDownClose(
	ref: RefObject<HTMLElement | null>,
	visible: boolean,
	onClose: () => void,
) {
	const latest = useRef(onClose);
	latest.current = onClose;
	useEffect(() => {
		const el = ref.current;
		if (!visible || !el) return;
		let start: { x: number; y: number } | null = null;
		let dragging = false;
		let dy = 0;
		let speed = 0;
		let last = { y: 0, t: 0 };
		let timer: ReturnType<typeof setTimeout> | undefined;
		const place = (y: number, animated: boolean) => {
			el.style.transition = animated ? `transform ${EXIT_MS}ms ${EASE}` : "none";
			el.style.transform = y ? `translateY(${y}px)` : "";
		};
		const down = (e: TouchEvent) => {
			dragging = false;
			dy = 0;
			start =
				e.touches.length === 1 && !scrolledDown(e.target, el)
					? { x: e.touches[0].clientX, y: e.touches[0].clientY }
					: null;
		};
		const move = (e: TouchEvent) => {
			if (!start) return;
			const y = e.touches[0].clientY;
			const moved = y - start.y;
			if (!dragging) {
				if (
					moved <= 0 ||
					moved <= Math.abs(e.touches[0].clientX - start.x) ||
					e.touches.length > 1
				) {
					start = null;
					return;
				}
				dragging = true;
				last = { y, t: e.timeStamp };
				speed = 0;
			}
			if (e.cancelable) e.preventDefault();
			if (e.timeStamp > last.t) speed = (y - last.y) / (e.timeStamp - last.t);
			last = { y, t: e.timeStamp };
			dy = Math.max(0, moved);
			place(dy, false);
		};
		const up = (e: TouchEvent) => {
			if (!dragging) return;
			dragging = false;
			start = null;
			const closes =
				e.type !== "touchcancel" &&
				(dy > CLOSE_DISTANCE || (speed > CLOSE_VELOCITY && dy > FLICK_MIN));
			place(closes ? window.innerHeight : 0, true);
			if (closes) timer = setTimeout(() => latest.current(), EXIT_MS);
		};
		el.addEventListener("touchstart", down, { passive: true });
		el.addEventListener("touchmove", move, { passive: false });
		el.addEventListener("touchend", up);
		el.addEventListener("touchcancel", up);
		return () => {
			clearTimeout(timer);
			el.removeEventListener("touchstart", down);
			el.removeEventListener("touchmove", move);
			el.removeEventListener("touchend", up);
			el.removeEventListener("touchcancel", up);
		};
	}, [ref, visible]);
}
