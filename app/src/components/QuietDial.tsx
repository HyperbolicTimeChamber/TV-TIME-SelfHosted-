import { useEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Icon from "./Icon";
import { IconName } from "../enums";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
	runOnJS,
	useAnimatedProps,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { colors, spacing, themedStyles } from "../theme";
import { hourNumber } from "../utils/hourWheel";
import {
	DAY_HOURS,
	DialGrab,
	arcPath,
	dragDial,
	grabAt,
	hourPoint,
	hoursBetween,
	pointHour,
	shortWay,
	wrapHour,
} from "../utils/quietDial";
import { SLIDER_KNOB_GROW } from "../utils/sliderMath";
import { tickHaptic } from "../utils/tickHaptic";

const AnimatedPath = Reanimated.createAnimatedComponent(Path);

const MAX_SIZE = 300;
const RING_W = 30;
/** A finger this far from the ring's middle still holds it */
const REACH = 28;
const CLAIM_PX = 2;
/** The disc an end is held by, inside the ring; it grows under a finger as the sliders' knob does */
const HANDLE = 24;
const DISC = "#FFFFFF";
const DISC_ICON = "#000000";
const GROW_SPRING = { mass: 1, stiffness: 500, damping: 28 } as const;
const TICKS_PER_HOUR = 5;
const NUMBERS = [0, 6, 12, 18];
const SETTLE = { mass: 1, stiffness: 400, damping: 32 } as const;

/** The face inside the ring: a mark every 12 minutes, the hours brighter, none under the numbers */
function facePaths(centre: number, radius: number) {
	const paths = { hours: "", minutes: "" };
	for (let i = 0; i < DAY_HOURS * TICKS_PER_HOUR; i++) {
		const hour = i / TICKS_PER_HOUR;
		if (NUMBERS.some((number) => Math.abs(shortWay(number, hour)) < 0.55)) continue;
		const from = hourPoint(hour, radius - 5, centre);
		const to = hourPoint(hour, radius, centre);
		paths[Number.isInteger(hour) ? "hours" : "minutes"] += `M${from.x} ${from.y}L${to.x} ${to.y}`;
	}
	return paths;
}

/** An end of the quiet time: a white disc on the ring */
function Handle({
	from,
	span,
	grab,
	end,
	icon,
	radius,
	centre,
}: {
	grab: SharedValue<DialGrab>;
	end: DialGrab;
	from: SharedValue<number>;
	/** The far end: this many hours on */
	span?: SharedValue<number>;
	icon: IconName.MOON | IconName.NOTIFICATIONS;
	radius: number;
	centre: number;
}) {
	const place = useAnimatedStyle(() => {
		const at = hourPoint(from.value + (span ? span.value : 0), radius, centre);
		return {
			transform: [
				{ translateX: at.x - HANDLE / 2 },
				{ translateY: at.y - HANDLE / 2 },
				{ scale: withSpring(grab.value === end ? SLIDER_KNOB_GROW : 1, GROW_SPRING) },
			],
		};
	});
	return (
		<Reanimated.View style={[styles.handle, place]}>
			<Icon name={icon} size={15} color={DISC_ICON} filled />
		</Reanimated.View>
	);
}

/** One of the two times in the middle; a screen reader sets it here */
function Time({
	icon,
	label,
	hour,
	onStep,
}: {
	icon: IconName.MOON | IconName.NOTIFICATIONS;
	label: string;
	hour: number;
	onStep: (by: number) => void;
}) {
	const half = hour < DAY_HOURS / 2 ? "am" : "pm";
	return (
		<View
			style={styles.time}
			accessible
			accessibilityRole="adjustable"
			accessibilityLabel={label}
			accessibilityValue={{ text: `${hourNumber(hour)} ${half}` }}
			accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
			onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === "increment" ? 1 : -1)}
		>
			<Icon name={icon} size={18} color={colors.textSecondary} filled />
			<Text style={styles.timeText} maxFontSizeMultiplier={1}>
				{hourNumber(hour)}:00
				<Text style={styles.half}> {half}</Text>
			</Text>
		</View>
	);
}

/**
 * The quiet hours on a 24-hour ring, as Samsung's bedtime: drag either end, or the band to move both. It follows the
 * finger and settles on the hour
 */
