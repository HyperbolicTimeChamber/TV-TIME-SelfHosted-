import React, {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	View,
	Text,
	TouchableOpacity,
	Pressable,
	StyleSheet,
	Alert,
	type StyleProp,
	type ViewStyle,
} from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../../components/Icon";
import * as Haptics from "expo-haptics";
import Reanimated, {
	runOnJS,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import ReorderableList, {
	type ReorderableListDragEndEvent,
	type ReorderableListDragStartEvent,
	type ReorderableListIndexChangeEvent,
	type ReorderableListReorderEvent,
} from "react-native-reorderable-list";
import { useAuthStore } from "../../stores";
import { useCustomLists } from "../../hooks";
import {
	CircleButtonTone,
	MediaType,
	NEW_LIST_HINTS,
	NEW_LIST_SUBTITLE,
	NEW_LIST_TITLE,
	Route,
	IconName,
} from "../../enums";
import type { CustomList, ProfileStackParamList } from "../../types";
import { ConfirmModal, ListNameModal } from "../../components";
import {
	DragLiftProvider,
	LIFT_CELL_ANIMATIONS,
	LiftedCard,
	PartingRow,
	useDragLiftList,
	useLiftedRow,
} from "../../components/DragLift";
import BottomSheet, { SheetGroup, SheetOption } from "../../components/modals/BottomSheet";
import { ModalArt, NEW_LIST_ART, NEW_LIST_RATIO } from "../../components/modals/ModalArt";
import ListMenuSheet from "./ListMenuSheet";
import { CircleBackButton } from "../../components/CircleButton";
import SwipeBackView, { useSwipeBackPop } from "../../components/SwipeBackView";
import PosterImage from "../../components/PosterImage";
import SkeletonLine from "../../components/SkeletonLine";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTitleInfo } from "../../hooks";
import { tmdbBlurredBackdropUri, tmdbPosterUri } from "../../hooks/useTmdbImage";
import { BLUR_RADIUS } from "./styles";
import { listStyles as card } from "../CalendarScreen/listStyles";
import { pickListsFile, shareListsExport } from "../../services/customListsFiles";
import {
	NO_CUTOFF,
	NO_GAP,
	crossesCutoff,
	cutoffGap,
	cutoffPlacement,
	describeImport,
	listCoverItem,
	moveElement,
	parseListsExport,
	previewOrder,
	titleCount,
	type ActiveDrag,
	type CutoffGap,
	type CutoffPlacement,
	type ImportPlan,
} from "../../utils";
import { useWide } from "../../hooks/useLayout";
import { ListDetailView, type ListDetailControls } from "./ListDetail";
import { colors, fonts, spacing, tint, typography, themedStyles, isLightTheme } from "../../theme";
import { CARD_MAX_FONT_SCALE } from "../../components/CardInfo";
import { requireOnline } from "../../utils/requireOnline";
import { errorText } from "../../utils/errorText";

type Nav = NativeStackNavigationProp<ProfileStackParamList, Route.LISTS>;

const MODAL_HANDOFF_MS = 350;
/** The fade under the title bar — and the space above the first card */
const FADE_HEIGHT = spacing.lg;
/** Page colour → transparent: the fade under the title bar */
const topFade = () => [colors.background, tint(colors.background, 0)] as const;
/** A drop waits this long for another before the order is written */
const AUTOSAVE_MS = 800;
/** Same row metrics as the Add to List drawer */
const MENU_SIZE = 30;
/** Lists the profile doesn't show fade to this, over DIM_MS (no duration with reduce-motion) */
const DIM_OPACITY = 0.6;
/** A light card isn't faded (it washed out to grey): its text is muted instead */
const dimOpacity = (dimmed: boolean) => (dimmed && !isLightTheme() ? DIM_OPACITY : 1);
const DIM_MS = 150;
/** Space between two cards */
const ROW_GAP = spacing.md;
/** The profile cutoff's label, and its pill: as far from the cards around it as two cards are apart */
const CUTOFF_LABEL = "Shown on Profile";
const CUTOFF_HEIGHT = 24;
const CUTOFF_RULE_HEIGHT = 3;
/** What the gap it rests in has on top of ROW_GAP */
const CUTOFF_SPACE = CUTOFF_HEIGHT + ROW_GAP;
/** The calendar card's corners */
const CARD_RADIUS = 16;

/** What the page draws for the cutoff, from the preview order (see utils/profileCutoff) */
const CutoffContext = createContext<CutoffPlacement & CutoffGap>({ ...NO_CUTOFF, ...NO_GAP });

