import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
	Easing,
	runOnJS,
	useAnimatedProps,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
	type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "./Icon";
import { FILTER_ANIM_MS, FILTER_CHOICES, MediaFilter } from "../enums";
import { useMediaFilterStore } from "../stores/mediaFilterStore";
import { colors, isLightTheme, spacing, themedStyles, typography } from "../theme";
import { funnelMorphPath, growXPath, pillMotion, typeIconMotion } from "../utils/filterMorph";
import { tickHaptic } from "../utils/tickHaptic";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const BUTTON_SIZE = 56;
const PILL_HEIGHT = 48;
/** Between the button and the lowest pill, and between pills */
const PILL_GAP = 10;
const ICON_SIZE = 24;
/** The space between two pills belongs to the nearer one: a tap there doesn't close the menu */
const PILL_HIT_SLOP = { top: PILL_GAP / 2, bottom: PILL_GAP / 2 };

/**
 * One choice. What takes the tap stands still where the pill ends up, from the first frame; only the
 * drawing in it moves (a tap on a moving view was missed, or dropped half way)
 */
function Pill({
	index,
	choice,
	selected,
	progress,
	onPick,
}: Readonly<{
	index: number;
	choice: (typeof FILTER_CHOICES)[number];
	selected: boolean;
	progress: SharedValue<number>;
	onPick: (filter: MediaFilter) => void;
}>) {
	const style = useAnimatedStyle(() => {
		const { opacity, translateY, scale } = pillMotion(progress.value, index);
		return { opacity, transform: [{ translateY }, { scale }] };
	});
	const tint = selected ? colors.onPrimary : colors.text;
	return (
		<Pressable
			onPress={() => onPick(choice.key)}
			hitSlop={PILL_HIT_SLOP}
			accessibilityRole="button"
			accessibilityLabel={choice.label}
			accessibilityState={{ selected }}
		>
			<Animated.View
				style={[styles.pill, styles.shadow, selected && styles.selected, style]}
				pointerEvents="none"
			>
				<Icon name={choice.icon} size={20} color={tint} />
				<Text allowFontScaling={false} style={[styles.pillLabel, { color: tint }]}>
					{choice.label}
				</Text>
			</Animated.View>
		</Pressable>
	);
}

/**
 * The All / TV / Movies filter over Home's lists: a round button bottom left whose pills rise out of
 * it. One progress value (0 closed, 1 open) drives everything, so it reverses from half way
 */
