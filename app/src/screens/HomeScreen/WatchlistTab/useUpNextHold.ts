import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import type { ScrollView } from "react-native";
import type { LegendListRef } from "@legendapp/list/react-native";
import {
	cancelAnimation,
	runOnJS,
	runOnUI,
	scrollTo,
	useAnimatedReaction,
	useAnimatedRef,
	useDerivedValue,
	useSharedValue,
	withTiming,
	type EasingFunction,
	type EasingFunctionFactory,
	type SharedValue,
} from "react-native-reanimated";
import { NO_RUN, inUpNext, pushedBy, type PushRun } from "../../../utils/upNextPush";

/** After the scroll is done: its last step is on screen */
const SETTLE_MS = 120;
/** Cut short: the rest of the way */
const RELEASE_MS = 200;

/** Keeps "What's Up Next" still while a row joins the history above it (utils/upNextPush; rows: LegendList's `rowPush`
 *  patch) */
export function useUpNextHold({
	listRef,
	scroll,
	headerKey,
	mounted,
	durationMs,
	easing,
}: {
	listRef: RefObject<LegendListRef | null>;
	/** The list's scroll offset, from its scroll events */
	scroll: SharedValue<number>;
	headerKey: string;
	/** The list is there (it comes and goes with the loading and welcome screens) */
	mounted: boolean;
	durationMs: number;
	easing: EasingFunction | EasingFunctionFactory;
}) {
	const scrollRef = useAnimatedRef<ScrollView>();
	const run = useSharedValue<PushRun>(NO_RUN);
	/** Made up for before this run */
	const settled = useSharedValue(0);
	const progress = useSharedValue(0);
	// Derived, not set from a reaction: that would reach the rows a frame after the scroll
	const pushed = useDerivedValue(() => settled.value + pushedBy(run.value, scroll.value));
	// Where the scroll should be, not the progress alone: with the phone's animations off that jumps to its end at once,
	// where the last run left it, and a second row as tall as the first made no room
	useAnimatedReaction(
		() => (run.value.by > 0 ? run.value.from + progress.value : null),
		(to, was) => {
			if (to !== null && to !== was) scrollTo(scrollRef, 0, to, false);
		},
	);

	const total = useRef(0);
	const listeners = useRef(new Set<() => void>());
	const rowPush = useMemo(
		() => ({
			subscribe: (onChange: () => void) => {
				listeners.current.add(onChange);
				return () => {
					listeners.current.delete(onChange);
				};
			},
			getTotal: () => total.current,
			carries: inUpNext,
			value: pushed,
		}),
		[pushed],
	);

	/** Where the header was, while a row may join above it; null = its moves are none of ours */
	const headerAt = useRef<number | null>(null);
	const running = useRef<PushRun | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	/** The list's own correction is off while a marked row is taken back: the scroll follows the header by hand */
	const following = useRef(false);

	/** The scroll is the user's (or the list's) again. `atOnce`: the joined row is gone, nothing is left to make up for */
	const release = useCallback((atOnce = false) => {
		if (timer.current) clearTimeout(timer.current);
		timer.current = null;
		headerAt.current = null;
		following.current = false;
		if (!running.current) return;
		running.current = null;
		const to = total.current;
		runOnUI(() => {
			"worklet";
			cancelAnimation(progress);
			const now = pushed.value;
			run.value = NO_RUN;
			settled.value = now;
			settled.value = atOnce || Math.abs(to - now) < 1 ? to : withTiming(to, { duration: RELEASE_MS });
		})();
	}, [progress, pushed, run, settled]);

	const settleIn = useCallback(
		(ms: number) => {
			if (timer.current) clearTimeout(timer.current);
			timer.current = setTimeout(() => release(), ms);
		},
		[release],
	);

	/** A row is about to join above "What's Up Next" (read from the old layout, before it's replaced) */
	const arm = useCallback(() => {
		const at = listRef.current?.getState().positionByKey(headerKey);
		if (at === undefined) return;
		headerAt.current = at;
		// A scroll under way lets go by itself (arrived)
		if (!running.current) settleIn(durationMs + SETTLE_MS);
	}, [listRef, headerKey, durationMs, settleIn]);

	/** A row above "What's Up Next" is about to go again (a mark that was refused): the scroll goes back with it */
	const follow = useCallback(() => {
		const at = listRef.current?.getState().positionByKey(headerKey);
		if (at === undefined) return;
		headerAt.current = at;
		following.current = true;
		if (!running.current) settleIn(durationMs + SETTLE_MS);
	}, [listRef, headerKey, durationMs, settleIn]);

	/** A row is joining above right now: the scroll is behind the header until it's done */
	const holding = useCallback(() => running.current !== null || headerAt.current !== null, []);

	/** The scroll made all the room it was asked for. Not a timer from its start: on a busy phone that ran out before
	 *  the scroll had begun, and the heading stayed down by the whole row */
	const arrived = useCallback(
		(by: number) => {
			if (running.current?.by === by) settleIn(SETTLE_MS);
		},
		[settleIn],
	);

	useEffect(() => {
		const list = mounted ? listRef.current : null;
		if (!list) return;
		// Bumped once the rows have their new positions, before they're drawn
		const listen = list.getState().listen as (signal: string, cb: () => void) => () => void;
		const stop = listen("lastPositionUpdate", () => {
			if (headerAt.current === null) return;
			const state = list.getState();
			const at = state.positionByKey(headerKey);
			if (at === undefined) return;
			const by = at - headerAt.current;
			headerAt.current = at;
			if (by < 0 && following.current) {
				const run0 = running.current;
				const to = (run0 ? run0.from + run0.by : state.scroll) + by;
				release(true);
				runOnUI((y: number) => {
					"worklet";
					scrollTo(scrollRef, 0, y, false);
				})(Math.max(0, to));
				return;
			}
			// Smaller again (the row measured): a run only ever grows
			if (by <= 0 && (by === 0 || !running.current || running.current.by + by <= 0)) return;
			total.current += by;
			const now = running.current ?? { from: state.scroll, by: 0 };
			const next = { from: now.from, by: now.by + by };
			const fresh = running.current === null;
			running.current = next;
			for (const changed of listeners.current) changed();
			if (timer.current) clearTimeout(timer.current);
			timer.current = null;
			// Once the rows know of it
			setTimeout(() => {
				if (running.current !== next) return;
				runOnUI((to: PushRun) => {
					"worklet";
					run.value = to;
					if (fresh) progress.value = 0;
					progress.value = withTiming(to.by, { duration: durationMs, easing }, (finished) => {
						"worklet";
						if (finished) runOnJS(arrived)(to.by);
					});
				})(next);
			}, 0);
		});
		return () => {
			stop();
			release();
		};
	}, [mounted, listRef, headerKey, durationMs, easing, arrived, release, run, progress, scrollRef]);

	return { scrollRef, rowPush, arm, follow, holding, release };
}
