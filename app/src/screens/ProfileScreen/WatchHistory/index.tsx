import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ActivityIndicator, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LegendList } from "@legendapp/list/react-native";
import { LinearGradient } from "expo-linear-gradient";
import SlidingTabs from "../../../components/SlidingTabs";
import CircleButton, { CircleBackButton } from "../../../components/CircleButton";
import Icon from "../../../components/Icon";
import { styles as searchStyles } from "../../SearchScreen/styles";
import { slideOffAndBack } from "../../../components/SwipeBackView";
import { useWatchHistory, useCustomLists, useCustomListView } from "../../../hooks";
import { useAuthStore } from "../../../stores";
import AddToListSheet from "../../../components/modals/AddToListSheet";
import { getCachedCatalogShow } from "../../../hooks/useWatchlist";
import { titleListCount } from "../../../utils";
import {
	useHistoryFacetIndex,
	useHistoryFacetOptions,
	useHistorySort,
} from "../../../hooks/useWatchHistory";
import { hasFacets, NO_FACETS } from "../../../utils/historyView";
import type { HistoryFacets } from "../../../types";
import {
	CacheKey,
	CircleButtonTone,
	CustomListView,
	HistoryFilter,
	HistorySort,
	MediaType,
	Route,
	IconName,
} from "../../../enums";
import type { ProfileStackParamList } from "../../../types";
import type { HistoryCard } from "../../../utils";
import SortFab, { SORT_FAB_CLEARANCE } from "../../../components/SortFab";
import HistoryViewSheet from "./HistoryViewSheet";
import { useWide } from "../../../hooks/useLayout";
import { colors, spacing } from "../../../theme";
import HistoryCardView from "./HistoryCardView";
import HistoryGridCard from "./HistoryGridCard";
import HistoryCardSkeleton from "./HistoryCardSkeleton";
import HistoryEmpty from "./HistoryEmpty";
import { styles } from "./styles";

type Nav = NativeStackNavigationProp<ProfileStackParamList>;

const TABS = [
	{ key: MediaType.TV, label: "TV Shows" },
	{ key: MediaType.MOVIE, label: "Movies" },
];
const SKELETONS = [0, 1, 2];
/** Grid view: posters two across, like a list's own grid */
const GRID_COLUMNS = 2;
/** Side by side pages: twice as many across, in both views */
const WIDE_GRID_COLUMNS = 4;
const WIDE_LIST_COLUMNS = 2;
const LIST_GAP = spacing.md;
// The columns' gaps are each cell's own padding (Cell): the list's columnGap also widens it past its margins
const WIDE_GRID_GAP = 8;
const WIDE_GRID_GAPS = { rowGap: 4 };
/** Search's grid spacing (its row gap / margin) */
const GRID_GAPS = { columnGap: 8, rowGap: 4 };
// Tab pager — same feel as Home's Watch List / Upcoming swipe
const SLIDE_MS = 250;
const START_PX = 25;
const TURN_SHARE = 0.3;
const FLICK_VELOCITY = 500;

/** One of several columns: half the gap on each side */
function Cell({ gap, children }: Readonly<{ gap: number; children: React.ReactNode }>) {
	return <View style={{ flex: 1, paddingHorizontal: gap / 2 }}>{children}</View>;
}

