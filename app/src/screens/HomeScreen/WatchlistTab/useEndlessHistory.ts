import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { runOnJS, useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { historyStep, nearOldest } from "../../../utils/historyScroll";

/** After the finger lifts, wait this long for a fling to start before the list counts as still */
const MOMENTUM_WAIT_MS = 60;
/** Rows just added (or a jump under way): the list has its new place by now */
const SETTLE_MS = 450;

/** Loads and adds older Previously Watched rows while the user scrolls up through them (utils/historyScroll) */
export function useEndlessHistory({
	scroll,
	upNextY,
	listH,
	hidden,
	loaded,
	hasMore,
	loading,
	load,
	reveal,
	moving,
	onUserScroll,
	resetKey,
}: {
	/** The list's scroll offset and where "What's Up Next" sits in it, on the UI thread */
	scroll: SharedValue<number>;
	upNextY: SharedValue<number>;
	listH: number;
	/** Loaded rows not in the list yet, and all that are loaded */
	hidden: number;
	loaded: number;
	hasMore: boolean;
	loading: boolean;
	load: () => void;
	reveal: () => void;
	/** Set while the list is dragged or flung */
	moving: RefObject<boolean>;
	/** The user takes the list over: scrolls from code end */
	onUserScroll: () => void;
	/** Another set of history (the filter): what was asked for before doesn't count */
	resetKey?: string;
}) {
	/** The user has scrolled: until then the offset may still be the list's unset 0 (its opening scroll sends no
	 *  event), which reads as the very top */
	const [touched, setTouched] = useState(false);
	const [near, setNear] = useState(false);
	useAnimatedReaction(
		() => nearOldest(scroll.value, listH, upNextY.value),
		(now, before) => {
			if (now !== before) runOnJS(setNear)(now);
		},
		[listH],
	);

	const busyUntil = useRef(0);
	/** How much was loaded when the last load began; null = none since the user last scrolled */
	const askedAt = useRef<number | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const step = useRef(() => {});
	const stepIn = useCallback((ms: number) => {
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => step.current(), ms);
	}, []);
	const settle = useCallback(() => {
		busyUntil.current = Date.now() + SETTLE_MS;
		stepIn(SETTLE_MS);
	}, [stepIn]);
	useEffect(() => {
		askedAt.current = null;
	}, [resetKey]);
	useEffect(() => {
		step.current = () => {
			const settling = Date.now() < busyUntil.current;
			const next = historyStep({
				// Where the list is isn't known again until it has settled
				near: touched && near && !settling,
				still: !moving.current,
				hidden,
				hasMore,
				loading,
				gaveUp: askedAt.current === loaded,
			});
			if (next.load) {
				askedAt.current = loaded;
				load();
			}
			if (next.reveal) {
				settle();
				reveal();
			}
		};
		step.current();
	}, [moving, touched, near, hidden, loaded, hasMore, loading, load, reveal, settle]);
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
			if (restTimer.current) clearTimeout(restTimer.current);
		},
		[],
	);

	const onScrollBeginDrag = useCallback(() => {
		if (restTimer.current) clearTimeout(restTimer.current);
		moving.current = true;
		askedAt.current = null;
		setTouched(true);
		onUserScroll();
		step.current();
	}, [moving, onUserScroll]);
	const rest = useCallback(() => {
		moving.current = false;
		stepIn(Math.max(0, busyUntil.current - Date.now()));
	}, [moving, stepIn]);
	const onScrollEndDrag = useCallback(() => {
		if (restTimer.current) clearTimeout(restTimer.current);
		restTimer.current = setTimeout(rest, MOMENTUM_WAIT_MS);
	}, [rest]);
	const onMomentumScrollBegin = useCallback(() => {
		if (restTimer.current) clearTimeout(restTimer.current);
		moving.current = true;
	}, [moving]);
	const onMomentumScrollEnd = rest;

	return {
		near,
		touched,
		/** The list is about to be scrolled from code: nothing joins meanwhile */
		pause: settle,
		handlers: { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd },
	};
}
