import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Keyboard, Modal, StyleSheet, Text, View, useWindowDimensions } from "react-native";
// Gesture-handler Pressable: inside the sheet, React Native's lost taps to the sheet's gestures
import { GestureHandlerRootView, Pressable } from "react-native-gesture-handler";
import Reanimated, {
	FadeIn,
	FadeInDown,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import GorhomSheet, {
	BottomSheetBackdrop,
	BottomSheetTextInput,
	useBottomSheetInternal,
	useBottomSheetSpringConfigs,
	type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import Icon from "../Icon";
import { IconName } from "../../enums";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useArtHeight, NO_RESULTS_ART, NO_RESULTS_RATIO } from "../NotFoundArt";
import { useSheetMargins } from "../../hooks/useLayout";
import { colors, spacing, typography, themedStyles } from "../../theme";

/** Same feel as the app's other sheets: critically damped, no overshoot */
const SHEET_SPRING = { damping: 30, stiffness: 220, overshootClamping: true } as const;
const SNAP_SHARES = [0.6, 1];
/** Nothing Found fades in at the pace of the list it stands in for */
const LIST_FADE_MS = 180;
/** Nothing Found: the gap between Zoro and the message */
const ART_TEXT_GAP = spacing.sm;
/** Zoro climbs in from the sheet's bottom edge */
const ART_ENTER = FadeInDown.duration(350).delay(120);

/**
 * A sheet with a search in it (Cast, Other Countries). Fixed snap heights: results, a detail and
 * the keyboard never resize it (docs/claude/ui-misc.md Sheet checks). `children` get the keyboard's
 * height, which NothingFound needs
 */
export default function SearchSheet({
	visible,
	onClose,
	onBackKey,
	children,
}: Readonly<{
	visible: boolean;
	onClose: () => void;
	/** Android's back key: true = handled (a detail stepped back), else the sheet closes */
	onBackKey?: () => boolean;
	children: (keyboardH: SharedValue<number>) => ReactNode;
}>) {
	const insets = useSafeAreaInsets();
	const sheetRef = useRef<GorhomSheet>(null);
	const margins = useSheetMargins(visible);
	const { height } = useWindowDimensions();
	const snapPoints = useMemo(
		() => SNAP_SHARES.map((s) => Math.round((height - insets.top) * s)),
		[height, insets.top],
	);
	const animationConfigs = useBottomSheetSpringConfigs(SHEET_SPRING);
	// The keyboard lifts the sheet as far as full, and the sheet then counts itself at the full snap —
	// so its own restore left a half sheet full. It goes back to the snap it had before the keyboard
	const snapBeforeKeyboard = useRef(0);
	const keyboardUp = useRef(false);
	// The keyboard's height for Nothing Found (the sheet's own keyboard state stayed "shown" after that)
	const keyboardH = useSharedValue(0);
	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (e) => {
			keyboardUp.current = true;
			keyboardH.set(e.endCoordinates.height);
		});
		const hide = Keyboard.addListener("keyboardDidHide", () => {
			keyboardUp.current = false;
			keyboardH.set(0);
			Keyboard.dismiss();
			sheetRef.current?.snapToIndex(snapBeforeKeyboard.current);
		});
		return () => {
			show.remove();
			hide.remove();
		};
	}, [keyboardH]);
	const renderBackdrop = useCallback(
		(props: BottomSheetBackdropProps) => (
			<BottomSheetBackdrop
				{...props}
				appearsOnIndex={0}
				disappearsOnIndex={-1}
				opacity={0.6}
				pressBehavior="close"
			/>
		),
		[],
	);

	return (
		<Modal
			visible={visible}
			transparent
			animationType="none"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={() => {
				if (!onBackKey?.()) sheetRef.current?.close();
			}}
		>
			<GestureHandlerRootView style={styles.root}>
				<GorhomSheet
					ref={sheetRef}
					style={margins}
					snapPoints={snapPoints}
					enableDynamicSizing={false}
					topInset={insets.top}
					enablePanDownToClose
					animationConfigs={animationConfigs}
					backdropComponent={renderBackdrop}
					backgroundStyle={styles.sheet}
					handleStyle={styles.handleArea}
					handleIndicatorStyle={styles.handle}
					// Typing a search: the sheet rides up above the keyboard (only shortened when it
					// wouldn't fit over it) and gives the height back after — results never resize it
					keyboardBehavior="interactive"
					keyboardBlurBehavior="restore"
					onChange={(index) => {
						if (index >= 0 && !keyboardUp.current) snapBeforeKeyboard.current = index;
					}}
					onClose={onClose}
				>
					{children(keyboardH)}
				</GorhomSheet>
			</GestureHandlerRootView>
		</Modal>
	);
}

