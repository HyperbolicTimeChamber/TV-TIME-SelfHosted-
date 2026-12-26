import { useEffect, type PointerEvent } from "react";
import { HoldSource } from "@app/enums";
import { watchlistHold } from "@app/utils/listHold";

const startTouch = () => watchlistHold.start(HoldSource.TOUCH);
const endTouch = () => watchlistHold.end(HoldSource.TOUCH);

/** Handlers for the Watch List's element: its cards stay still while it's pressed, dragged or scrolled (app parity).
 *  Fingers go by touch events: a scroll cancels the pointer with the finger still down */
export function useHoldWhileTouched() {
	useEffect(() => {
		const onPointerEnd = (e: globalThis.PointerEvent) => e.pointerType !== "touch" && endTouch();
		const onTouchEnd = (e: TouchEvent) => e.touches.length === 0 && endTouch();
		const onScroll = () => watchlistHold.note();
		const quiet = { capture: true, passive: true };
		window.addEventListener("pointerup", onPointerEnd);
		window.addEventListener("pointercancel", onPointerEnd);
		window.addEventListener("touchend", onTouchEnd);
		window.addEventListener("touchcancel", onTouchEnd);
		window.addEventListener("scroll", onScroll, quiet);
		return () => {
			window.removeEventListener("pointerup", onPointerEnd);
			window.removeEventListener("pointercancel", onPointerEnd);
			window.removeEventListener("touchend", onTouchEnd);
			window.removeEventListener("touchcancel", onTouchEnd);
			window.removeEventListener("scroll", onScroll, quiet);
			endTouch();
		};
	}, []);
	return handlers;
}

const handlers = {
	onPointerDown: (e: PointerEvent) => {
		if (e.pointerType !== "touch") startTouch();
	},
	onTouchStart: startTouch,
};
