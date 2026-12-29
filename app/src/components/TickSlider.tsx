import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
	FadeIn,
	FadeOut,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { colors, themedStyles } from "../theme";
import { tickHaptic } from "../utils/tickHaptic";
import type { NumberLimit } from "../utils/notifyConfig";
import {
	SLIDER_KNOB,
	SLIDER_KNOB_GROW,
	SLIDER_TRACK,
	fractionToValue,
	grabOffset,
	tickFractions,
	touchToFraction,
	valueToFraction,
} from "../utils/sliderMath";

/** Sideways travel before a touch drags the knob, and up / down travel that leaves it to the page's scroll */
const DRAG_PX = 4;
const SCROLL_PX = 12;
const AREA_H = 50;
const BUBBLE_H = 32;
const BUBBLE_FADE_MS = 90;
const GROW_SPRING = { mass: 1, stiffness: 500, damping: 28 } as const;
/** The bubble may stick out past the track's ends by this much */
const OVERHANG = 8;

interface Props {
	value: number;
	limit: NumberLimit;
	onChange: (value: number) => void;
	label: string;
	/** What a screen reader says for the value */
	words: string;
	/** The number in the knob (default: the value) */
	shown?: number;
	/** The bubble's text while a finger is on the slider (default: the number) */
	bubble?: string;
}

/**
 * The settings slider: full width, its value in the knob and, while a finger is on it, in a bubble above. One mark per
 * value; each value passed ticks. A press beside the knob jumps there on release, so scrolling over it changes nothing
 */
