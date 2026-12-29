import React, {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { Gesture } from "react-native-gesture-handler";
import Reanimated, {
	runOnJS,
	useAnimatedReaction,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
	type SharedValue,
} from "react-native-reanimated";
import {
	useReorderableDrag,
	useReorderableDragEnd,
	useReorderableDragStart,
} from "react-native-reorderable-list";
import { colors, tint } from "../theme";
import {
	LAG_SPRING,
	LIFT_SCALE,
	LIFT_SPRING,
	SETTLE_MS,
	distanceFromLifted,
	gripAt,
	heldTilt,
	partBy,
} from "../utils/dragTilt";

/** Press and hold this long to pick a card up */
export const HOLD_TO_DRAG_MS = 250;
/** The drag pan wakes this long after the row's long press has fired */
const PAN_WAKE_AFTER_MS = 50;
/** After the finger lets go, wait this long for the drag to report its own end */
const RELEASE_SETTLE_MS = 120;
/** The shadow starts this small under the card and grows out as it lifts */
const SHADOW_FROM = 0.92;

/** The library's own lift (a scale and a fade) is off: LiftedCard does it */
export const LIFT_CELL_ANIMATIONS = { opacity: 1, transform: [] };

interface DragLift {
	/** Where the finger came down, across the list's width */
	downX: SharedValue<number>;
	/** The drag so far, and the card's free side trailing it */
	fingerY: SharedValue<number>;
	trailY: SharedValue<number>;
	/** The lifted row's index and the place it is over (-1: none) */
	from: SharedValue<number>;
	to: SharedValue<number>;
	/** The list's drag pan is active (a finger is moving a card) */
	dragging: SharedValue<boolean>;
}

const DragLiftContext = createContext<DragLift | null>(null);
export const DragLiftProvider = DragLiftContext.Provider;

const useList = (): DragLift => {
	const list = useContext(DragLiftContext);
	if (!list) throw new Error("DragLift: no DragLiftProvider around the list");
	return list;
};

/** One reorderable list: its drag pan, and the worklets to call from its onDragStart / onIndexChange / onDragEnd */
export function useDragLiftList() {
	const downX = useSharedValue(0);
	const fingerY = useSharedValue(0);
	const trailY = useSharedValue(0);
	const from = useSharedValue(-1);
	const to = useSharedValue(-1);
	const dragging = useSharedValue(false);
	const lift = useMemo<DragLift>(
		() => ({ downX, fingerY, trailY, from, to, dragging }),
		[downX, fingerY, trailY, from, to, dragging],
	);
	// The pan wakes only after the hold that picks a row up, so a sideways swipe reaches the
	// swipe-back. It must wake a beat *after* the row's long press (the library's advice): with
	// both at the same delay it was a coin-flip which fired first, and drags mostly didn't start.
	// The library sets the pan's onBegin / onUpdate / onEnd / onFinalize: only the others are free
	const panGesture = useMemo(
		() =>
			Gesture.Pan()
				.activateAfterLongPress(HOLD_TO_DRAG_MS + PAN_WAKE_AFTER_MS)
				.onTouchesDown((e) => {
					if (e.numberOfTouches === 1) downX.value = e.allTouches[0].x;
				})
				.onStart(() => {
					dragging.value = true;
					fingerY.value = 0;
					trailY.value = 0;
				})
				.onChange((e) => {
					fingerY.value = e.translationY;
					trailY.value = withSpring(e.translationY, LAG_SPRING);
				})
				.onTouchesUp(() => {
					dragging.value = false;
				})
				.onTouchesCancelled(() => {
					dragging.value = false;
				}),
		[downX, fingerY, trailY, dragging],
	);
	const onLift = useCallback(
		(index: number) => {
			"worklet";
			from.value = index;
			to.value = index;
		},
		[from, to],
	);
	const onMove = useCallback(
		(index: number) => {
			"worklet";
			to.value = index;
		},
		[to],
	);
	const onDrop = useCallback(() => {
		"worklet";
		from.value = -1;
		to.value = -1;
	}, [from, to]);
	return { lift, panGesture, onLift, onMove, onDrop };
}

/** A row of the list: hold to pick it up. Spread `press` on its pressable; pass `motion` to its LiftedCard */
export function useLiftedRow() {
	const list = useList();
	const drag = useReorderableDrag();
	const [lifted, setLifted] = useState(false);
	/** 0 lying in the list … 1 held */
	const height = useSharedValue(0);
	const width = useSharedValue(0);
	/** The list's padding left of the card */
	const left = useSharedValue(0);
	const grip = useSharedValue(0);
	const { downX, dragging, from, to } = list;

	// The library's own start / end of this card's drag (UI thread → hop to JS). Stable callbacks:
	// the start hook re-arms its reaction whenever its callback changes, and the library keeps this
	// card as the dragged one after a hold that never moved — so any re-render (the release
	// clearing the lift, a list update) lifted the card again and left its rim on
	const pickedUp = useCallback(() => {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
		setLifted(true);
	}, []);
	const onDragStart = useCallback(() => {
		"worklet";
		grip.value = gripAt(downX.value - left.value, width.value);
		height.value = withSpring(1, LIFT_SPRING);
		runOnJS(pickedUp)();
	}, [pickedUp, grip, downX, left, width, height]);
	const onDragEnd = useCallback(() => {
		"worklet";
		height.value = withTiming(0, { duration: SETTLE_MS });
		runOnJS(setLifted)(false);
	}, [height]);
	useReorderableDragStart(onDragStart);
	useReorderableDragEnd(onDragEnd);

	const putDown = useCallback(() => {
		setLifted(false);
		height.value = withTiming(0, { duration: SETTLE_MS });
	}, [height]);
	// The drag-end hook can be missed (a hold released before the drag settles); leaving the screen
	// must never leave the card lifted with its glow
	useFocusEffect(useCallback(() => putDown, [putDown]));
	// Held, then let go without moving: the list's pan never started, so no drag-end comes — drop
	// the lift here. (Letting go of a real drag ends it through the hook above; the press also ends
	// the moment the pan takes the touch, hence the check that no drag is under way.)
	const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (releaseTimer.current) clearTimeout(releaseTimer.current);
		},
		[],
	);
	const onPressOut = () => {
		if (releaseTimer.current) clearTimeout(releaseTimer.current);
		releaseTimer.current = setTimeout(() => {
			if (dragging.value) return;
			putDown();
			from.value = -1;
			to.value = -1;
		}, RELEASE_SETTLE_MS);
	};
	return {
		lifted,
		putDown,
		press: { onLongPress: drag, onPressOut, delayLongPress: HOLD_TO_DRAG_MS },
		motion: { height, width, left, grip },
	};
}

