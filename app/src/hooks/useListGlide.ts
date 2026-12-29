import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { ScrollView } from "react-native";
import type { LegendListRef } from "@legendapp/list/react-native";

const GLIDE_MS = 240;
/** A jump starts this close to its target, then glides the rest */
const JUMP_FROM_PX = 260;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * Short scrolls stepped from JS. Not the native animated scroll: on Android one cut short (a tab swipe) can leave
 * the ScrollView thinking it still scrolls, and it then swallows every tap on the list
 */
export function useListGlide(listRef: RefObject<LegendListRef | null>) {
	const frame = useRef<number | null>(null);
	const cancel = useCallback(() => {
		if (frame.current !== null) cancelAnimationFrame(frame.current);
		frame.current = null;
	}, []);
	useEffect(() => cancel, [cancel]);

	const scrollTo = useCallback(
		(y: number) =>
			(listRef.current?.getNativeScrollRef() as ScrollView | undefined)?.scrollTo({
				y,
				animated: false,
			}),
		[listRef],
	);
	const run = useCallback(
		(from: number, to: number, onDone?: () => void) => {
			cancel();
			const start = Date.now();
			const step = () => {
				const t = Math.min(1, (Date.now() - start) / GLIDE_MS);
				scrollTo(from + (to - from) * easeOut(t));
				if (t < 1) {
					frame.current = requestAnimationFrame(step);
					return;
				}
				frame.current = null;
				onDone?.();
			};
			step();
		},
		[cancel, scrollTo],
	);
	const glideTo = useCallback(
		(to: number, onDone?: () => void) => {
			const from = listRef.current?.getState().scroll;
			if (from !== undefined) run(from, to, onDone);
		},
		[listRef, run],
	);
	/** Far away: straight to just above `to`, then a glide */
	const jumpTo = useCallback(
		(to: number, onDone?: () => void) => {
			const from = listRef.current?.getState().scroll;
			if (from === undefined) return;
			run(
				from < to ? Math.max(from, to - JUMP_FROM_PX) : Math.min(from, to + JUMP_FROM_PX),
				to,
				onDone,
			);
		},
		[listRef, run],
	);
	return { glideTo, jumpTo, cancel };
}