export default function QuietDial({
	start,
	end,
	onChange,
}: {
	start: number;
	end: number;
	onChange: (start: number, end: number) => void;
}) {
	const { width } = useWindowDimensions();
	const size = Math.min(MAX_SIZE, width - spacing.lg * 4);
	const centre = size / 2;
	const radius = centre - RING_W / 2;
	const length = hoursBetween(start, end);

	const from = useSharedValue(start);
	const span = useSharedValue(length);
	const grab = useSharedValue<DialGrab>(DialGrab.NONE);
	const base = useSharedValue({ start, length });
	const moved = useSharedValue(0);
	const finger = useSharedValue(0);
	const mark = useSharedValue(0);
	const down = useSharedValue({ x: 0, y: 0 });
	const drawn = useRef({ start, length });

	// Changed from outside (a reset, a screen reader)
	useEffect(() => {
		if (drawn.current.start === start && drawn.current.length === length) return;
		drawn.current = { start, length };
		from.value = withSpring(from.value + shortWay(from.value, start), SETTLE);
		span.value = withSpring(length, SETTLE);
	}, [start, length, from, span]);

	const report = useRef((_start: number, _length: number) => {});
	report.current = (nextStart, nextLength) => {
		if (drawn.current.start === nextStart && drawn.current.length === nextLength) return;
		drawn.current = { start: nextStart, length: nextLength };
		onChange(nextStart, wrapHour(nextStart + nextLength));
	};
	const gesture = useMemo(() => {
		const send = (nextStart: number, nextLength: number) => report.current(nextStart, nextLength);
		/** The whole hours nearest to what is drawn; the end that isn't held stays put */
		const whole = () => {
			"worklet";
			const hours = Math.round(span.value);
			const first =
				grab.value === DialGrab.START
					? Math.round(base.value.start + base.value.length) - hours
					: Math.round(from.value);
			return { first, hours };
		};
		return (
			Gesture.Pan()
				// Only a touch on the ring is the dial's; anywhere else scrolls the page
				.manualActivation(true)
				.onTouchesDown((e, state) => {
					const touch = e.allTouches[0];
					if (grab.value !== DialGrab.NONE || !touch) return;
					grab.value = grabAt(touch, from.value, span.value, { radius, centre, reach: REACH });
					if (grab.value === DialGrab.NONE) {
						state.fail();
						return;
					}
					base.value = { start: from.value, length: span.value };
					moved.value = 0;
					const held = grab.value === DialGrab.END ? from.value + span.value : from.value;
					mark.value = Math.round(held * TICKS_PER_HOUR);
					finger.value = pointHour(touch.x, touch.y, centre);
					down.value = { x: touch.x, y: touch.y };
				})
				// From the first px, ahead of the page's scroll and swipe back. Not as the finger lands: the swipe back
				// hasn't heard of the touch by then, and would still take it over later
				.onTouchesMove((e, state) => {
					const touch = e.allTouches[0];
					if (grab.value === DialGrab.NONE || !touch) return;
					if (Math.hypot(touch.x - down.value.x, touch.y - down.value.y) > CLAIM_PX) state.activate();
				})
				.onUpdate((e) => {
					if (grab.value === DialGrab.NONE) return;
					const at = pointHour(e.x, e.y, centre);
					moved.value += shortWay(finger.value, at);
					finger.value = at;
					const next = dragDial(grab.value, base.value.start, base.value.length, moved.value);
					from.value = next.start;
					span.value = next.length;
					// A tick for each mark of the face that goes by
					const held = grab.value === DialGrab.END ? next.start + next.length : next.start;
					const passed = Math.round(held * TICKS_PER_HOUR);
					if (passed !== mark.value) {
						mark.value = passed;
						runOnJS(tickHaptic)();
					}
					const { first, hours } = whole();
					runOnJS(send)(wrapHour(first), hours);
				})
				.onFinalize(() => {
					if (grab.value === DialGrab.NONE) return;
					const { first, hours } = whole();
					from.value = withSpring(first, SETTLE);
					span.value = withSpring(hours, SETTLE);
					grab.value = DialGrab.NONE;
				})
		);
	}, [radius, centre, from, span, grab, base, moved, finger, mark, down]);

	const band = useAnimatedProps(() => ({ d: arcPath(from.value, span.value, radius, centre) }));
	const dots = useAnimatedProps(() => ({
		// Runs in under the discs, so the dots meet them at any size
		d: arcPath(from.value, span.value, radius, centre),
	}));
	const inner = centre - RING_W;
	const face = useMemo(() => facePaths(centre, inner - 8), [centre, inner]);
	const step = (nextStart: number, nextEnd: number) => {
		if (nextStart !== nextEnd) onChange(nextStart, nextEnd);
	};

	return (
		<View style={styles.wrap}>
			<GestureDetector gesture={gesture}>
				<View collapsable={false} style={{ width: size, height: size }}>
					<Svg width={size} height={size}>
						<Circle
							cx={centre}
							cy={centre}
							r={radius}
							stroke={colors.surfaceLight}
							strokeWidth={RING_W}
							fill="none"
						/>
						<Path d={face.minutes} stroke={colors.border} strokeWidth={1.2} />
						<Path d={face.hours} stroke={colors.textMuted} strokeWidth={1.2} />
						<AnimatedPath
							animatedProps={band}
							stroke={colors.primary}
							strokeWidth={RING_W}
							strokeLinecap="round"
							fill="none"
						/>
						<AnimatedPath
							animatedProps={dots}
							stroke={colors.onPrimary}
							strokeOpacity={0.7}
							strokeWidth={3}
							strokeDasharray="0.1 5"
							strokeLinecap="round"
							fill="none"
						/>
					</Svg>
					<View style={StyleSheet.absoluteFill} pointerEvents="none">
						{NUMBERS.map((number) => {
							const at = hourPoint(number, inner - 12, centre);
							return (
								<Text
									key={number}
									style={[styles.number, { left: at.x - NUMBER_BOX / 2, top: at.y - NUMBER_BOX / 2 }]}
									maxFontSizeMultiplier={1}
								>
									{number}
								</Text>
							);
						})}
						<Handle icon={IconName.MOON} grab={grab} end={DialGrab.START} from={from} radius={radius} centre={centre} />
						<Handle
							icon={IconName.NOTIFICATIONS}
							grab={grab}
							end={DialGrab.END}
							from={from}
							span={span}
							radius={radius}
							centre={centre}
						/>
					</View>
					<View style={styles.times} pointerEvents="none">
						<Time
							icon={IconName.MOON}
							label="Quiet from"
							hour={start}
							onStep={(by) => step(wrapHour(start + by), end)}
						/>
						<Time
							icon={IconName.NOTIFICATIONS}
							label="Quiet until"
							hour={end}
							onStep={(by) => step(start, wrapHour(end + by))}
						/>
					</View>
				</View>
			</GestureDetector>
			<Text style={styles.length}>
				Quiet for {length} {length === 1 ? "hour" : "hours"}
			</Text>
		</View>
	);
}

const NUMBER_BOX = 24;

const styles = themedStyles(() =>
	StyleSheet.create({
		wrap: { alignItems: "center", paddingTop: spacing.xl, gap: spacing.lg },
		handle: {
			position: "absolute",
			top: 0,
			left: 0,
			width: HANDLE,
			height: HANDLE,
			borderRadius: HANDLE / 2,
			backgroundColor: DISC,
			boxShadow: "0 1px 4px rgba(0, 0, 0, 0.35)",
			alignItems: "center",
			justifyContent: "center",
		},
		number: {
			position: "absolute",
			width: NUMBER_BOX,
			height: NUMBER_BOX,
			lineHeight: NUMBER_BOX,
			textAlign: "center",
			fontSize: 13,
			color: colors.textSecondary,
		},
		times: {
			position: "absolute",
			top: 0,
			bottom: 0,
			left: 0,
			right: 0,
			alignItems: "center", justifyContent: "center",
			gap: spacing.sm,
		},
		time: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		timeText: { fontSize: 30, color: colors.text, fontVariant: ["tabular-nums"] },
		half: { fontSize: 15, color: colors.textSecondary },
		length: { fontSize: 16, fontWeight: "500", color: colors.primary },
	}),
);