export default function TickSlider({
	value,
	limit,
	onChange,
	label,
	words,
	shown = value,
	bubble = String(shown),
}: Props) {
	const [width, setWidth] = useState(0);
	const [touched, setTouched] = useState(false);
	const fraction = valueToFraction(value, limit);
	const grow = useSharedValue(1);
	useEffect(() => {
		grow.value = withSpring(touched ? SLIDER_KNOB_GROW : 1, GROW_SPRING);
	}, [touched, grow]);
	const grown = useAnimatedStyle(() => ({ transform: [{ scale: grow.value }] }));

	const live = useRef({ limit, onChange, width, fraction });
	live.current = { limit, onChange, width, fraction };
	const last = useRef(value);
	useEffect(() => {
		last.current = value;
	}, [value]);
	const grabbed = useRef<number | null>(null);

	const gesture = useMemo(() => {
		const setFromX = (x: number) => {
			const { limit: l, onChange: change, width: w } = live.current;
			const next = fractionToValue(touchToFraction(x, w, SLIDER_KNOB), l);
			if (next === last.current) return;
			last.current = next;
			tickHaptic();
			change(next);
		};
		const drag = Gesture.Pan()
			.runOnJS(true)
			.activeOffsetX([-DRAG_PX, DRAG_PX])
			.failOffsetY([-SCROLL_PX, SCROLL_PX])
			.onBegin((e) => {
				grabbed.current = grabOffset(e.x, live.current.fraction, live.current.width);
				setTouched(true);
			})
			.onUpdate((e) => setFromX(e.x - (grabbed.current ?? 0)))
			.onFinalize(() => setTouched(false));
		const tap = Gesture.Tap()
			.runOnJS(true)
			.onEnd((e, done) => {
				if (done && grabbed.current === null) setFromX(e.x);
			});
		return Gesture.Exclusive(drag, tap);
	}, []);

	const room = Math.max(0, width - SLIDER_KNOB);
	const knobLeft = fraction * room;
	const centre = knobLeft + SLIDER_KNOB / 2;
	const bubbleW = Math.max(44, bubble.length * 9 + 22);
	const bubbleLeft = Math.max(
		-OVERHANG,
		Math.min(centre - bubbleW / 2, width - bubbleW + OVERHANG),
	);
	const step = (d: number) => onChange(Math.min(limit.max, Math.max(limit.min, value + d)));
	const marks = useMemo(
		() =>
			tickFractions(limit).map((f) => (
				<View key={f} style={[styles.mark, { left: SLIDER_KNOB / 2 + f * room - 1 }]} />
			)),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- a new limit object with the same ends draws the same marks
		[limit.min, limit.max, room],
	);
	return (
		<GestureDetector gesture={gesture}>
			<View
				collapsable={false}
				style={styles.area}
				onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
				accessible
				accessibilityRole="adjustable"
				accessibilityLabel={label}
				accessibilityValue={{
					min: limit.min,
					max: Math.max(limit.max, value),
					now: value,
					text: words,
				}}
				accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
				onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
			>
				<View style={styles.trackShadow}>
					<LinearGradient
						colors={[colors.sliderTrack, colors.sliderTrackShade]}
						style={styles.track}
					>
						{width > 0 && marks}
						<View style={[styles.fill, { width: centre - 2 }]} />
					</LinearGradient>
				</View>
				<Reanimated.View style={[styles.knob, { left: knobLeft }, grown]}>
					<LinearGradient
						colors={[colors.sliderKnob, colors.sliderKnobShade]}
						style={styles.knobFace}
					>
						<Text style={styles.knobText} maxFontSizeMultiplier={1} numberOfLines={1}>
							{shown}
						</Text>
					</LinearGradient>
				</Reanimated.View>
				{touched && (
					<Reanimated.View
						pointerEvents="none"
						entering={FadeIn.duration(BUBBLE_FADE_MS)}
						exiting={FadeOut.duration(BUBBLE_FADE_MS)}
						style={styles.bubbleLayer}
					>
						<View style={[styles.arrow, { left: centre - 6 }]} />
						<View style={[styles.bubble, { width: bubbleW, left: bubbleLeft }]}>
							<Text style={styles.bubbleText} maxFontSizeMultiplier={1} numberOfLines={1}>
								{bubble}
							</Text>
						</View>
					</Reanimated.View>
				)}
			</View>
		</GestureDetector>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		area: { height: AREA_H, justifyContent: "center" },
		trackShadow: {
			height: SLIDER_TRACK,
			borderRadius: SLIDER_TRACK / 2,
			boxShadow: "0 3px 7px rgba(0, 0, 0, 0.28)",
		},
		track: { flex: 1, borderRadius: SLIDER_TRACK / 2, overflow: "hidden" },
		mark: {
			position: "absolute",
			top: 5,
			width: 2,
			height: SLIDER_TRACK - 10,
			borderRadius: 1,
			backgroundColor: colors.sliderTick,
		},
		fill: {
			position: "absolute",
			left: 2,
			top: 2,
			bottom: 2,
			borderTopLeftRadius: SLIDER_TRACK / 2 - 2,
			borderBottomLeftRadius: SLIDER_TRACK / 2 - 2,
			backgroundColor: colors.primary,
		},
		knob: {
			position: "absolute",
			top: (AREA_H - SLIDER_KNOB) / 2,
			width: SLIDER_KNOB,
			height: SLIDER_KNOB,
			borderRadius: SLIDER_KNOB / 2,
			boxShadow: "0 3px 6px rgba(0, 0, 0, 0.4)",
		},
		knobFace: {
			flex: 1,
			borderRadius: SLIDER_KNOB / 2,
			borderWidth: 1,
			borderColor: "rgba(255, 255, 255, 0.16)",
			alignItems: "center",
			justifyContent: "center",
		},
		knobText: {
			color: colors.onImage,
			fontSize: 13,
			fontWeight: "700",
			fontVariant: ["tabular-nums"],
		},
		bubbleLayer: { position: "absolute", top: -BUBBLE_H, left: 0, right: 0, height: BUBBLE_H },
		bubble: {
			position: "absolute",
			top: 0,
			height: BUBBLE_H,
			borderRadius: 10,
			backgroundColor: colors.primary,
			alignItems: "center",
			justifyContent: "center",
			boxShadow: "0 4px 10px rgba(0, 0, 0, 0.35)",
		},
		arrow: {
			position: "absolute",
			top: BUBBLE_H - 8,
			width: 12,
			height: 12,
			borderRadius: 2,
			backgroundColor: colors.primary,
			transform: [{ rotate: "45deg" }],
		},
		bubbleText: {
			color: colors.onPrimary,
			fontSize: 16,
			fontWeight: "700",
			fontVariant: ["tabular-nums"],
		},
	}),
);