/** One tab's list — mounted once its page is first shown, so an unseen tab doesn't fetch */
function HistoryList({
	mediaType,
	sort,
	filters,
	facets,
	view,
	bottomInset,
}: {
	mediaType: MediaType;
	sort: HistorySort;
	filters: ReadonlySet<HistoryFilter>;
	facets: HistoryFacets;
	view: CustomListView;
	/** Room for the floating sort/filter button */
	bottomInset: number;
}) {
	const navigation = useNavigation<Nav>();
	const wide = useWide();
	const { width } = useWindowDimensions();
	const gridColumns = wide ? WIDE_GRID_COLUMNS : GRID_COLUMNS;
	const listColumns = wide ? WIDE_LIST_COLUMNS : 1;
	const cardW = (width - spacing.lg * 2 - LIST_GAP * (listColumns - 1)) / listColumns;
	// Sort / filters run in the Firestore query — still 20 a page
	const { cards, loading, loadingMore, hasMore, error, loadMore } = useWatchHistory(
		mediaType,
		sort,
		filters,
		facets,
	);

	// Add to List: the title the sheet is open for, and how many lists hold each card's title —
	// embedded in the card data (the list doesn't re-render a row on an outside change)
	const user = useAuthStore((s) => s.user);
	const { lists } = useCustomLists(user?.uid);
	const [listTarget, setListTarget] = useState<HistoryCard | null>(null);
	const data = useMemo(
		() => cards.map((c) => ({ ...c, listCount: titleListCount(lists, c.tmdbId, c.mediaType) })),
		[cards, lists],
	);

	const renderItem = useCallback(
		({ item }: { item: HistoryCard & { listCount?: number } }) =>
			// Title / art not here yet → skeleton until both the row and its show are
			item.ready ? (
				<HistoryCardView
					card={item}
					width={cardW}
					onAddToList={() => setListTarget(item)}
					onPress={() =>
						navigation.navigate(Route.SHOW_DETAIL, {
							tmdbId: item.tmdbId,
							mediaType: item.mediaType,
						})
					}
				/>
			) : (
				<HistoryCardSkeleton />
			),
		[navigation, cardW],
	);

	const renderGridItem = useCallback(
		({ item }: { item: HistoryCard & { listCount?: number } }) =>
			item.ready ? (
				<HistoryGridCard
					card={item}
					onAddToList={() => setListTarget(item)}
					onPress={() =>
						navigation.navigate(Route.SHOW_DETAIL, {
							tmdbId: item.tmdbId,
							mediaType: item.mediaType,
						})
					}
				/>
			) : (
				<View style={searchStyles.card} />
			),
		[navigation],
	);

	if (loading) {
		return (
			<View style={[styles.list, wide && styles.pages]}>
				{(wide ? [SKELETONS, SKELETONS] : [SKELETONS]).map((column, c) => (
					<View key={c} style={wide && [styles.skeletonColumn, c > 0 && { marginLeft: LIST_GAP }]}>
						{column.map((i) => (
							<View key={i} style={i > 0 ? { marginTop: 16 } : undefined}>
								<HistoryCardSkeleton />
							</View>
						))}
					</View>
				))}
			</View>
		);
	}

	if (cards.length === 0) {
		if (error) return <Text style={styles.empty}>{error}</Text>;
		return <HistoryEmpty mediaType={mediaType} filtered={filters.size > 0 || hasFacets(facets)} />;
	}

	return (
		<>
			{view === CustomListView.GRID ? (
				<LegendList
					key={`grid${gridColumns}`}
					data={data}
					keyExtractor={(c) => c.id}
					renderItem={
						wide
							? (info) => <Cell gap={WIDE_GRID_GAP}>{renderGridItem(info)}</Cell>
							: renderGridItem
					}
					numColumns={gridColumns}
					columnWrapperStyle={wide ? WIDE_GRID_GAPS : GRID_GAPS}
					estimatedItemSize={300}
					contentContainerStyle={[
						styles.grid,
						wide && { paddingHorizontal: spacing.lg - WIDE_GRID_GAP / 2 },
						{ paddingBottom: bottomInset },
					]}
					onEndReached={hasMore ? loadMore : undefined}
					onEndReachedThreshold={0.6}
					recycleItems
					ListFooterComponent={
						<View style={styles.footer}>
							{loadingMore && <ActivityIndicator color={colors.primary} />}
						</View>
					}
				/>
			) : (
				<LegendList
					key={`list${listColumns}`}
					numColumns={listColumns}
					data={data}
					keyExtractor={(c) => c.id}
					renderItem={wide ? (info) => <Cell gap={LIST_GAP}>{renderItem(info)}</Cell> : renderItem}
					estimatedItemSize={210}
					contentContainerStyle={[
						styles.list,
						wide && { paddingHorizontal: spacing.lg - LIST_GAP / 2 },
						{ paddingBottom: bottomInset },
					]}
					ItemSeparatorComponent={() => <View style={styles.separator} />}
					onEndReached={hasMore ? loadMore : undefined}
					onEndReachedThreshold={0.6}
					recycleItems
					ListFooterComponent={
						<View style={styles.footer}>
							{loadingMore && <ActivityIndicator color={colors.primary} />}
						</View>
					}
				/>
			)}
			<AddToListSheet
				entry={
					listTarget
						? {
								tmdbId: listTarget.tmdbId,
								mediaType: listTarget.mediaType,
								title: listTarget.title,
								posterPath:
									getCachedCatalogShow(listTarget.tmdbId, listTarget.mediaType)?.posterPath ?? null,
							}
						: null
				}
				onClose={() => setListTarget(null)}
			/>
		</>
	);
}

