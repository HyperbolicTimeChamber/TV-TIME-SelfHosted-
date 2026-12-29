import { useCallback, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Reanimated, {
	runOnJS,
	useAnimatedRef,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useSharedValue,
	type SharedValue,
} from "react-native-reanimated";
import { colors, themedStyles } from "../theme";
import {
	HALF_DAY,
	HOURS,
	HOUR_LOOPS,
	aroundWheel,
	hourNumber,
	inHalf,
	onDrum,
	restingRow,
	rowAt,
} from "../utils/hourWheel";
import { tickHaptic } from "../utils/tickHaptic";

const ROW_H = 36;
/** The drum the labels turn on, seen from the front */
const RADIUS = 90;
const WHEEL_H = RADIUS * 2;
const COLUMN_W = 72;
const PERSPECTIVE = 700;
/** Spins on for a while, as the phone's own does */
const DECELERATION = 0.975;
const HOUR_LABELS = Array.from({ length: HOURS }, (_, hour) => String(hourNumber(hour)));
const HALF_LABELS = ["AM", "PM"];

/** One label, placed on the drum by the wheel's scroll */
function Label({
	text,
	row,
	round,
	y,
}: {
	text: string;
	row: number;
	/** Length of one turn, 0 for a wheel with two ends */
	round: number;
	y: SharedValue<number>;
}) {
	const place = useAnimatedStyle(() => {
		const offset = row * ROW_H - y.value;
		const at = onDrum(round ? aroundWheel(offset, round) : offset, RADIUS);
		return {
			opacity: at.seen,
			transform: [{ perspective: PERSPECTIVE }, { translateY: at.y }, { rotateX: `${at.turn}deg` }],
		};
	});
	return (
		<Reanimated.Text style={[styles.label, place]} maxFontSizeMultiplier={1}>
			{text}
		</Reanimated.Text>
	);
}

interface WheelProps {
	labels: string[];
	index: number;
	onChange: (index: number) => void;
	/** Times the labels repeat: 1 = the wheel has two ends */
	loops?: number;
}

/** One column: an empty scroll that snaps to rows, and the labels turning with it. Ticks for each one passed */
function Wheel({ labels, index, onChange, loops = 1 }: WheelProps) {
	const count = labels.length;
	const rows = count * loops;
	const list = useAnimatedRef<Reanimated.ScrollView>();
	const first = useRef(restingRow(index, count, loops)).current;
	const y = useSharedValue(first * ROW_H);
	const lastRow = useSharedValue(first);
	const row = useRef(first);
	const last = useRef(index);
	/** The row the wheel is being moved to by itself: what passes on the way isn't a pick */
	const going = useRef<number | null>(null);

	const moveTo = useCallback(
		(target: number, animated: boolean) => {
			if (target === row.current) return;
			going.current = target;
			list.current?.scrollTo({ y: target * ROW_H, animated });
		},
		[list],
	);

	// Changed from outside (the other column, a reset)
	useEffect(() => {
		if (last.current === index) return;
		last.current = index;
		// AM / PM turned: the same numbers half a day on, so there is no travel to see
		moveTo(restingRow(index, count, loops), loops === 1);
	}, [index, count, loops, moveTo]);

	const onRow = (next: number) => {
		row.current = next;
		if (going.current !== null) {
			if (next === going.current) going.current = null;
			return;
		}
		const picked = next % count;
		if (picked === last.current) return;
		last.current = picked;
		tickHaptic();
		onChange(picked);
	};
	const onGrab = () => {
		going.current = null;
	};
	const onRest = () => {
		// Back to the middle repeat, unseen: there's always as far to turn again
		if (loops > 1) moveTo(restingRow(last.current, count, loops), false);
	};
	const onScroll = useAnimatedScrollHandler({
		onScroll: (e) => {
			y.value = e.contentOffset.y;
			const next = rowAt(e.contentOffset.y, ROW_H, rows);
			if (next === lastRow.value) return;
			lastRow.value = next;
			runOnJS(onRow)(next);
		},
		onBeginDrag: () => {
			runOnJS(onGrab)();
		},
		onMomentumEnd: () => {
			runOnJS(onRest)();
		},
	});
	const placed = useRef(false);
	return (
		<View style={styles.wheel}>
			<View style={StyleSheet.absoluteFill} pointerEvents="none">
				{labels.map((text, nth) => (
					<Label key={nth} text={text} row={nth} round={loops > 1 ? count * ROW_H : 0} y={y} />
				))}
			</View>
			<Reanimated.ScrollView
				ref={list}
				style={StyleSheet.absoluteFill}
				onContentSizeChange={() => {
					if (placed.current) return;
					placed.current = true;
					list.current?.scrollTo({ y: first * ROW_H, animated: false });
				}}
				// Inside the page's own scroll
				nestedScrollEnabled
				snapToInterval={ROW_H}
				decelerationRate={DECELERATION}
				showsVerticalScrollIndicator={false}
				overScrollMode="never"
				scrollEventThrottle={16}
				onScroll={onScroll}
			>
				<View style={{ height: (rows - 1) * ROW_H + WHEEL_H }} />
			</Reanimated.ScrollView>
		</View>
	);
}

/** The time wheels of Apple's Clock, on the hour: the hours turn round and round and take AM / PM along */
export default function HourWheel({
	value,
	onChange,
	label,
	words,
}: {
	value: number;
	onChange: (hour: number) => void;
	label: string;
	/** What a screen reader says for the hour */
	words: string;
}) {
	return (
		<View
			style={styles.box}
			accessible
			accessibilityRole="adjustable"
			accessibilityLabel={label}
			accessibilityValue={{ text: words }}
			accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
			onAccessibilityAction={(e) =>
				onChange((value + (e.nativeEvent.actionName === "increment" ? 1 : HOURS - 1)) % HOURS)
			}
		>
			<View style={styles.band} />
			<Wheel labels={HOUR_LABELS} index={value} onChange={onChange} loops={HOUR_LOOPS} />
			<Wheel
				labels={HALF_LABELS}
				index={value < HALF_DAY ? 0 : 1}
				onChange={(half) => onChange(inHalf(value, half))}
			/>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		box: { height: WHEEL_H, flexDirection: "row", justifyContent: "center", overflow: "hidden" },
		band: {
			position: "absolute",
			top: (WHEEL_H - ROW_H) / 2,
			left: 0,
			right: 0,
			height: ROW_H,
			borderRadius: 10,
			backgroundColor: colors.surfaceLight,
		},
		wheel: { width: COLUMN_W, height: WHEEL_H },
		label: {
			position: "absolute",
			top: (WHEEL_H - ROW_H) / 2,
			left: 0,
			right: 0,
			height: ROW_H,
			lineHeight: ROW_H,
			textAlign: "center",
			color: colors.text,
			fontSize: 23,
			fontWeight: "500",
			fontVariant: ["tabular-nums"],
		},
	}),
);