const NAME_ERRORS = {
	taken: "You already have a list with that name.",
	limit: "You've reached the maximum number of lists.",
	failed: "Couldn't save the list. Check your connection and try again.",
	empty: "Give the list a name.",
} as const;

const IMPORT_ERRORS = {
	invalid: "That file isn't a Watchloom lists export.",
	newer: "That file was made by a newer version of the app. Update the app and try again.",
	empty: "That file doesn't contain any lists.",
	too_large: "That file is too large to be a lists export.",
	unreadable: "Couldn't read that file.",
} as const;

interface RowProps {
	/** Its titles show beside the lists (open foldable) */
	picked?: boolean;
	list: CustomList;
	onOpen: () => void;
	onMenu: () => void;
}

/** Slots in a card's strip, under the name: posters, the last one a "+N" tile when more are left */
const STRIP_SLOTS = 5;
/** A strip tile is 28 × 42: the placeholder icon has to fit inside it (the default is 28) */
const STRIP_ICON_SIZE = 16;
/** Backdrop / poster wash fade in instead of popping */
const IMAGE_FADE_MS = 200;
/**
 * Images a card has already shown. A drop re-mounts every card it moved past (the library re-keys
 * them), and each one faded its backdrop in again from black — those now appear at once (held in
 * memory: from the disk cache the re-mounted card was black for a few frames).
 */
const shownImages = new Set<string>();
const fadeFor = (uri: string) => (shownImages.has(uri) ? 0 : IMAGE_FADE_MS);
/** A poster standing in for a missing backdrop: blurred to a wash of its colours */
const POSTER_BLUR_RADIUS = 30;
/** Taller than any card — the loading shimmer fills the whole card behind the overlay */
const CARD_FILL = 400;

/** "+N" for the strip's last tile; capped so it always fits */
const moreLabel = (n: number) => (n > 99 ? "99+" : `+${n}`);
/** One digit reads big; two or "99+" step down to fit the tile's width */
const moreFontSize = (n: number) => (n < 10 ? 17 : n < 100 ? 13 : 11);

/**
 * A list's first posters. Up to STRIP_SLOTS fit as they are; more → the last slot becomes "+N",
 * the next poster dimmed under it so it reads as more of the same (a "+1" would waste the slot)
 */
/** One strip tile: the poster saved with the entry, else the title's own (an entry saved without
 *  one would stay a placeholder in the strip while its list's cards show the poster) */
function StripPoster({
	item,
	style,
}: {
	item: CustomList["items"][number];
	style?: StyleProp<ViewStyle>;
}) {
	const { data: info } = useTitleInfo(item.tmdbId, item.mediaType, !item.posterPath);
	return (
		<PosterImage
			posterPath={item.posterPath ?? info?.posterPath}
			mediaType={item.mediaType}
			style={style}
			iconSize={STRIP_ICON_SIZE}
		/>
	);
}

function PosterStrip({ items }: { items: CustomList["items"] }) {
	const overflow = items.length > STRIP_SLOTS;
	const shown = items.slice(0, overflow ? STRIP_SLOTS - 1 : STRIP_SLOTS);
	const next = overflow ? items[STRIP_SLOTS - 1] : null;
	return (
		<View style={styles.strip}>
			{shown.map((item) => (
				<StripPoster
					key={`${item.mediaType}_${item.tmdbId}`}
					item={item}
					style={styles.stripPoster}
				/>
			))}
			{next && (
				<View
					style={[styles.stripPoster, styles.moreBase]}
					accessible
					accessibilityLabel={`${items.length - shown.length} more`}
				>
					{/* Dimmed by its own opacity over black: an overlay on top lost to the image on Android */}
					<StripPoster item={next} style={[StyleSheet.absoluteFill, styles.morePoster]} />
					<View style={[StyleSheet.absoluteFill, styles.moreTile]}>
						{/* Steps down per digit so +9 … +99 fit the 28px tile; past that, 99+ */}
						<Text
							style={[styles.moreText, { fontSize: moreFontSize(items.length - shown.length) }]}
							numberOfLines={1}
						>
							{moreLabel(items.length - shown.length)}
						</Text>
					</View>
				</View>
			)}
		</View>
	);
}

/** The profile cutoff: a thick rule through a pill saying "Shown on Profile" in the gap on a card's edge. Not part of the
 *  list's data (so the library never moves it as a card): the page moves it with the preview order */