/** Watch History: TV Shows | Movies, most recently watched first (no tab bar) */
export default function WatchHistoryScreen() {
	const navigation = useNavigation<Nav>();
	const { top, bottom } = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const [tab, setTab] = useState<MediaType>(MediaType.TV);
	// A page's list mounts the first time it's shown (or dragged into view)
	const [visited, setVisited] = useState<Set<MediaType>>(() => new Set([MediaType.TV]));
	// Sort is remembered (cache); filters only last while this page is open
	const [sort, setSort] = useHistorySort();
	const [filters, setFilters] = useState<Set<HistoryFilter>>(() => new Set());
	const [sheetOpen, setSheetOpen] = useState(false);
	// Genre / Keyword filters: both tabs, also only while this page is open
	const [facets, setFacets] = useState<HistoryFacets>(NO_FACETS);
	const facetOptions = useHistoryFacetOptions(tab, sheetOpen);
	const facetIndex = useHistoryFacetIndex(tab, sheetOpen);
	const toggleFacet = (key: keyof HistoryFacets, value: string) =>
		setFacets((prev) => {
			const next = new Set(prev[key]);
			if (next.has(value)) next.delete(value);
			else next.add(value);
			return { ...prev, [key]: next };
		});
	// A regional genre (k drama → Korea + Drama): all turned on, never toggled off by it
	const applyRegion = (countries: string[], genres: string[]) =>
		setFacets((prev) => ({
			...prev,
			countries: new Set([...prev.countries, ...countries]),
			genres: new Set([...prev.genres, ...genres]),
		}));
	// Grid / List, remembered (List: the cards this page always had)
	const [view, setView] = useCustomListView(CacheKey.HISTORY_VIEW, CustomListView.LIST);
	const isMovieTab = tab === MediaType.MOVIE;
	const NO_FILTERS = useMemo(() => new Set<HistoryFilter>(), []);
	const tabFilters = (mt: MediaType) => (mt === MediaType.MOVIE ? NO_FILTERS : filters);
	const customised =
		sort !== HistorySort.LAST_WATCHED || tabFilters(tab).size > 0 || hasFacets(facets);
	const toggleFilter = (f: HistoryFilter) =>
		setFilters((prev) => {
			const next = new Set(prev);
			if (next.has(f)) next.delete(f);
			else next.add(f);
			return next;
		});
	const fabBottom = bottom + 20;
	const mountPage = useCallback((key: MediaType) => {
		setVisited((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
	}, []);
	const showPage = useCallback(
		(key: MediaType) => {
			setTab(key);
			mountPage(key);
		},
		[mountPage],
	);
	const goBack = useCallback(() => navigation.goBack(), [navigation]);

	// Swipe pager (Home's pattern): row position in px (0 = TV Shows, width = Movies) follows
	// the finger; on TV Shows a rightward drag is a back swipe instead
	const index = TABS.findIndex((t) => t.key === tab);
	const pos = useSharedValue(index * width);
	const pull = useSharedValue(0);
	const dragging = useSharedValue(false);
	// Where the row is sliding to — the `tab` re-render after a swipe doesn't restart the slide
	const settle = useSharedValue(index * width);
	// translationX at activation — the pan only starts after START_PX, without this the row jumps
	const grab = useSharedValue(0);
	const placedW = useRef(width);
	useEffect(() => {
		const to = index * width;
		// Folded, unfolded or turned: straight to its new place
		if (placedW.current !== width) {
			placedW.current = width;
			settle.value = to;
			pos.value = to;
			return;
		}
		if (dragging.value || settle.value === to) return;
		settle.value = to;
		pos.value = withTiming(to, { duration: SLIDE_MS });
	}, [index, width, pos, dragging, settle]);

	const goTo = useCallback(
		(key: MediaType) => {
			const i = TABS.findIndex((t) => t.key === key);
			settle.value = i * width;
			pos.value = withTiming(i * width, { duration: SLIDE_MS });
			showPage(key);
		},
		[pos, settle, width, showPage],
	);

	const pan = useMemo(
		() =>
			Gesture.Pan()
				// TV Shows: both ways (left → Movies, right → back); Movies: right → TV Shows
				.activeOffsetX(index === 0 ? [-START_PX, START_PX] : START_PX)
				.failOffsetY([-15, 15])
				.onStart((e) => {
					"worklet";
					dragging.value = true;
					grab.value = e.translationX;
					// Movies slides in under the finger — mount it now if it hasn't been shown
					if (index === 0 && e.translationX < 0) runOnJS(mountPage)(TABS[1].key);
				})
				.onUpdate((e) => {
					"worklet";
					const dx = e.translationX - grab.value;
					if (index === 0 && dx > 0) {
						pos.value = 0;
						// The page follows the finger, Profile showing underneath (transparent modal route)
						pull.value = dx;
						return;
					}
					pull.value = 0;
					pos.value = Math.min(width, Math.max(0, index * width - dx));
				})
				.onEnd((e) => {
					"worklet";
					dragging.value = false;
					const dx = e.translationX - grab.value;
					if (index === 0 && dx > 0 && (dx > width * TURN_SHARE || e.velocityX > FLICK_VELOCITY)) {
						slideOffAndBack(pull, width, goBack);
						return;
					}
					pull.value = withTiming(0, { duration: SLIDE_MS });
					let next = index;
					if (index === 0 && (dx < -width * TURN_SHARE || e.velocityX < -FLICK_VELOCITY)) next = 1;
					if (index === 1 && (dx > width * TURN_SHARE || e.velocityX > FLICK_VELOCITY)) next = 0;
					settle.value = next * width;
					pos.value = withTiming(next * width, { duration: SLIDE_MS });
					if (next !== index) runOnJS(showPage)(TABS[next].key);
				}),
		[index, width, pos, pull, dragging, settle, grab, mountPage, showPage, goBack],
	);
	const pages = useAnimatedStyle(() => ({ transform: [{ translateX: -pos.value }] }));
	const pulled = useAnimatedStyle(() => ({ transform: [{ translateX: pull.value }] }));

	return (
		<Animated.View style={[styles.container, pulled]}>
			<View style={[styles.topBar, { paddingTop: top + 8 }]}>
				<View style={styles.titleRow}>
					<CircleBackButton tone={CircleButtonTone.SURFACE_LIGHT} onPress={goBack} />
					<Text allowFontScaling={false} style={styles.title}>
						Hall of Shame
					</Text>
					{/* Same size as the back button, so the title stays centred on the bar */}
					<CircleButton
						tone={CircleButtonTone.SURFACE_LIGHT}
						onPress={() =>
							setView(view === CustomListView.GRID ? CustomListView.LIST : CustomListView.GRID)
						}
						accessibilityLabel={view === CustomListView.GRID ? "Show as list" : "Show as grid"}
					>
						<Icon
							name={view === CustomListView.GRID ? IconName.LIST : IconName.GRID}
							size={20}
							color={colors.text}
						/>
					</CircleButton>
				</View>
				<SlidingTabs
					tabs={TABS}
					activeKey={tab}
					onTabPress={(key) => goTo(key as MediaType)}
					style={styles.tabs}
				/>
			</View>
			<View style={styles.listArea}>
				<GestureDetector gesture={pan}>
					<View style={styles.pagerClip}>
						<Animated.View style={[styles.pages, { width: width * TABS.length }, pages]}>
							{TABS.map((t) => (
								<View key={t.key} style={{ width }}>
									{visited.has(t.key) && (
										<HistoryList
											mediaType={t.key}
											sort={sort}
											filters={tabFilters(t.key)}
											facets={facets}
											view={view}
											bottomInset={fabBottom + SORT_FAB_CLEARANCE}
										/>
									)}
								</View>
							))}
						</Animated.View>
					</View>
				</GestureDetector>
				{/* Sort / filter */}
				<SortFab
					bottom={fabBottom}
					onPress={() => setSheetOpen(true)}
					customised={customised}
					accessibilityLabel="Sort and filter"
				/>
				{/* Cards fade out under the bar instead of being cut off */}
				<LinearGradient
					colors={[colors.background, `${colors.background}00`]}
					style={styles.topFade}
					pointerEvents="none"
				/>
			</View>
			<HistoryViewSheet
				visible={sheetOpen}
				onClose={() => setSheetOpen(false)}
				isMovie={isMovieTab}
				sort={sort}
				// Stays open like the filters under it — the segment's slide is the feedback, and a
				// sort is often followed by a filter
				onSort={setSort}
				filters={tabFilters(tab)}
				onToggleFilter={toggleFilter}
				onClearFilters={() => {
					setFilters(new Set());
					setFacets(NO_FACETS);
				}}
				facets={facets}
				facetOptions={facetOptions}
				onToggleGenre={(g) => toggleFacet("genres", g)}
				onToggleKeyword={(k) => toggleFacet("keywords", k)}
				onToggleCountry={(c) => toggleFacet("countries", c)}
				onToggleStudio={(st) => toggleFacet("studios", st)}
				onApplyRegion={applyRegion}
				facetIndex={facetIndex}
			/>
		</Animated.View>
	);
}