export default function FilterButton() {
	const filter = useMediaFilterStore((s) => s.filter);
	const open = useMediaFilterStore((s) => s.menuOpen);
	const setOpen = useMediaFilterStore((s) => s.setMenuOpen);
	const setFilter = useMediaFilterStore((s) => s.setFilter);
	const { left } = useSafeAreaInsets();
	const reducedMotion = useReducedMotion();
	const progress = useSharedValue(open ? 1 : 0);
	// The pills stay mounted until they're back in the button
	const [mounted, setMounted] = useState(open);
	if (open && !mounted) setMounted(true);
	const buttonRef = useRef<View>(null);

	const unmountPills = useCallback(() => {
		if (!useMediaFilterStore.getState().menuOpen) setMounted(false);
	}, []);
	useEffect(() => {
		const to = open ? 1 : 0;
		if (reducedMotion) {
			progress.value = to;
			if (!open) setMounted(false);
			return;
		}
		progress.value = withTiming(
			to,
			{ duration: FILTER_ANIM_MS, easing: Easing.out(Easing.quad) },
			(finished) => {
				if (finished && to === 0) runOnJS(unmountPills)();
			},
		);
	}, [open, reducedMotion, progress, unmountPills]);

	useEffect(() => {
		if (!open) return;
		const back = BackHandler.addEventListener("hardwareBackPress", () => {
			setOpen(false);
			return true;
		});
		return () => back.remove();
	}, [open, setOpen]);
	// Hidden with its pills out (the lists emptied, sign-out): closed for the next time
	useEffect(() => () => setOpen(false), [setOpen]);

	const current = FILTER_CHOICES.find((c) => c.key === filter) ?? FILTER_CHOICES[0];
	const picked = filter !== MediaFilter.ALL;

	const toggle = () => {
		if (!open) tickHaptic();
		setOpen(!open);
	};
	const pick = (key: MediaFilter) => {
		tickHaptic();
		setFilter(key);
		setOpen(false);
		const label = FILTER_CHOICES.find((c) => c.key === key)?.label;
		AccessibilityInfo.announceForAccessibility(`Showing ${label}`);
		if (buttonRef.current) AccessibilityInfo.sendAccessibilityEvent(buttonRef.current, "focus");
	};

	const morph = useAnimatedProps(
		() => ({ d: picked ? growXPath(progress.value) : funnelMorphPath(progress.value) }),
		[picked],
	);
	// The red face and the type's icon leave together
	const face = useAnimatedStyle(() => ({ opacity: typeIconMotion(progress.value).opacity }));
	const typeIcon = useAnimatedStyle(() => {
		const { opacity, scale } = typeIconMotion(progress.value);
		return { opacity, transform: [{ scale }] };
	});

	return (
		<View style={StyleSheet.absoluteFill} pointerEvents="box-none">
			{mounted && (
				// Takes the whole touch: a tap outside closes the pills and doesn't open the card under it
				// (also while they close)
				<View
					style={StyleSheet.absoluteFill}
					onStartShouldSetResponder={() => true}
					onResponderRelease={() => setOpen(false)}
					onResponderTerminate={() => setOpen(false)}
					accessible={false}
				/>
			)}
			<View style={[styles.anchor, { left: left + spacing.lg }]} pointerEvents="box-none">
				{mounted && (
					<View style={styles.pills} pointerEvents={open ? "box-none" : "none"}>
						{FILTER_CHOICES.map((choice, i) => (
							<Pill
								key={choice.key}
								index={i}
								choice={choice}
								selected={choice.key === filter}
								progress={progress}
								onPick={pick}
							/>
						))}
					</View>
				)}
				<Pressable
					ref={buttonRef}
					style={[styles.button, styles.shadow]}
					onPress={toggle}
					accessibilityRole="button"
					accessibilityLabel={`Filter, showing ${current.label}`}
					accessibilityState={{ expanded: open }}
				>
					{picked && <Animated.View style={[styles.face, face]} />}
					<Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24">
						<AnimatedPath
							animatedProps={morph}
							fill="none"
							stroke={colors.text}
							strokeWidth={2}
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</Svg>
					{picked && (
						<Animated.View style={[styles.typeIcon, typeIcon]} pointerEvents="none">
							<Icon name={current.icon} size={ICON_SIZE} color={colors.onPrimary} />
						</Animated.View>
					)}
				</Pressable>
			</View>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		// A column with the pills in it, not hanging outside: Android drops touches beyond a parent's box
		anchor: { position: "absolute", bottom: spacing.lg, alignItems: "flex-start" },
		button: {
			width: BUTTON_SIZE,
			height: BUTTON_SIZE,
			borderRadius: BUTTON_SIZE / 2,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.surfaceLight,
			borderWidth: 1,
			borderColor: isLightTheme() ? colors.border : "#4A4A4A",
		},
		shadow: {
			boxShadow: isLightTheme()
				? "0 8px 20px 2px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.16)"
				: "0 12px 28px 4px rgba(0, 0, 0, 0.75), 0 3px 8px rgba(0, 0, 0, 0.65)",
		},
		face: {
			position: "absolute",
			top: -1,
			left: -1,
			right: -1,
			bottom: -1,
			borderRadius: BUTTON_SIZE / 2,
			backgroundColor: colors.primary,
		},
		typeIcon: { position: "absolute" },
		pills: { gap: PILL_GAP, marginBottom: PILL_GAP, alignItems: "flex-start" },
		pill: {
			// Grows out of the button: scaled about the button's centre line
			transformOrigin: "28px 50%",
			flexDirection: "row",
			alignItems: "center",
			gap: 9,
			height: PILL_HEIGHT,
			borderRadius: PILL_HEIGHT / 2,
			paddingLeft: 14,
			paddingRight: 18,
			backgroundColor: colors.surfaceLight,
			borderWidth: 1,
			borderColor: isLightTheme() ? colors.border : "#4A4A4A",
		},
		selected: { backgroundColor: colors.primary, borderColor: colors.primary },
		pillLabel: { ...typography.subtitle, fontSize: 14 },
	}),
);