function CutoffLine({ edge }: Readonly<{ edge: "top" | "bottom" }>) {
	return (
		<View
			pointerEvents="none"
			style={[styles.cutoff, edge === "top" ? styles.cutoffTop : styles.cutoffBottom]}
			accessible
			accessibilityLabel={CUTOFF_LABEL}
		>
			<View style={styles.cutoffRule} />
			<View style={styles.cutoffPill}>
				<Icon name={IconName.ARROW_UP} size={13} color={colors.onPrimary} />
				<Text maxFontSizeMultiplier={CARD_MAX_FONT_SCALE} style={styles.cutoffLabel}>
					{CUTOFF_LABEL}
				</Text>
			</View>
			<View style={styles.cutoffRule} />
		</View>
	);
}

/** Around one card: fades it to DIM_OPACITY when the profile doesn't show its list, and draws the
 *  cutoff line when the line sits on its edge, in the wider gap it needs (see cutoffGap). Opacity and
 *  a slide only — no layout animation on list rows */
function CutoffCell({ id, children }: Readonly<{ id: string; children: React.ReactNode }>) {
	const { dimmedIds, lineTopId, lineBottomId, spacedId, shifts } = useContext(CutoffContext);
	const dimmed = dimmedIds.has(id);
	const reduceMotion = useReducedMotion();
	const opacity = useSharedValue(dimOpacity(dimmed));
	useEffect(() => {
		opacity.value = withTiming(dimOpacity(dimmed), { duration: reduceMotion ? 0 : DIM_MS });
	}, [dimmed, reduceMotion, opacity]);
	const dimStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
	const to = (shifts.get(id) ?? 0) * CUTOFF_SPACE;
	const settled = shifts.size === 0;
	const shift = useSharedValue(to);
	useLayoutEffect(() => {
		// The drop's new order brings its own spacing: no slide then, or the card would be off by it for a moment
		shift.value = settled ? to : withTiming(to, { duration: reduceMotion ? 0 : DIM_MS });
	}, [to, settled, reduceMotion, shift]);
	const shiftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: shift.value }] }));
	return (
		<Reanimated.View style={[spacedId === id && styles.cutoffSpace, shiftStyle]}>
			<View>
				<Reanimated.View style={dimStyle}>{children}</Reanimated.View>
				{lineTopId === id && <CutoffLine edge="top" />}
				{lineBottomId === id && <CutoffLine edge="bottom" />}
			</View>
		</Reanimated.View>
	);
}

/**
 * One list as a calendar card (like a list's own List view): its cover title's backdrop blurred
 * under the dark overlay, the name over a strip of its first posters, the calendar square holding
 * the title count, ⋮ for its menu. Tap opens it; press and hold picks it up to drag (the library
 * starts a drag from a long press — a handle that starts it on first touch takes the touch away
 * from the list's own gesture).
 */
function ListRow({ list, onOpen, onMenu, picked }: Readonly<RowProps>) {
	const { lifted, putDown, press, motion } = useLiftedRow();
	const cover = listCoverItem(list);
	const { data: info, isPending } = useTitleInfo(
		cover?.tmdbId ?? 0,
		cover?.mediaType ?? MediaType.TV,
		!!cover,
	);
	const loading = !!cover && isPending;
	// A light card the profile doesn't show: muted text instead of the fade (see dimOpacity)
	const dimmed = useContext(CutoffContext).dimmedIds.has(list.id);
	const muted = dimmed && isLightTheme() ? styles.muted : null;
	return (
		<LiftedCard motion={motion} inset={spacing.lg} radius={CARD_RADIUS} style={styles.cardGap}>
			<Pressable
				style={({ pressed }) => [
					card.episodeCard,
					styles.card,
					pressed && !lifted && styles.rowPressed,
				]}
				onPress={() => {
					putDown();
					onOpen();
				}}
				{...press}
				accessibilityRole="button"
				accessibilityLabel={`${list.name}, ${titleCount(list.items.length)}`}
				accessibilityHint="Press and hold to move"
				accessibilityState={picked === undefined ? undefined : { selected: picked }}
			>
				{info?.backdropPath ? (
					<CardImage uri={tmdbBlurredBackdropUri(info.backdropPath)} recyclingKey={list.id} top />
				) : info && cover?.posterPath ? (
					<CardImage
						uri={tmdbPosterUri(cover.posterPath, 185)}
						recyclingKey={`${list.id}_poster`}
						blurRadius={POSTER_BLUR_RADIUS}
					/>
				) : loading ? (
					<SkeletonLine width="100%" height={CARD_FILL} style={styles.skeletonCard} />
				) : null}
				{cover && <View style={[StyleSheet.absoluteFill, styles.cardWash]} />}
				{picked && (
					<View style={[StyleSheet.absoluteFill, styles.pickedRim]} pointerEvents="none" />
				)}
				{lifted && (
					<View style={[StyleSheet.absoluteFill, styles.liftedRim]} pointerEvents="none" />
				)}
				<View style={card.epInfo}>
					{/* ⋮ rides the name line: it belongs to the list, and lines up card to card */}
					<View style={styles.nameRow}>
						<Text style={[styles.cardName, muted]} numberOfLines={1}>
							{list.name}
						</Text>
						<Pressable
							onPress={onMenu}
							hitSlop={10}
							style={({ pressed }) => [styles.menuButton, pressed && styles.menuPressed]}
							accessibilityRole="button"
							accessibilityLabel={`Options for ${list.name}`}
						>
							<Icon
								name={IconName.ELLIPSIS_VERTICAL}
								size={20}
								color={muted ? colors.onCardSecondary : colors.onCard}
							/>
						</Pressable>
					</View>
					{list.items.length > 0 ? (
						<PosterStrip items={list.items} />
					) : (
						<Text style={styles.emptyLine}>Nothing here yet</Text>
					)}
				</View>
				<View style={[card.epSquare, styles.square]}>
					<Text style={[card.epSquareTitle, styles.squareText, muted]}>
						{list.items.length === 1 ? "TITLE" : "TITLES"}
					</Text>
					<View style={[card.epSquareRule, styles.squareRule]} />
					<Text
						style={[card.epSquareValue, styles.squareValue, styles.squareText, muted]}
						numberOfLines={1}
						adjustsFontSizeToFit
					>
						{list.items.length}
					</Text>
				</View>
			</Pressable>
		</LiftedCard>
	);
}