/** The card itself: rises, its shadow growing out from under it, tilted by where it is held and how it is dragged */
export function LiftedCard({
	motion,
	inset,
	radius,
	style,
	children,
}: Readonly<{
	motion: ReturnType<typeof useLiftedRow>["motion"];
	/** The list's side padding */
	inset: number;
	radius: number;
	style?: StyleProp<ViewStyle>;
	children: React.ReactNode;
}>) {
	const { fingerY, trailY } = useList();
	const { height, width, left, grip } = motion;
	const still = useReducedMotion();
	useEffect(() => {
		left.value = inset;
	}, [inset, left]);
	const cardStyle = useAnimatedStyle(() => {
		const tilt = still ? 0 : heldTilt(grip.value, fingerY.value, fingerY.value - trailY.value);
		// Turns and grows around the finger: the held spot stays under it
		const held = (grip.value * width.value) / 2;
		return {
			transform: [
				{ translateX: held },
				{ rotateZ: `${tilt * height.value}deg` },
				{ scale: 1 + (LIFT_SCALE - 1) * height.value },
				{ translateX: -held },
			],
		};
	});
	const shadowStyle = useAnimatedStyle(() => ({
		opacity: Math.min(1, height.value),
		transform: [{ scale: SHADOW_FROM + (1 - SHADOW_FROM) * height.value }],
	}));
	// Dark on the cards below, and a light halo (a dark shadow alone vanishes on the black page). Not
	// `elevation`: Android paints that under the card's own body, a black rectangle in the middle
	const boxShadow = `0 16px 28px rgba(0, 0, 0, 0.7), 0 0 26px ${tint(colors.text, 0.3)}`;
	return (
		<Reanimated.View
			style={[style, cardStyle]}
			onLayout={(e) => {
				width.value = e.nativeEvent.layout.width;
			}}
		>
			<Reanimated.View
				pointerEvents="none"
				style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow }, shadowStyle]}
			/>
			{children}
		</Reanimated.View>
	);
}

/** Around a whole row: moves it out of the lifted card's way (on top of the slot the library frees for it) */
export function PartingRow({
	index,
	children,
}: Readonly<{ index: number; children: React.ReactNode }>) {
	const { from, to } = useList();
	const shift = useSharedValue(0);
	useAnimatedReaction(
		() => (from.value < 0 ? 0 : partBy(distanceFromLifted(index, from.value, to.value))),
		(target, before) => {
			if (target !== before) shift.value = withTiming(target, { duration: SETTLE_MS });
		},
		[index],
	);
	const style = useAnimatedStyle(() => ({ transform: [{ translateY: shift.value }] }));
	return (
		<Reanimated.View style={style}>
			<View>{children}</View>
		</Reanimated.View>
	);
}
