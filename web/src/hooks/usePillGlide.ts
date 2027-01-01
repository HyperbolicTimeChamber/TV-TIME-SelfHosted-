import { useLayoutEffect, useRef, type RefObject } from "react";
import { animate, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { FOLLOW_SPRING, LEAD_SPRING } from "@app/utils/pillGlide";

const ACTIVE_TAB = "[aria-selected=true], [aria-current=page]";

/**
 * Style for a tab indicator that glides to the next tab, front edge first (app usePillGlide). `track` holds the
 * tabs. Runs along them: across a row, or down a column (the desktop side rail). The track sets --indicator-top
 * and --indicator-size: the indicator's place and size the other way
 */
export function usePillGlide(
	track: RefObject<HTMLElement | null>,
	activeKey: string | undefined,
	/** Kept clear at both ends of the tab in a column */
	columnInset = 0,
) {
	const still = useReducedMotion();
	const start = useMotionValue(0);
	const end = useMotionValue(0);
	const column = useMotionValue(0);
	const length = useTransform(() => Math.max(0, end.get() - start.get()));
	const left = useTransform(() => (column.get() ? 0 : start.get()));
	const top = useTransform(() => (column.get() ? start.get() : "var(--indicator-top)"));
	const width = useTransform(() => (column.get() ? "var(--indicator-size)" : length.get()));
	const height = useTransform(() => (column.get() ? length.get() : "var(--indicator-size)"));

	// After the transforms above: placed before they listen, the first place was never drawn
	const placed = useRef<{ key: string; column: boolean; length: number } | null>(null);
	useLayoutEffect(() => {
		const el = track.current;
		if (!el || activeKey === undefined) return;
		const measure = () => {
			const tab = el.querySelector<HTMLElement>(ACTIVE_TAB);
			if (!tab) return null;
			return getComputedStyle(el).flexDirection === "column"
				? {
						column: true,
						from: tab.offsetTop + columnInset,
						length: tab.offsetHeight - 2 * columnInset,
					}
				: { column: false, from: tab.offsetLeft, length: tab.offsetWidth };
		};
		const place = () => {
			const at = measure();
			if (!at) return;
			const before = placed.current;
			placed.current = { key: activeKey, column: at.column, length: at.length };
			column.set(at.column ? 1 : 0);
			// First measure, or the tabs changed size: there at once
			if (!before || before.key === activeKey || before.column !== at.column || still) {
				// Off by one first, so the same place again still counts as a change: when the effects run
				// twice (StrictMode, a Suspense hide) the first change is dropped undrawn, leaving width 0
				start.jump(at.from - 1);
				start.jump(at.from);
				end.jump(at.from + at.length - 1);
				end.jump(at.from + at.length);
				return;
			}
			const forward = at.from > start.get();
			animate(start, at.from, { type: "spring", ...(forward ? FOLLOW_SPRING : LEAD_SPRING) });
			animate(end, at.from + at.length, {
				type: "spring",
				...(forward ? LEAD_SPRING : FOLLOW_SPRING),
			});
		};
		place();
		if (typeof ResizeObserver === "undefined") return;
		// It also calls once right after observing: nothing changed size then
		const resized = new ResizeObserver(() => {
			const at = measure();
			if (at && (at.length !== placed.current?.length || at.column !== placed.current.column))
				place();
		});
		resized.observe(el);
		return () => resized.disconnect();
	}, [track, activeKey, columnInset, still, start, end, column]);

	return { left, top, width, height };
}