/** A card's blurred backdrop (or poster wash): fades in the first time only (see shownImages) */
function CardImage({
	uri,
	recyclingKey,
	blurRadius = BLUR_RADIUS,
	top = false,
}: Readonly<{ uri: string; recyclingKey: string; blurRadius?: number; top?: boolean }>) {
	const [transition] = useState(() => fadeFor(uri));
	return (
		<Image
			source={{ uri }}
			recyclingKey={recyclingKey}
			style={StyleSheet.absoluteFill}
			contentFit="cover"
			contentPosition={top ? "top" : "center"}
			blurRadius={blurRadius}
			transition={transition}
			cachePolicy="memory-disk"
			onLoad={() => shownImages.add(uri)}
		/>
	);
}

/** Manage every list: reorder (saves itself), import, export, create */
export default function ListsScreen() {
	const navigation = useNavigation<Nav>();
	const { top } = useSafeAreaInsets();
	const user = useAuthStore((s) => s.user);
	const {
		lists,
		loading,
		createList,
		renameList,
		deleteList,
		reorderLists,
		planImport,
		applyImport,
	} = useCustomLists(user?.uid);

	// Dragging edits a list of ids; null = follow the saved order
	const [draftIds, setDraftIds] = useState<string[] | null>(null);
	// Latest draft for the save timer / unmount flush (state would be stale there)
	const draftRef = useRef<string[] | null>(null);
	const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const ordered = useMemo(() => {
		if (!draftIds) return lists;
		const byId = new Map(lists.map((l) => [l.id, l]));
		const inDraft = draftIds.map((id) => byId.get(id)).filter((l): l is CustomList => !!l);
		// A list made meanwhile (not in the draft) goes last
		return [...inDraft, ...lists.filter((l) => !draftIds.includes(l.id))];
	}, [lists, draftIds]);
	// Same array while nothing a card shows has changed. After a drop the library re-keys the cards
	// it passed (and once more for its stray follow-up event), and the next new `data` re-mounts
	// them all — the save landing (new order numbers only) blanked every card for a moment
	const shownRef = useRef<{ key: string; lists: CustomList[] } | null>(null);
	const shownKey = JSON.stringify(ordered.map((l) => [l.id, l.name, l.items]));
	if (shownRef.current?.key !== shownKey) shownRef.current = { key: shownKey, lists: ordered };
	const shown = shownRef.current.lists;

	// Profile cutoff: the library moves its cards live while one is dragged but reports the new
	// order only on the drop, and the data must not change mid-drag. `drag` mirrors the live move
	// (from onDragStart / onIndexChange) so the line and the dimming follow the finger
	const listCount = useAuthStore((s) => s.profilePrefs.listCount);
	const [drag, setDrag] = useState<ActiveDrag | null>(null);
	const dragRef = useRef<ActiveDrag | null>(null);
	const updateDrag = useCallback((next: ActiveDrag | null) => {
		dragRef.current = next;
		setDrag(next);
	}, []);
	const cutoffRef = useRef({ ordered: shown, count: listCount });
	cutoffRef.current = { ordered: shown, count: listCount };
	const placement = useMemo(
		() => ({
			...cutoffPlacement(previewOrder(shown, drag), listCount, drag?.id ?? null),
			...cutoffGap(shown, drag, listCount),
		}),
		[shown, drag, listCount],
	);
	const onCutoffDragStart = useCallback(
		(index: number) => {
			const list = cutoffRef.current.ordered[index];
			if (list) updateDrag({ id: list.id, from: index, to: index });
		},
		[updateDrag],
	);
	const onCutoffIndexChange = useCallback(
		(index: number) => {
			const current = dragRef.current;
			if (!current || current.to === index) return;
			const { ordered, count } = cutoffRef.current;
			// The dragged list crossed the cutoff: a tick
			if (crossesCutoff(ordered, current, index, count)) Haptics.selectionAsync().catch(() => {});
			updateDrag({ ...current, to: index });
		},
		[updateDrag],
	);
	// A hold released without moving: no reorder follows, so the preview ends here. A real move
	// ends in onReorder (the new order lands in the same render as the end of the preview)
	const onCutoffDragEnd = useCallback(
		(from: number, to: number) => {
			if (from === to) updateDrag(null);
			else if (dragRef.current) updateDrag({ ...dragRef.current, released: true });
		},
		[updateDrag],
	);
	const { lift, panGesture, onLift, onMove, onDrop } = useDragLiftList();
	// The library calls these on the UI thread (worklets): hop to JS with stable callbacks
	const onDragStartWorklet = useCallback(
		(e: ReorderableListDragStartEvent) => {
			"worklet";
			onLift(e.index);
			runOnJS(onCutoffDragStart)(e.index);
		},
		[onCutoffDragStart, onLift],
	);
	const onIndexChangeWorklet = useCallback(
		(e: ReorderableListIndexChangeEvent) => {
			"worklet";
			onMove(e.index);
			runOnJS(onCutoffIndexChange)(e.index);
		},
		[onCutoffIndexChange, onMove],
	);
	const onDragEndWorklet = useCallback(
		(e: ReorderableListDragEndEvent) => {
			"worklet";
			onDrop();
			runOnJS(onCutoffDragEnd)(e.from, e.to);
		},
		[onCutoffDragEnd, onDrop],
	);

	const [naming, setNaming] = useState<"new" | CustomList | null>(null);
	const [nameError, setNameError] = useState<string | null>(null);
	const [nameBusy, setNameBusy] = useState(false);
	const [menuList, setMenuList] = useState<CustomList | null>(null);
	// Import / export, behind the top bar's ⋮
	const [pageMenuOpen, setPageMenuOpen] = useState(false);
	const [deleteTarget, setDeleteTarget] = useState<CustomList | null>(null);
	const [importPlan, setImportPlan] = useState<ImportPlan | null>(null);
	const [importing, setImporting] = useState(false);

	// Side by side pages: the picked list's titles beside the lists. None picked (or it's gone): the first
	const wide = useWide();
	const askedFor = useRoute<RouteProp<ProfileStackParamList, Route.LISTS>>().params?.listId;
	const [pickedId, setPickedId] = useState(askedFor);
	const picked = wide ? (shown.find((l) => l.id === pickedId) ?? shown[0] ?? null) : null;
	const pickedControls = useRef<ListDetailControls>(null);
	const [sortingTitles, setSortingTitles] = useState(false);

	const goBack = () => navigation.goBack();
	const swipeBack = useSwipeBackPop(navigation);
	const afterModalClose = (fn: () => void) => setTimeout(fn, MODAL_HANDOFF_MS);

	// Autosave: drops settle for AUTOSAVE_MS before the order is written, so a few drags in a row
	// are one write; leaving the page writes whatever is still waiting
	const save = async () => {
		if (saveTimer.current) clearTimeout(saveTimer.current);
		saveTimer.current = null;
		const ids = draftRef.current;
		if (!ids) return;
		// Offline: the drag is put back (nothing saved), popup from requireOnline
		if (!requireOnline()) {
			draftRef.current = null;
			setDraftIds(null);
			return;
		}
		const ok = await reorderLists(ids);
		// A newer drag since → that one saves next; keep showing it
		if (draftRef.current !== ids) return;
		draftRef.current = null;
		setDraftIds(null);
		if (!ok) Alert.alert("Couldn't save the order", "Check your connection and try again.");
	};
	const saveRef = useRef(save);
	saveRef.current = save;
	useEffect(() => () => void saveRef.current(), []);

	// Works from the latest draft (not this render's `shown`): the library follows a drop with a second
	// event (from -1) that must not undo it — moveElement ignores indexes outside the list
	const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
		// The drop: the new order lands in this render, so the live preview ends with it
		updateDrag(null);
		const prev = draftRef.current ?? shown.map((l) => l.id);
		const next = moveElement(prev, from, to);
		if (next === prev) return;
		draftRef.current = next;
		setDraftIds(next);
		if (saveTimer.current) clearTimeout(saveTimer.current);
		saveTimer.current = setTimeout(() => void saveRef.current(), AUTOSAVE_MS);
	};

	const submitName = async (name: string) => {
		if (!naming || !requireOnline()) return;
		setNameBusy(true);
		let error: string | null = null;
		if (naming === "new") {
			const result = await createList(name);
			if (!result.ok) error = NAME_ERRORS[result.reason];
		} else {
			const result = await renameList(naming.id, name);
			if (result !== "ok") error = NAME_ERRORS[result];
		}
		setNameBusy(false);
		if (error) setNameError(error);
		else {
			setNaming(null);
			setNameError(null);
		}
	};

	const exportLists = (which: CustomList[]) => {
		shareListsExport(which).catch((e: Error) => Alert.alert("Export failed", errorText(e, "Couldn't export your lists. Try again later.")));
	};

	const startImport = async () => {
		const picked = await pickListsFile();
		if (!picked.ok) {
			if (picked.reason !== "canceled") Alert.alert("Import failed", IMPORT_ERRORS[picked.reason]);
			return;
		}
		const parsed = parseListsExport(picked.text);
		if (!parsed.ok) {
			Alert.alert("Import failed", IMPORT_ERRORS[parsed.reason]);
			return;
		}
		const plan = await planImport(parsed.lists);
		if (plan.titlesAdded === 0 && plan.listsCreated === 0) {
			Alert.alert("Nothing to import", "Everything in that file is already in your lists.");
			return;
		}
		setImportPlan(plan);
	};

	const confirmImport = async () => {
		if (!importPlan || !requireOnline()) return;
		setImporting(true);
		const ok = await applyImport(importPlan);
		setImporting(false);
		const plan = importPlan;
		setImportPlan(null);
		afterModalClose(() =>
			ok
				? Alert.alert("Import complete", describeImport(plan))
				: Alert.alert("Import failed", "Check your connection and try again."),
		);
	};

	return (
		// Swipe right from anywhere slides the page off, back to the profile (as on a list's page)
		<SwipeBackView
			onBack={goBack}
			disabled={!!picked && sortingTitles}
			{...swipeBack}
			style={styles.container}
		>
			<View style={styles.pages}>
				<View style={styles.page}>
					<View style={[styles.topBar, { paddingTop: top + 8 }]}>
						<CircleBackButton tone={CircleButtonTone.SURFACE_LIGHT} onPress={goBack} />
						<Text allowFontScaling={false} style={styles.title}>
							Lists
						</Text>
						<TouchableOpacity
							onPress={() => {
								setNameError(null);
								setNaming("new");
							}}
							hitSlop={8}
							accessibilityLabel="New list"
						>
							<Icon name={IconName.ADD_CIRCLE} size={26} color={colors.text} />
						</TouchableOpacity>
						<TouchableOpacity
							onPress={() => setPageMenuOpen(true)}
							hitSlop={8}
							accessibilityLabel="More list options"
						>
							<Icon name={IconName.ELLIPSIS_VERTICAL} size={24} color={colors.text} />
						</TouchableOpacity>
					</View>
					{/* Fixed under the title (not in the scroll, where the fade would hide it): the count, and
			    what holding a card does */}
					{lists.length > 0 && (
						<Text style={styles.hint}>
							{lists.length === 1 ? "1 list" : `${lists.length} lists · hold one to reorder`}
						</Text>
					)}

					{loading && lists.length === 0 ? null : lists.length === 0 ? (
						<View style={styles.empty}>
							<Icon name={IconName.BOOKMARKS} size={40} color={colors.textMuted} />
							<Text style={styles.emptyTitle}>No lists yet</Text>
							<Text style={styles.emptyHint}>
								Create one with the + button, or import a list someone shared with you.
							</Text>
						</View>
					) : (
						<View style={styles.listArea}>
							<DragLiftProvider value={lift}>
								<CutoffContext.Provider value={placement}>
									<ReorderableList
										data={shown}
										panGesture={panGesture}
										cellAnimations={LIFT_CELL_ANIMATIONS}
										// The library also asks about the slot just past the end while a drag settles: no list there
										keyExtractor={(l, index) => (l ? l.id : `slot_${index}`)}
										onReorder={onReorder}
										onDragStart={onDragStartWorklet}
										onIndexChange={onIndexChangeWorklet}
										onDragEnd={onDragEndWorklet}
										contentContainerStyle={styles.listContent}
										renderItem={({ item, index }) =>
											item ? (
												<PartingRow index={index}>
													<CutoffCell id={item.id}>
														<ListRow
															list={item}
															picked={picked ? picked.id === item.id : undefined}
															onOpen={() =>
																wide
																	? setPickedId(item.id)
																	: navigation.navigate(Route.LIST_DETAIL, { listId: item.id })
															}
															onMenu={() => {
																// Its menu is also the shown list's: reorder, grid / list
																if (wide) setPickedId(item.id);
																setMenuList(item);
															}}
														/>
													</CutoffCell>
												</PartingRow>
											) : null
										}
									/>
								</CutoffContext.Provider>
							</DragLiftProvider>
							{/* Cards fade out under the title bar instead of being cut at its edge */}
							<LinearGradient colors={topFade()} style={styles.topFade} pointerEvents="none" />
						</View>
					)}
				</View>
				{picked && (
					<View style={styles.page}>
						<ListDetailView
							key={picked.id}
							listId={picked.id}
							beside
							controls={pickedControls}
							onReordering={setSortingTitles}
						/>
					</View>
				)}
			</View>

			<BottomSheet visible={pageMenuOpen} onClose={() => setPageMenuOpen(false)}>
				{(close) => (
					<SheetGroup>
						<SheetOption
							icon={IconName.DOWNLOAD}
							color={colors.accent}
							title="Import lists"
							hint="From a file someone shared with you"
							onPress={() => close(() => void startImport())}
						/>
						{lists.length > 0 && (
							<SheetOption
								icon={IconName.SHARE}
								color={colors.accent}
								title="Export all lists"
								hint="As one file you can share or keep"
								onPress={() => close(() => exportLists(lists))}
							/>
						)}
					</SheetGroup>
				)}
			</BottomSheet>

			<ListMenuSheet
				list={menuList}
				onReorder={
					picked && picked.items.length > 1
						? () => afterModalClose(() => pickedControls.current?.startReorder())
						: undefined
				}
				view={pickedControls.current?.view}
				onToggleView={
					picked && picked.items.length > 0 ? () => pickedControls.current?.toggleView() : undefined
				}
				// Another popup only once the sheet's own modal is gone (iOS can't stack them mid-dismiss)
				onRename={(target) =>
					afterModalClose(() => {
						setNameError(null);
						setNaming(target);
					})
				}
				onShare={(target) => exportLists([target])}
				onDelete={(target) => afterModalClose(() => setDeleteTarget(target))}
				onClose={() => setMenuList(null)}
			/>

			<ListNameModal
				visible={naming !== null}
				title={naming === "new" ? NEW_LIST_TITLE : "Rename List"}
				image={
					naming === "new" ? <ModalArt source={NEW_LIST_ART} ratio={NEW_LIST_RATIO} /> : undefined
				}
				hint={naming === "new" ? NEW_LIST_HINTS : undefined}
				subtitle={naming === "new" ? NEW_LIST_SUBTITLE : undefined}
				initialName={naming && naming !== "new" ? naming.name : ""}
				confirmLabel={naming === "new" ? "Create" : "Save"}
				error={nameError}
				loading={nameBusy}
				onSubmit={submitName}
				onClose={() => {
					setNaming(null);
					setNameError(null);
				}}
			/>

			<ConfirmModal
				visible={!!deleteTarget}
				title="Delete List?"
				hint={`"${deleteTarget?.name ?? ""}" will be deleted. The shows and movies in it aren't affected — your watchlist and history stay as they are.`}
				confirmLabel="Delete"
				onConfirm={() => {
					if (!requireOnline()) return;
					if (deleteTarget) deleteList(deleteTarget.id);

					setDeleteTarget(null);
				}}
				onClose={() => setDeleteTarget(null)}
			/>

			<ConfirmModal
				visible={!!importPlan}
				title="Import Lists?"
				hint={
					importPlan ? `This will make these changes: ${describeImport(importPlan)}` : undefined
				}
				confirmLabel="Import"
				confirmColor={colors.primary}
				loading={importing}
				onConfirm={confirmImport}
				onClose={() => setImportPlan(null)}
			/>
		</SwipeBackView>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background },
	topBar: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.lg,
		paddingHorizontal: spacing.lg,
		paddingBottom: spacing.md,
	},
	title: { flex: 1, fontSize: 20, fontWeight: "700", color: colors.text },
	listArea: { flex: 1 },
	topFade: { position: "absolute", top: 0, left: 0, right: 0, height: FADE_HEIGHT },
	// Top: the fade's height, so the first card rests clear of it and only fades once scrolled
	listContent: {
		paddingHorizontal: spacing.lg,
		paddingTop: FADE_HEIGHT,
		paddingBottom: spacing.xxl * 2,
	},
	// Left, in line with the cards' edge, like a list page's count line
	hint: {
		...typography.caption,
		color: colors.textSecondary,
		paddingHorizontal: spacing.lg,
		marginTop: -spacing.xs,
	},
	// Flat, like the drawer's rows; the page colour behind it so a picked-up row covers the others
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		paddingVertical: spacing.sm,
		backgroundColor: colors.background,
	},
	rowPressed: { transform: [{ scale: 0.98 }] },
	pickedRim: { borderRadius: CARD_RADIUS, borderWidth: 2, borderColor: colors.accent },
	// The lists, and beside them (open foldable) the picked one's titles
	pages: { flex: 1, flexDirection: "row" },
	page: { flex: 1 },
	// Held: a soft light rim just inside the edge (its shadow: LiftedCard)
	liftedRim: {
		borderRadius: CARD_RADIUS,
		borderWidth: 2,
		borderColor: "rgba(255, 255, 255, 0.35)",
	},
	// The calendar card sits in the list's own padding
	card: { marginHorizontal: 0, marginBottom: 0, backgroundColor: colors.cardFace },
	cardWash: { backgroundColor: colors.cardWash },
	square: { backgroundColor: colors.cardWell },
	squareText: { color: colors.onCard },
	squareRule: { backgroundColor: colors.onCard },
	muted: { color: colors.onCardSecondary },
	// The gap under a card sits outside it, so its shadow has the card's shape
	cardGap: { marginBottom: ROW_GAP },
	// Profile cutoff line: on a card's top edge or bottom edge, centred in the gap there: ROW_GAP (a
	// card's marginBottom) and CUTOFF_SPACE
	cutoff: {
		position: "absolute",
		left: 0,
		right: 0,
		height: CUTOFF_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
	},
	cutoffTop: { top: -CUTOFF_SPACE },
	cutoffBottom: { bottom: -CUTOFF_HEIGHT },
	cutoffSpace: { paddingTop: CUTOFF_SPACE },
	cutoffRule: {
		flex: 1,
		height: CUTOFF_RULE_HEIGHT,
		borderRadius: CUTOFF_RULE_HEIGHT / 2,
		backgroundColor: colors.primary,
	},
	cutoffPill: {
		height: CUTOFF_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.xs,
		paddingHorizontal: spacing.md,
		borderRadius: CUTOFF_HEIGHT / 2,
		backgroundColor: colors.primary,
	},
	cutoffLabel: {
		...typography.caption,
		fontSize: 12,
		lineHeight: 16,
		fontWeight: "700",
		color: colors.onPrimary,
	},
	skeletonCard: { position: "absolute", top: 0, left: 0, borderRadius: 0 },
	nameRow: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "stretch",
		marginBottom: spacing.sm,
	},
	cardName: { ...typography.subtitle, fontSize: 18, flex: 1, color: colors.onCard },
	strip: { flexDirection: "row", gap: spacing.xs },
	stripPoster: { width: 28, height: 42, borderRadius: 4, overflow: "hidden" },
	// Dims the poster under "+N"; a hairline keeps the tile's edge against dark posters
	moreBase: { backgroundColor: "#000" },
	morePoster: { opacity: 0.4 },
	moreTile: {
		borderRadius: 4,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: "rgba(255, 255, 255, 0.18)",
		alignItems: "center",
		justifyContent: "center",
	},
	// The count square's face, so the number reads as part of the same card
	moreText: {
		fontFamily: fonts.smoochMedium,
		color: colors.onImage,
		letterSpacing: 0.5,
		includeFontPadding: false,
	},
	emptyLine: { ...typography.caption, color: colors.onCardSecondary },
	squareValue: { fontSize: 44, lineHeight: 48 },
	rowText: { flex: 1, minWidth: 0 },
	rowName: { ...typography.subtitle, fontSize: 16 },
	rowCount: { ...typography.caption, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
	// Bare dots in a badge-sized tap area (no ring)
	menuButton: {
		width: MENU_SIZE,
		height: MENU_SIZE,
		alignItems: "center",
		justifyContent: "center",
	},
	menuPressed: { opacity: 0.5 },
	empty: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.xxl,
		paddingBottom: 120,
		gap: spacing.sm,
	},
	emptyTitle: { ...typography.subtitle, fontSize: 18 },
	emptyHint: { ...typography.caption, textAlign: "center" },
}));
