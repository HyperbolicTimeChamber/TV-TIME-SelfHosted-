import React, { useCallback, useEffect, useState, type RefObject } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import ReorderableList, {
	type ReorderableListDragStartEvent,
	type ReorderableListIndexChangeEvent,
	type ReorderableListReorderEvent,
} from "react-native-reorderable-list";
import { useAuthStore } from "../../stores";
import { useCustomLists, useCustomListView } from "../../hooks";
import { CircleButtonTone, CustomListView, Route } from "../../enums";
import { MediaType, type CustomListItem, type ProfileStackParamList } from "../../types";
import { AddToListSheet, ConfirmModal, ListNameModal } from "../../components";
import type { ShowDrawerAction } from "../../components/ShowDrawer";
import { DragLiftProvider, LIFT_CELL_ANIMATIONS, useDragLiftList } from "../../components/DragLift";
import { CircleBackButton } from "../../components/CircleButton";
import ListMenuSheet from "./ListMenuSheet";
import { shareListsExport } from "../../services/customListsFiles";
import SwipeBackView, { useSwipeBackPop } from "../../components/SwipeBackView";
import { moveElement, sameItemOrder, titleCount } from "../../utils";
import { usePaneWidth, useWide } from "../../hooks/useLayout";
import { colors, spacing, typography, themedStyles, tint } from "../../theme";
import { ListGridCard, ListItemPreview, ListRow, ReorderRow } from "./ListItemViews";
import { useSearchActions } from "../SearchScreen/useSearchActions";
import SearchModals from "../SearchScreen/SearchModals";
import { styles as searchStyles } from "../SearchScreen/styles";
import { HiCheck } from "../../components/HiIcons";
import { requireOnline } from "../../utils/requireOnline";

type Nav = NativeStackNavigationProp<ProfileStackParamList, Route.LIST_DETAIL>;

/** Height of the fade under the header (the Lists page's FADE_HEIGHT) */
const FADE_HEIGHT = spacing.lg;
const topFade = () => [colors.background, tint(colors.background, 0)] as const;
/** Grid view is Search's result grid */
const COLUMNS = 2;
/** Across both pages of an open foldable */
const WIDE_COLUMNS = 4;

const padRow = (items: CustomListItem[], columns: number): (CustomListItem | null)[] => {
	const short = (columns - (items.length % columns)) % columns;
	return short ? [...items, ...Array<null>(short).fill(null)] : items;
};

/** Empty list art (transparent PNG, width / height) */
const EMPTY_ART = require("../../../assets/list-empty.webp");
const EMPTY_ART_RATIO = 1300 / 1500;
/** A drawer / sheet is closing under the next one: wait so iOS never sees two modals at once */
const MODAL_HANDOFF_MS = 350;

const RENAME_ERRORS = {
	taken: "You already have a list with that name.",
	empty: "Give the list a name.",
	failed: "Couldn't rename the list. Check your connection and try again.",
} as const;

/**
 * One custom list. Grid or List view; long-press a title for its preview card (+ add to another
 * list / remove / export); the reorder button switches to pick-up-and-drop mode.
 */
export default function ListDetailScreen() {
	const { listId } = useRoute<RouteProp<ProfileStackParamList, Route.LIST_DETAIL>>().params;
	return <ListDetailView listId={listId} />;
}

/** What the Lists page can do to the list it shows beside the others */
export interface ListDetailControls {
	view: CustomListView;
	toggleView: () => void;
	startReorder: () => void;
}