/** The sheet's header: title, an optional line under it, and the search field */
export function SheetSearchHeader({
	title,
	subtitle,
	value,
	onChange,
	placeholder,
	maxLength,
	label,
	onHeight,
}: Readonly<{
	title: string;
	subtitle?: string;
	value: string;
	onChange: (text: string) => void;
	placeholder: string;
	maxLength: number;
	/** What the field searches, for a screen reader */
	label: string;
	onHeight: (height: number) => void;
}>) {
	return (
		<View style={searchSheetStyles.header} onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
			<Text style={searchSheetStyles.title}>{title}</Text>
			{subtitle ? (
				<Text style={styles.subtitle} numberOfLines={1}>
					{subtitle}
				</Text>
			) : null}
			<View style={styles.search}>
				<Icon name={IconName.SEARCH} size={16} color={colors.textMuted} />
				<BottomSheetTextInput
					value={value}
					onChangeText={onChange}
					placeholder={placeholder}
					maxLength={maxLength}
					placeholderTextColor={colors.textMuted}
					style={styles.searchInput}
					autoCorrect={false}
					autoCapitalize="none"
					returnKeyType="search"
					accessibilityLabel={label}
				/>
				{value ? (
					<Pressable onPress={() => onChange("")} hitSlop={10} accessibilityLabel="Clear search">
						<Icon name={IconName.CLOSE_CIRCLE} size={18} color={colors.textMuted} />
					</Pressable>
				) : null}
			</View>
		</View>
	);
}

/**
 * Search's Nothing Found: Zoro standing on the sheet's visible bottom edge — the screen's, or the
 * keyboard's top while it's up — sized to the room under the header, the message just over his
 * head. Placed on the UI thread from the sheet's live position, so he stays put through a drag
 */
export function NothingFound({
	hint,
	headerH,
	keyboardH,
}: Readonly<{ hint: string; headerH: number; keyboardH: SharedValue<number> }>) {
	const { animatedPosition, animatedLayoutState } = useBottomSheetInternal();
	// Zoro's tallest: Search's size
	const maxArtH = useArtHeight(NO_RESULTS_RATIO);
	const messageH = useSharedValue(0);
	const emptyH = useSharedValue(0);
	const layout = useAnimatedStyle(() => {
		const { containerHeight, handleHeight } = animatedLayoutState.get();
		const top = animatedPosition.get() + Math.max(0, handleHeight) + headerH;
		const visibleBottom = containerHeight - keyboardH.get();
		// This view runs past the visible edge (under the keyboard / below the screen at a lower snap)
		const below = Math.max(0, top + emptyH.get() - visibleBottom);
		const room = visibleBottom - top;
		const artH = Math.max(0, Math.min(maxArtH, room - messageH.get() - ART_TEXT_GAP - spacing.lg));
		return { bottom: below, height: artH + ART_TEXT_GAP + messageH.get() };
	});
	return (
		<View style={styles.empty} onLayout={(e) => emptyH.set(e.nativeEvent.layout.height)}>
			<Reanimated.View style={[styles.emptyStage, layout]}>
				<Reanimated.View
					entering={FadeIn.duration(LIST_FADE_MS)}
					style={styles.emptyText}
					onLayout={(e) => messageH.set(e.nativeEvent.layout.height)}
				>
					<Text style={styles.emptyTitle}>NOTHING FOUND</Text>
					<Text style={styles.emptyHint}>{hint}</Text>
				</Reanimated.View>
				<Reanimated.Image
					entering={ART_ENTER}
					source={NO_RESULTS_ART}
					resizeMode="contain"
					style={styles.emptyArt}
					accessibilityIgnoresInvertColors
				/>
			</Reanimated.View>
		</View>
	);
}

export const searchSheetStyles = themedStyles(() =>
	StyleSheet.create({
		header: {
			paddingHorizontal: spacing.lg,
			paddingBottom: spacing.md,
			borderBottomWidth: StyleSheet.hairlineWidth,
			borderBottomColor: colors.border,
		},
		title: { ...typography.title, fontSize: 20 },
		list: { paddingHorizontal: spacing.lg },
		skeleton: { backgroundColor: colors.border },
	}),
);

const styles = themedStyles(() =>
	StyleSheet.create({
		root: { flex: 1 },
		sheet: { backgroundColor: colors.surface, borderRadius: 20 },
		handleArea: { paddingVertical: 10 },
		handle: { width: 36, height: 4, backgroundColor: colors.textMuted },
		subtitle: { ...typography.caption, marginTop: 2 },
		search: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
			marginTop: spacing.md,
			paddingHorizontal: spacing.md,
			height: 40,
			borderRadius: 12,
			backgroundColor: colors.surfaceLight,
		},
		searchInput: { flex: 1, ...typography.body, color: colors.text, paddingVertical: 0 },
		empty: { flex: 1 },
		// Message over Zoro, the stack's foot on the visible edge
		emptyStage: {
			position: "absolute",
			left: 0,
			right: 0,
			alignItems: "center",
			gap: ART_TEXT_GAP,
		},
		emptyText: { alignItems: "center", paddingHorizontal: spacing.xxl, gap: spacing.xs },
		// Fills what the message leaves; contain keeps Zoro's shape, centred
		emptyArt: { flex: 1, aspectRatio: NO_RESULTS_RATIO },
		// Search's empty-results type
		emptyTitle: { ...typography.subtitle, color: colors.textSecondary, textAlign: "center" },
		emptyHint: { ...typography.caption, color: colors.textMuted, textAlign: "center" },
	}),
);
