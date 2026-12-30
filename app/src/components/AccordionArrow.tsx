import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
	StyleSheet,
	type LayoutChangeEvent,
	type StyleProp,
	type ViewStyle,
} from "react-native";
import Reanimated, {
	FadeInUp,
	FadeOutUp,
	LinearTransition,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withDelay,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { ACCORDION_SPRING, accordionBox } from "../utils/accordionSpring";
import { colors } from "../theme";
import Icon from "./Icon";
import { IconName } from "../enums";

/** Card dropdowns (Calendar's show groups, a show's seasons) open and close on one beat */
export const ACCORDION_MS = 220;
// Child strips cascade in, a few ms apart
const STRIP_STAGGER_MS = 25;
/** Cards below an opening/closing dropdown glide to their new spot */
export const accordionLayout = LinearTransition.duration(ACCORDION_MS);
/** The nth strip under an opened card: fades down into place, a beat after the one above */
export const stripEntering = (nth: number) =>
	FadeInUp.duration(ACCORDION_MS).delay(nth * STRIP_STAGGER_MS);
export const stripExiting = FadeOutUp.duration(ACCORDION_MS / 2);
// FadeInUp's starting offset
const STRIP_RISE = 25;

/**
 * stripEntering as a plain style animation, for strips whose rows can change height while they
 * cascade in (a season's episodes gain a "Watched 2x" line once watch data lands). An `entering`
 * animation holds a view's frame until it finishes, so a row below a growing one kept its old
 * spot and overlapped it, eating the gap between them. Opacity and translate only — layout is
 * left alone.
 */
export function CascadeStrip({
	nth,
	style,
	children,
}: Readonly<{ nth: number; style?: StyleProp<ViewStyle>; children: ReactNode }>) {
	const progress = useSharedValue(0);
	useEffect(() => {
		progress.value = withDelay(nth * STRIP_STAGGER_MS, withTiming(1, { duration: ACCORDION_MS }));
	}, [nth, progress]);
	const cascade = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ translateY: (1 - progress.value) * STRIP_RISE }],
	}));
	return <Reanimated.View style={[style, cascade]}>{children}</Reanimated.View>;
}

/** Dropdown arrow that turns to point up while its card is open */
export default function AccordionArrow({
	open,
	size,
	icon,
}: Readonly<{
	open: boolean;
	size: number;
	/** Another arrow, pointing down (default: the card dropdowns') */
	icon?: ReactNode;
}>) {
	const style = useAnimatedStyle(() => ({
		transform: [{ rotate: withTiming(open ? "180deg" : "0deg", { duration: ACCORDION_MS }) }],
	}));
	return (
		<Reanimated.View style={style}>
			{icon ?? <Icon name={IconName.CHEVRON_DOWN} size={size} color={colors.text} />}
		</Reanimated.View>
	);
}

/**
 * Height accordion for strips nested inside the card they open from (a show's seasons). A
 * `layout` transition on that card, with its strips entering and exiting inside it, kept a stale
 * height after closing and left a gap above the next card. Instead the strips lay out at full
 * height in an absolute stack, and the box holding them grows to (or shrinks from) that height,
 * so everything below follows frame by frame. Strips stay mounted until the close finishes.
 */
export function useAccordion(
	open: boolean,
	/** Content height when the caller already knows it (fixed-height rows): no measuring, and
	 *  the first frame of the open already has its target */
	knownHeight?: number,
) {
	const [mounted, setMounted] = useState(open);
	const progress = useSharedValue(open ? 1 : 0);
	const closing = useSharedValue(false);
	const contentH = useSharedValue(knownHeight ?? 0);
	useEffect(() => {
		if (knownHeight !== undefined) contentH.value = knownHeight;
	}, [knownHeight, contentH]);

	useEffect(() => {
		if (open) setMounted(true);
		closing.value = !open;
		progress.value = withSpring(open ? 1 : 0, ACCORDION_SPRING, (finished) => {
			if (finished && !open) runOnJS(setMounted)(false);
		});
	}, [open, closing, progress]);

	const style = useAnimatedStyle(() => {
		const box = accordionBox(progress.value, contentH.value);
		return {
			height: box.height,
			marginBottom: box.pull,
			// Opening, the strips fade in on their own; closing, they fade out together
			opacity: closing.value ? box.opacity : 1,
			overflow: "hidden",
		};
	});
	/** For the strips' stack: it stretches with the box at the end of the opening */
	const contentStyle = useAnimatedStyle(() => ({
		transformOrigin: "top",
		transform: [{ scaleY: accordionBox(progress.value, contentH.value).stretch }],
	}));
	const onContentLayout =
		knownHeight === undefined
			? (e: LayoutChangeEvent) => {
					contentH.value = e.nativeEvent.layout.height;
				}
			: undefined;
	return { mounted, style, contentStyle, onContentLayout, progress };
}

/**
 * A part of a page that opens and closes on the accordion's spring, pushing what is below it. Its content mounts when
 * it opens and is measured before anything moves: started at once, a slow first render swallowed half the animation.
 * Closing, it keeps what it last showed: the change that closes it often empties it too
 */
export function Collapse({ open, children }: Readonly<{ open: boolean; children: ReactNode }>) {
	const [mounted, setMounted] = useState(open);
	// Open from the start: laid out as any view until it first closes, so the page doesn't jump on its first frame
	const [untouched, setUntouched] = useState(open);
	if (untouched && !open) setUntouched(false);
	const [shown, setShown] = useState(children);
	if (open && shown !== children) setShown(children);
	const progress = useSharedValue(open ? 1 : 0);
	const contentH = useSharedValue(0);
	const measured = useRef(false);
	const wantsOpen = useRef(open);
	const unmount = useCallback(() => {
		// Opened again just as it finished closing
		if (wantsOpen.current) return;
		measured.current = false;
		setMounted(false);
	}, []);
	useEffect(() => {
		wantsOpen.current = open;
		if (open) {
			setMounted(true);
			if (measured.current) progress.value = withSpring(1, ACCORDION_SPRING);
			return;
		}
		progress.value = withSpring(0, ACCORDION_SPRING, (finished) => {
			if (finished) runOnJS(unmount)();
		});
	}, [open, progress, unmount]);
	const box = useAnimatedStyle(() => {
		const { height, pull, opacity } = accordionBox(progress.value, contentH.value);
		return {
			height: progress.value === 1 && contentH.value === 0 ? undefined : height,
			marginBottom: pull,
			opacity,
			// Open and at rest it clips nothing: a slider's bubble sticks out over the top
			overflow: progress.value === 1 ? ("visible" as const) : ("hidden" as const),
		};
	});
	const stretch = useAnimatedStyle(() => ({
		transformOrigin: "top",
		transform: [{ scaleY: accordionBox(progress.value, contentH.value).stretch }],
	}));
	if (!mounted) return null;
	return (
		<Reanimated.View style={box}>
			<Reanimated.View
				style={[!untouched && collapse.content, stretch]}
				onLayout={(e: LayoutChangeEvent) => {
					contentH.value = e.nativeEvent.layout.height;
					if (measured.current) return;
					measured.current = true;
					if (wantsOpen.current) progress.value = withSpring(1, ACCORDION_SPRING);
				}}
			>
				{open ? children : shown}
			</Reanimated.View>
		</Reanimated.View>
	);
}

const collapse = StyleSheet.create({
	content: { position: "absolute", top: 0, left: 0, right: 0 },
});