/** A list's titles: its own page, or (`beside`) the right half of the Lists page on an open foldable */
export function ListDetailView({
	listId,
	beside = false,
	controls,
	onReordering,
}: Readonly<{
	listId: string;
	/** No bars of its own: the Lists page's ⋮ has their buttons */
	beside?: boolean;
	controls?: RefObject<ListDetailControls | null>;
	/** Dragging titles about: the page must not swipe back */
	onReordering?: (reordering: boolean) => void;
}>) {
	const navigation = useNavigation<Nav>();
	const wide = useWide();
	const columns = wide && !beside ? WIDE_COLUMNS : COLUMNS;
	const swipeBack = useSwipeBackPop(navigation);
	const { top } = useSafeAreaInsets();
	const width = usePaneWidth();
	const user = useAuthStore((s) => s.user);
	const { lists, loading, renameList, deleteList, removeFromList, reorderItems } = useCustomLists(
		user?.uid,
	);
	const list = lists.find((l) => l.id === listId);
	const [view, setView] = useCustomListView();
	// Adding to / removing from the watchlist from a card: the same flow (and popups) as Search
	const actions = useSearchActions();

	const [renaming, setRenaming] = useState(false);
	const [renameError, setRenameError] = useState<string | null>(null);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const [previewItem, setPreviewItem] = useState<CustomListItem | null>(null);
	const [removeTarget, setRemoveTarget] = useState<CustomListItem | null>(null);
	const [listTarget, setListTarget] = useState<CustomListItem | null>(null);
	// Reorder mode edits a copy; ✓ saves it, ✕ drops it
	const [reordering, setReordering] = useState(false);
	const [draft, setDraft] = useState<CustomListItem[]>([]);
	const [saving, setSaving] = useState(false);

	const goBack = useCallback(() => navigation.goBack(), [navigation]);
	// The root navigator owns the tabs (same hop the Watchlist's "Add Shows & Movies" makes)
	const goSearch = useCallback(
		() => (navigation as any).navigate(Route.SWIPE_TABS, { screen: Route.SEARCH }),
		[navigation],
	);

	// Deleted (here or on another device): nothing left to show
	useEffect(() => {
		if (!loading && !list && !beside) goBack();
	}, [loading, list, goBack, beside]);
	useEffect(() => onReordering?.(reordering), [reordering, onReordering]);
	const { lift, panGesture, onLift, onMove, onDrop } = useDragLiftList();
	const onDragStart = useCallback(
		(e: ReorderableListDragStartEvent) => {
			"worklet";
			onLift(e.index);
		},
		[onLift],
	);
	const onIndexChange = useCallback(
		(e: ReorderableListIndexChangeEvent) => {
			"worklet";
			onMove(e.index);
		},
		[onMove],
	);

	const emptyArtWidth = Math.min(width * 0.6, 260);

	if (!list) return null;

	const toggleView = () =>
		setView(view === CustomListView.GRID ? CustomListView.LIST : CustomListView.GRID);
	const dirty = reordering && !sameItemOrder(draft, list.items);
	const openTitle = (item: CustomListItem) =>
		navigation.navigate(Route.SHOW_DETAIL, { tmdbId: item.tmdbId, mediaType: item.mediaType });
	const afterModalClose = (fn: () => void) => setTimeout(fn, MODAL_HANDOFF_MS);

	const handleRename = async (name: string) => {
		if (!requireOnline()) return;
		const result = await renameList(listId, name);
		if (result === "ok") {
			setRenaming(false);
			setRenameError(null);
		} else {
			setRenameError(RENAME_ERRORS[result]);
		}
	};

	const startReorder = () => {
		if (!requireOnline()) return;
		setDraft(list.items);
		setReordering(true);
	};
	if (controls) controls.current = { view, toggleView, startReorder };
	const saveReorder = async () => {
		if (!dirty || saving || !requireOnline()) return;
		setSaving(true);
		const ok = await reorderItems(listId, draft);
		setSaving(false);
		if (ok) setReordering(false);
		else Alert.alert("Couldn't save the order", "Check your connection and try again.");
	};
	const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
		setDraft((d) => moveElement(d, from, to));
	};

	const previewActions: ShowDrawerAction[] = previewItem
		? [
				{
					key: "add",
					label: "Add to another list",
					hint: "Keep it here too",
					icon: "bookmark-outline",
					onPress: () => {
						const item = previewItem;
						setPreviewItem(null);
						afterModalClose(() => setListTarget(item));
					},
				},
				{
					key: "remove",
					label: `Remove from ${list.name}`,
					hint: "Only from this list",
					icon: "trash-outline",
					destructive: true,
					onPress: () => {
						const item = previewItem;
						setPreviewItem(null);
						afterModalClose(() => setRemoveTarget(item));
					},
				},
			]
		: [];

	const page = (
		<>
			{beside ? (
				<View style={{ height: top + 8 }} />
			) : (
				<View style={[styles.topBar, { paddingTop: top + 8 }]}>
					<CircleBackButton tone={CircleButtonTone.SURFACE_LIGHT} onPress={goBack} />
					<Text allowFontScaling={false} style={styles.title} numberOfLines={1}>
						{list.name}
					</Text>
					{/* Rename / share / delete behind one ⋮, as on the Lists page */}
					<TouchableOpacity
						onPress={() => setMenuOpen(true)}
						hitSlop={8}
						accessibilityLabel="List options"
					>
						<Ionicons name="ellipsis-vertical" size={24} color={colors.text} />
					</TouchableOpacity>
				</View>
			)}

			{reordering ? (
				<View style={styles.subBar}>
					<Text style={[styles.count, styles.countGrow]}>Press and hold a title, then drag it</Text>
					<TouchableOpacity
						onPress={() => setReordering(false)}
						hitSlop={8}
						accessibilityLabel="Cancel reordering"
					>
						<Ionicons name="close" size={26} color={colors.text} />
					</TouchableOpacity>
					<TouchableOpacity
						onPress={saveReorder}
						disabled={!dirty || saving}
						hitSlop={8}
						accessibilityLabel="Save order"
					>
						<HiCheck size={28} color={dirty ? colors.accent : colors.textMuted} />
					</TouchableOpacity>
				</View>
			) : beside ? null : (
				<View style={styles.subBar}>
					<Text style={[styles.count, styles.countGrow]} numberOfLines={1}>
						{titleCount(list.items.length)} · long-press for options
					</Text>
					{list.items.length > 1 && (
						<TouchableOpacity
							onPress={startReorder}
							hitSlop={8}
							accessibilityLabel="Reorder titles"
						>
							<Ionicons name="swap-vertical" size={24} color={colors.text} />
						</TouchableOpacity>
					)}
					<TouchableOpacity
						onPress={toggleView}
						hitSlop={8}
						accessibilityLabel={view === CustomListView.GRID ? "Show as list" : "Show as grid"}
					>
						<Ionicons
							name={view === CustomListView.GRID ? "list" : "grid"}
							size={22}
							color={colors.text}
						/>
					</TouchableOpacity>
				</View>
			)}

			{list.items.length === 0 ? (
				// Anywhere in the empty area goes to Search (where the bookmark adds titles)
				<TouchableOpacity
					style={styles.empty}
					onPress={goSearch}
					activeOpacity={0.9}
					accessibilityRole="button"
					accessibilityLabel="List is empty. Go to Search"
				>
					<Image
						source={EMPTY_ART}
						style={{ width: emptyArtWidth, height: emptyArtWidth / EMPTY_ART_RATIO }}
						contentFit="contain"
					/>
					<Text style={styles.emptyText}>
						Zero items... I haven't felt this empty since my last fight.
					</Text>
				</TouchableOpacity>
			) : reordering ? (
				<DragLiftProvider value={lift}>
					<ReorderableList
						data={draft}
						panGesture={panGesture}
						cellAnimations={LIFT_CELL_ANIMATIONS}
						onDragStart={onDragStart}
						onIndexChange={onIndexChange}
						onDragEnd={onDrop}
						// The library also asks about the slot just past the end while a drag settles: no item there
						keyExtractor={(item, index) =>
							item ? `${item.mediaType}_${item.tmdbId}` : `slot_${index}`
						}
						onReorder={onReorder}
						renderItem={({ item, index }) =>
							item ? <ReorderRow item={item} index={index} /> : null
						}
						contentContainerStyle={styles.reorderContent}
					/>
				</DragLiftProvider>
			) : (
				// Cards fade out under the header instead of being cut at its edge (the Lists page's topFade)
				<View style={styles.listArea}>
					{view === CustomListView.GRID ? (
						<FlatList
							key={`grid${columns}`}
							// A short last row is filled up with spacer cells: its cards are flex: 1 and would
							// stretch across the empty columns
							data={padRow(list.items, columns)}
							keyExtractor={(item, index) =>
								item ? `${item.mediaType}_${item.tmdbId}` : `spacer_${index}`
							}
							numColumns={columns}
							columnWrapperStyle={searchStyles.row}
							contentContainerStyle={[searchStyles.grid, styles.gridContent]}
							renderItem={({ item }) =>
								item ? (
									<ListGridCard
										item={item}
										tracked={actions.trackedIds.has(item.tmdbId)}
										adding={actions.addingIds.has(item.tmdbId)}
										onPress={openTitle}
										onLongPress={setPreviewItem}
										onAdd={actions.handleAddToWatchlist}
										onRemove={actions.handleRemoveFromWatchlist}
									/>
								) : (
									<View style={styles.gridSpacer} />
								)
							}
						/>
					) : (
						<FlatList
							key="list"
							data={list.items}
							keyExtractor={(item) => `${item.mediaType}_${item.tmdbId}`}
							contentContainerStyle={styles.listContent}
							renderItem={({ item }) => (
								<ListRow
									item={item}
									onPress={() => openTitle(item)}
									onLongPress={() => setPreviewItem(item)}
									tracked={actions.trackedIds.has(item.tmdbId)}
									adding={actions.addingIds.has(item.tmdbId)}
									onAddToWatchlist={actions.handleAddToWatchlist}
								/>
							)}
						/>
					)}
					<LinearGradient colors={topFade()} style={styles.topFade} pointerEvents="none" />
				</View>
			)}

			{/* The same list menu as on the Lists page */}
			<ListMenuSheet
				list={menuOpen ? list : null}
				// Another popup only once the sheet's own modal is gone (iOS can't stack them mid-dismiss)
				onRename={() =>
					afterModalClose(() => {
						setRenameError(null);
						setRenaming(true);
					})
				}
				onShare={(target) =>
					shareListsExport([target]).catch((e: Error) => Alert.alert("Export failed", e.message))
				}
				onDelete={() => afterModalClose(() => setConfirmDelete(true))}
				onClose={() => setMenuOpen(false)}
			/>

			<ListItemPreview
				item={previewItem}
				actions={previewActions}
				onGoToShow={(item) => {
					setPreviewItem(null);
					openTitle(item);
				}}
				onClose={() => setPreviewItem(null)}
			/>

			<AddToListSheet
				entry={
					listTarget
						? {
								tmdbId: listTarget.tmdbId,
								mediaType: listTarget.mediaType,
								title: listTarget.title,
								posterPath: listTarget.posterPath,
							}
						: null
				}
				onClose={() => setListTarget(null)}
			/>

			<SearchModals
				movieModal={actions.movieModal}
				onMovieModalClose={() => actions.setMovieModal(null)}
				onMovieAddOnly={actions.handleMovieAddOnly}
				onMovieAddAndWatch={actions.handleMovieAddAndWatch}
				removeModal={actions.removeModal}
				removeError={actions.removeError}
				watchedBlock={actions.watchedBlock}
				onGoToShow={(show) => {
					actions.setWatchedBlock(null);
					openTitle({
						tmdbId: show.id,
						mediaType: show.media_type ?? MediaType.TV,
					} as CustomListItem);
				}}
				onWatchedBlockClose={() => actions.setWatchedBlock(null)}
				removing={actions.removing}
				onConfirmRemove={actions.handleConfirmRemove}
				onRemoveModalClose={() => {
					actions.setRemoveModal(null);
					actions.setRemoveError(null);
				}}
				unreleasedModal={actions.unreleasedModal}
				onUnreleasedClose={() => actions.setUnreleasedModal(null)}
				resumeModal={actions.resumeModal}
				onResumeFromWhere={actions.handleResumeFromWhere}
				onStartFresh={actions.handleStartFresh}
				onResumeModalClose={() => actions.setResumeModal(null)}
				addFailure={actions.addFailure}
				onRetryAdd={actions.retryAdd}
				onAddFailureClose={actions.dismissAddFailure}
			/>

			<ListNameModal
				visible={renaming}
				title="Rename List"
				initialName={list.name}
				error={renameError}
				onSubmit={handleRename}
				onClose={() => setRenaming(false)}
			/>

			<ConfirmModal
				visible={confirmDelete}
				title="Delete List?"
				hint={`"${list.name}" will be deleted. The shows and movies in it aren't affected — your watchlist and history stay as they are.`}
				confirmLabel="Delete"
				onConfirm={() => {
					if (!requireOnline()) return;
					setConfirmDelete(false);
					deleteList(listId);
				}}
				onClose={() => setConfirmDelete(false)}
			/>

			<ConfirmModal
				visible={!!removeTarget}
				title="Remove From List?"
				hint={`Remove "${removeTarget?.title ?? ""}" from "${list.name}"? It stays in your watchlist if it's there.`}
				confirmLabel="Remove"
				onConfirm={() => {
					if (!requireOnline()) return;
					if (removeTarget) removeFromList(listId, removeTarget.tmdbId, removeTarget.mediaType);
					setRemoveTarget(null);
				}}
				onClose={() => setRemoveTarget(null)}
			/>
		</>
	);
	if (beside) return <View style={styles.container}>{page}</View>;
	return (
		<SwipeBackView onBack={goBack} disabled={reordering} {...swipeBack} style={styles.container}>
			{page}
		</SwipeBackView>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background },
	topBar: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		paddingHorizontal: spacing.lg,
		paddingBottom: spacing.md,
		backgroundColor: colors.background,
	},
	title: { flex: 1, fontSize: 20, fontWeight: "700", color: colors.text },
	subBar: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.lg,
		paddingHorizontal: spacing.lg,
		paddingBottom: spacing.md,
	},
	count: { ...typography.caption },
	countGrow: { flex: 1 },
	// Search's grid padding (16) plus its row padding (8) read wider here than on the Search page,
	// whose list drops the row's: 4 + the row's 8 = the same 12 side margin
	listArea: { flex: 1 },
	// Empty cell completing an odd last row (the card is flex: 1)
	gridSpacer: { flex: 1 },
	topFade: { position: "absolute", top: 0, left: 0, right: 0, height: FADE_HEIGHT },
	// Top: the fade's height, so the first card rests clear of it and only fades once scrolled
	gridContent: {
		paddingHorizontal: spacing.xs,
		paddingTop: FADE_HEIGHT,
		paddingBottom: spacing.xxl * 2,
	},
	listContent: {
		paddingHorizontal: spacing.lg,
		paddingTop: FADE_HEIGHT,
		paddingBottom: spacing.xxl * 2,
	},
	reorderContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2 },
	empty: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.xxl,
		paddingBottom: 120,
		gap: spacing.md,
	},
	emptyText: {
		...typography.body,
		color: colors.textSecondary,
		fontStyle: "italic",
		textAlign: "center",
	},
}));
