import { useCallback, useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import * as Haptics from "expo-haptics";
import {
	runOnJS,
	useAnimatedReaction,
	useSharedValue,
	type SharedValue,
} from "react-native-reanimated";
import { PULL_TRIGGER, loadsOnRelease, pulledBy, restOffset } from "../../../utils/pullForOlder";

/** After a release, wait this long for a fling to start before putting the list back */
const MOMENTUM_WAIT_MS = 60;
/** A loaded page's rows are in and the scroll adjusted for them by now */
const LANDED_MS = 350;
/** A pull with nothing to wait for never holds the room open longer than this */
const HOLD_MAX_MS = 12000;

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
const tick = () => Haptics.selectionAsync().catch(() => {});

/** Pulling past the top of the Watch List for older rows (see utils/pullForOlder) */
export function usePullForOlder({
	scroll,
	getScroll,
	hasMore,
	loading,
	load,
	glideTo,
	cancelGlide,
}: {
	/** The list's scroll offset, on the UI thread */
	scroll: SharedValue<number>;
	getScroll: () => number | undefined;
	hasMore: boolean;
	loading: boolean;
	load: () => void;
	glideTo: (y: number) => void;
	cancelGlide: () => void;
}) {
	/** Let go far enough: the room stays open until the page is in */
	const [holding, setHolding] = useState(false);
	const [armed, setArmed] = useState(false);
	/** The user has scrolled: until then the offset may still be the list's unset 0 (its opening scroll sends no
	 *  event), which reads as pulled all the way open */
	const [touched, setTouched] = useState(false);
	const dragging = useRef(false);
	const flinging = useRef(false);
	const touching = useSharedValue(false);
	useAnimatedReaction(
		() => scroll.value,
		(now, before) => {
			if (before === null || now === before) return;
			const isArmed = touching.value && pulledBy(now) >= PULL_TRIGGER;
			const wasArmed = touching.value && pulledBy(before) >= PULL_TRIGGER;
			if (isArmed !== wasArmed) runOnJS(setArmed)(isArmed);
		},
	);
	useEffect(() => {
		if (armed && hasMore) tick();
	}, [armed, hasMore]);

	const waiting = holding || loading;
	const waitingRef = useRef(waiting);
	waitingRef.current = waiting;
	const settle = useCallback(() => {
		if (dragging.current || flinging.current) return;
		const y = getScroll();
		const rest = y === undefined ? null : restOffset(y, waitingRef.current);
		if (rest !== null) glideTo(rest);
	}, [getScroll, glideTo]);

	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);
	const onScrollBeginDrag = useCallback(() => {
		dragging.current = true;
		setTouched(true);
		flinging.current = false;
		touching.value = true;
		cancelGlide();
	}, [cancelGlide, touching]);
	const onScrollEndDrag = useCallback(
		(e: ScrollEvent) => {
			dragging.current = false;
			touching.value = false;
			setArmed(false);
			if (hasMore && !waitingRef.current && loadsOnRelease(e.nativeEvent.contentOffset.y)) {
				waitingRef.current = true;
				setHolding(true);
				load();
			}
			if (timer.current) clearTimeout(timer.current);
			timer.current = setTimeout(settle, MOMENTUM_WAIT_MS);
		},
		[hasMore, load, settle, touching],
	);
	const onMomentumScrollBegin = useCallback(() => {
		flinging.current = true;
	}, []);
	// A fling into the room just goes back: only a finger lifted there loads
	const onMomentumScrollEnd = useCallback(() => {
		flinging.current = false;
		settle();
	}, [settle]);

	// The page is in (or there was none to fetch): close up, unless its rows already moved the view on
	useEffect(() => {
		if (!holding) return;
		const t = setTimeout(() => setHolding(false), loading ? HOLD_MAX_MS : LANDED_MS);
		return () => clearTimeout(t);
	}, [holding, loading]);
	const wasWaiting = useRef(false);
	useEffect(() => {
		if (wasWaiting.current && !waiting) settle();
		wasWaiting.current = waiting;
	}, [waiting, settle]);

	return {
		armed,
		waiting,
		touched,
		handlers: { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd },
	};
}
