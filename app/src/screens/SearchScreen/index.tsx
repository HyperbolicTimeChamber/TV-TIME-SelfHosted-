import { useState, useCallback, useRef, useMemo } from "react";
import { View, Text, TouchableOpacity, useWindowDimensions, Keyboard } from "react-native";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import Animated, {
	useAnimatedReaction,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../../components/Icon";
import SlidingTabs from "../../components/SlidingTabs";
import NotFoundArt, {
	NO_RESULTS_ART,
	NO_RESULTS_RATIO,
	useArtHeight,
} from "../../components/NotFoundArt";

import { AnimatedLegendList } from "@legendapp/list/reanimated";
import { useFocusEffect, useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
	useSearch,
	useTrending,
	useUpcomingReleases,
	useCustomLists,
	useCustomListView,
} from "../../hooks";
import { useWide } from "../../hooks/useLayout";
import { useAuthStore, useUiStore } from "../../stores";
import { AddToListSheet } from "../../components";
import { listedTitleKeys, listItemKey, searchMediaType, entryFromSearchResult } from "../../utils";
import { colors, spacing } from "../../theme";
import { useMediaFilterStore } from "../../stores/mediaFilterStore";
import { TMDBShow, SearchStackParamList, MediaType, MediaFilter, Route } from "../../types";
import {
	CacheKey,
	CustomListView,
	IconName,
	SearchItemType,
	SearchTab,
	UPCOMING_EMPTY_TEXT,
} from "../../enums";
import { groupReleases, releaseBadge, type ReleaseBadge } from "../../utils/upcomingReleases";
import DiscoverSwitch from "./DiscoverSwitch";
import ReleaseHeading from "./ReleaseHeading";
import SwipeBackView, { useSwipeBackPop } from "../../components/SwipeBackView";
import { useSearchActions } from "./useSearchActions";
import SearchCard from "./SearchCard";
import SearchSkeleton from "./SearchSkeleton";
import ErrorState from "../../components/ErrorState";
import { describeSearchError } from "../../utils";
import { searchModalProps } from "./searchModalProps";
import SearchModals from "./SearchModals";
import { CLEAR_ICON_SIZE, ROW_HEIGHT, styles } from "./styles";

/** Placeholder cards while results load (enough to fill the screen) / under the list while
 *  more batches are to come (one row) */
const LOADING_CARDS = 6;
const COLUMNS = 2;
/** Empty results: text to the character under it */
const ART_GAP = 24;
/** Side by side pages: the grid runs across both */
const WIDE_COLUMNS = 4;
const WIDE_LIST_COLUMNS = 2;
const HEADER_SNAP_MS = 180;

type SearchItem = TMDBShow & {
	_tracked: boolean;
	_adding: boolean;
	_listed: boolean;
	_skeleton?: boolean;
	/** Upcoming: the day it comes out, and how the card says it */
	releaseOn?: string;
	_release?: ReleaseBadge;
	/** Upcoming: a section's heading row instead of a card */
	_heading?: { key: string; title: string; range: string };
};

const keyExtractor = (item: SearchItem) => {
	if (item._skeleton) return `skeleton_${item.id}`;
	if (item._heading) return `heading_${item._heading.key}`;
	// Apart from Trending's: a title in both has another card (and size) in each
	return `${item._release ? "up_" : ""}${item.media_type || "x"}_${item.id}`;
};
const getItemType = (item: SearchItem) =>
	item._heading ? SearchItemType.HEADING : SearchItemType.CARD;
/** Headings take the whole row of the grid */
const overrideItemLayout = (
	layout: { span?: number },
	item: SearchItem,
	_index: number,
	maxColumns: number,
) => {
	if (item._heading) layout.span = maxColumns;
};

/** Placeholder list items: drawn as SearchSkeleton cards, in the same grid as the results */
const skeletonItems = (count: number): SearchItem[] =>
	Array.from({ length: count }, (_, id) => ({
		id,
		_skeleton: true,
		_tracked: false,
		_adding: false,
	})) as SearchItem[];
const LOADING_ITEMS = skeletonItems(LOADING_CARDS);
const WIDE_LOADING_ITEMS = skeletonItems(LOADING_CARDS * 2);
/** Under the list while more is to come, by how many cards the last row has: fills it, then one full row (list view: two) */
const moreItems = (columns: number) =>
	Array.from({ length: columns }, (_, inLastRow) =>
		skeletonItems(columns + ((columns - inLastRow) % columns)),
	);
const MORE_ITEMS: Record<number, SearchItem[][]> = {
	1: [skeletonItems(2)],
	[COLUMNS]: moreItems(COLUMNS),
	[WIDE_COLUMNS]: moreItems(WIDE_COLUMNS),
};

type NavProp = NativeStackNavigationProp<SearchStackParamList, Route.SEARCH_MAIN>;

const FILTER_TABS = [
	{ key: MediaFilter.ALL, label: "All" },
	{ key: MediaFilter.TV, label: "TV" },
	{ key: MediaFilter.MOVIE, label: "Movies" },
];

export default function SearchScreen() {
	const { top } = useSafeAreaInsets();
	const navigation = useNavigation<NavProp>();
	const route =
		useRoute<RouteProp<SearchStackParamList, Route.SEARCH_MAIN | Route.SEARCH_RESULTS>>();
	const submittedQuery = (route.params as any)?.query || "";
	const [mediaFilter, setMediaFilter] = useState<MediaFilter>(MediaFilter.ALL);
	// Grid / List, remembered across launches (Trending and results share it)
	const [view, setView] = useCustomListView(CacheKey.SEARCH_VIEW, CustomListView.GRID);
	const isGrid = view === CustomListView.GRID;
	const listRef = useRef<any>(null);
	// Custom lists: which results are already in one, and the title the "Add to List" sheet is open for
	const user = useAuthStore((s) => s.user);
	const { lists } = useCustomLists(user?.uid);
	const listedKeys = useMemo(() => listedTitleKeys(lists), [lists]);
	const [listTarget, setListTarget] = useState<TMDBShow | null>(null);
	const listEntry = useMemo(
		() => (listTarget ? entryFromSearchResult(listTarget) : null),
		[listTarget],
	);
	// No-results art sits at the visible bottom; the message stays above it
	const [artOverhang, setArtOverhang] = useState(0);

	// Collapsing header ("diffClamp"): the header floats over the list's top padding and follows
	// every scroll delta on the UI thread — translateY = clamp(prev - dy, -h, 0) — then snaps
	// fully shown/hidden when the scroll settles. No JS work or React state per frame.
	const [headerH, setHeaderH] = useState(0);
	const headerHeight = useSharedValue(0);
	const headerY = useSharedValue(0);

	const scrollY = useSharedValue(0);
	// Stable object — AnimatedLegendList re-subscribes when it changes
	const listSharedValues = useMemo(() => ({ scrollOffset: scrollY }), [scrollY]);

	useAnimatedReaction(
		() => scrollY.value,
		(y, prev) => {
			if (prev === null) return;
			const h = headerHeight.value;
			// Ignore the top overscroll bounce (negative offsets)
			const dy = Math.max(y, 0) - Math.max(prev, 0);
			// dy 0 would still cancel a running snap animation
			if (!h || dy === 0) return;
			headerY.value = Math.min(0, Math.max(-h, headerY.value - dy));
		},
	);

	const headerStyle = useAnimatedStyle(() => ({
		transform: [{ translateY: headerY.value }],
	}));

	const onHeaderLayout = useCallback(
		(e: LayoutChangeEvent) => {
			const h = e.nativeEvent.layout.height;
			headerHeight.value = h;
			setHeaderH(h);
		},
		[headerHeight],
	);

	// Scroll settled: finish a half-hidden header. Only hide when the list is scrolled past the
	// header, or its top padding would show as an empty band.
	const snapHeader = useCallback(() => {
		const h = headerHeight.value;
		const y = headerY.value;
		if (!h || y === 0 || y === -h) return;
		const hide = y < -h / 2 && scrollY.value >= h;
		headerY.value = withTiming(hide ? -h : 0, { duration: HEADER_SNAP_MS });
	}, [headerHeight, headerY, scrollY]);

	// A fling's momentum keeps moving the header — snap when it ends instead
	const onScrollEndDrag = useCallback(
		(e: NativeSyntheticEvent<NativeScrollEvent>) => {
			if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) snapHeader();
		},
		[snapHeader],
	);

	// goBack, not navigate(SEARCH_MAIN): the stack is only [SEARCH_MAIN, SEARCH_RESULTS], so
	// both land on Trending, but a NAVIGATE action is resolved into a pop by the navigator and
	// react-native-screens animates that differently from a plain GO_BACK
	// goBack, not navigate(SEARCH_MAIN). The stack is only [SEARCH_MAIN, SEARCH_RESULTS] so both
	// land on Trending, but a NAVIGATE action is resolved into a pop by the navigator and
	// react-native-screens runs a second transition for it: measured on a Pixel 9 Pro, the
	// screen settled and then changed again 215ms later. GO_BACK is the single transition.
	const backToMain = useCallback(() => {
		if (navigation.canGoBack()) navigation.goBack();
		else navigation.navigate(Route.SEARCH_MAIN);
	}, [navigation]);
	const swipeBack = useSwipeBackPop(navigation);
	// Opened from a Home list's "Add" button: on the tab of the type picked there
	useFocusEffect(
		useCallback(() => {
			const { searchRequest, requestSearch } = useMediaFilterStore.getState();
			if (!searchRequest) return;
			setMediaFilter(searchRequest);
			requestSearch(null);
		}, []),
	);
	// The input screen is replaced by this one while its keyboard is up; on Android the replace can
	// leave the keyboard showing over the results, so close it once the results page is in front
	// Once on focus and again when the screen transition ends: a dismiss that lands mid-replace is
	// lost on some runs (keyboard stayed up over the results)
	useFocusEffect(
		useCallback(() => {
			if (!submittedQuery) return;
			Keyboard.dismiss();
			return navigation.addListener("transitionEnd", () => Keyboard.dismiss());
		}, [submittedQuery, navigation]),
	);

	// The input opens over this page, so backing out of it returns here, whatever was typed. A new
	// search replaces these results (SearchInputScreen): only ever one results page above Trending
	const openSearchInput = useCallback(() => {
		navigation.push(Route.SEARCH_INPUT, { currentQuery: submittedQuery || undefined });
	}, [navigation, submittedQuery]);
	// ✕ on a results page: the suggestions page opens empty, over these results like openSearchInput
	const clearSearch = useCallback(() => {
		navigation.push(Route.SEARCH_INPUT, { currentQuery: undefined });
	}, [navigation]);

	const actions = useSearchActions();
	const { trackedIds, addingIds, handleAddToWatchlist, handleRemoveFromWatchlist } = actions;

	const {
		data: searchData,
		isLoading: searchLoading,
		error: searchError,
		refetch: retrySearch,
		fetchNextPage,
		hasNextPage,
	} = useSearch(submittedQuery, mediaFilter);

	const { data: trending, isLoading: trendingLoading } = useTrending("all");
	const searchTab = useUiStore((s) => s.searchTab);
	const setSearchTab = useUiStore((s) => s.setSearchTab);
	const showUpcoming = !submittedQuery && searchTab === SearchTab.UPCOMING;
	const upcoming = useUpcomingReleases(showUpcoming, mediaFilter);
	const { today } = upcoming;

	// Memoized: a new array each render would re-map displayData and re-render every card
	const filteredTrending = useMemo(
		() =>
			trending?.filter((item) => {
				if (mediaFilter === MediaFilter.ALL) return true;
				const mt = item.media_type || (item.title ? "movie" : "tv");
				return mt === mediaFilter;
			}),
		[trending, mediaFilter],
	);

	let rawDisplayData: (TMDBShow & { releaseOn?: string })[] | undefined = filteredTrending;
	let isLoading = trendingLoading;
	if (submittedQuery) {
		rawDisplayData = searchData?.results;
		isLoading = searchLoading;
	} else if (showUpcoming) {
		rawDisplayData = upcoming.releases;
		isLoading = upcoming.isLoading;
	}

	// Augment data with tracked/adding state so LegendList re-renders items when these change.
	// Augmented items are reused per source item while their flags are unchanged — a fresh
	// object per item would re-render every card on each page append, or add/remove
	const augmented = useRef(new WeakMap<TMDBShow, SearchItem>());
	const resultItems = useMemo(() => {
		if (!rawDisplayData) return rawDisplayData;
		const cache = augmented.current;
		return rawDisplayData.map((item) => {
			const tracked = trackedIds.has(item.id);
			const adding = addingIds.has(item.id);
			const listed = listedKeys.has(listItemKey(item.id, searchMediaType(item)));
			const release = item.releaseOn
				? releaseBadge(item.releaseOn, searchMediaType(item), today)
				: undefined;
			const prev = cache.get(item);
			if (
				prev &&
				prev._tracked === tracked &&
				prev._adding === adding &&
				prev._listed === listed &&
				prev._release?.note === release?.note
			)
				return prev;
			const next: SearchItem = {
				...item,
				_tracked: tracked,
				_adding: adding,
				_listed: listed,
				_release: release,
			};
			cache.set(item, next);
			return next;
		});
	}, [rawDisplayData, trackedIds, addingIds, listedKeys, today]);
	const artReserve = useArtHeight(NO_RESULTS_RATIO) + ART_GAP;
	const wide = useWide();
	const gridColumns = wide ? WIDE_COLUMNS : COLUMNS;
	const columns = isGrid ? gridColumns : wide ? WIDE_LIST_COLUMNS : 1;
	const moreToLoad = submittedQuery ? !!hasNextPage : showUpcoming && upcoming.isLoadingMore;
	// Heading rows are reused while they say the same, like the cards
	const headings = useRef(new Map<string, SearchItem>());
	const displayData = useMemo(() => {
		if (isLoading) return wide ? WIDE_LOADING_ITEMS : LOADING_ITEMS;
		if (showUpcoming && resultItems) {
			const sections = groupReleases(resultItems, today);
			const rows = sections.flatMap(({ key, title, range, items }) => {
				let heading = headings.current.get(key);
				if (heading?._heading?.title !== title || heading._heading.range !== range) {
					heading = { _heading: { key, title, range } } as SearchItem;
					headings.current.set(key, heading);
				}
				return [heading, ...items];
			});
			const lastRow = (sections.at(-1)?.items.length ?? 0) % columns;
			return moreToLoad ? [...rows, ...MORE_ITEMS[columns][lastRow]] : rows;
		}
		if (!resultItems || !moreToLoad) return resultItems;
		return [...resultItems, ...MORE_ITEMS[columns][resultItems.length % columns]];
	}, [isLoading, showUpcoming, resultItems, today, moreToLoad, columns, wide]);

	// Posters are 2:3 and fill the column — a close estimate keeps LegendList from
	// re-positioning rows as real sizes come in (was 140, about half the real height)
	const { width: windowWidth } = useWindowDimensions();
	const estimatedItemSize = useMemo(() => {
		if (!isGrid) return ROW_HEIGHT + spacing.sm;
		const cardWidth = (windowWidth - 2 * spacing.lg - (columns + 1) * spacing.sm) / columns;
		return Math.round(cardWidth * 1.5 + spacing.xs);
	}, [windowWidth, isGrid, columns]);

	const loadMoreUpcoming = upcoming.loadMore;
	const onEndReached = useCallback(() => {
		if (submittedQuery && hasNextPage) fetchNextPage();
		else if (showUpcoming) loadMoreUpcoming();
	}, [submittedQuery, hasNextPage, fetchNextPage, showUpcoming, loadMoreUpcoming]);

	const handlePress = useCallback(
		(item: TMDBShow) => {
			const mediaType = searchMediaType(item);
			navigation.navigate(Route.SHOW_DETAIL, { tmdbId: item.id, mediaType });
		},
		[navigation],
	);

	const renderItem = useCallback(
		({ item }: { item: SearchItem }) =>
			item._heading ? (
				<ReleaseHeading title={item._heading.title} range={item._heading.range} />
			) : item._skeleton ? (
				<SearchSkeleton layout={view} />
			) : (
				<SearchCard
					item={item}
					layout={view}
					isInWatchlist={item._tracked}
					isAdding={item._adding}
					isListed={item._listed}
					onPress={handlePress}
					onAdd={handleAddToWatchlist}
					onRemove={handleRemoveFromWatchlist}
					onAddToList={setListTarget}
					release={item._release}
				/>
			),
		[handlePress, handleAddToWatchlist, handleRemoveFromWatchlist, view],
	);

	// The other layout mounts fresh at the top, so the header comes back with it
	const toggleView = useCallback(() => {
		setView(isGrid ? CustomListView.LIST : CustomListView.GRID);
		headerY.value = 0;
	}, [isGrid, setView, headerY]);

	// The floating header's height is a spacer at the top of the scrolling content, not top
	// padding: Android clips a scroll view's children to its padding, so cards vanished at the
	// island's bottom edge instead of passing under it (black corners around the island)
	const listHeader = useMemo(
		() => (
			<View style={{ paddingTop: headerH + (submittedQuery ? spacing.sm : 0) }}>
				{!submittedQuery && (
					<View style={styles.switchWrap}>
						<DiscoverSwitch active={searchTab} onChange={setSearchTab} />
						{searchTab === SearchTab.TRENDING && <View style={styles.switchGap} />}
					</View>
				)}
			</View>
		),
		[headerH, submittedQuery, searchTab, setSearchTab],
	);

	// Upcoming's states sit under the list, so the switch above them stays
	let upcomingFooter = null;
	if (showUpcoming && upcoming.error) {
		upcomingFooter = (
			<View style={styles.releaseMessage}>
				<ErrorState
					info={describeSearchError(upcoming.error)}
					mediaType={MediaType.TV}
					primary={{ label: "Try Again", onPress: upcoming.retry }}
				/>
			</View>
		);
	} else if (showUpcoming && !upcoming.isLoading && !upcoming.releases.length) {
		upcomingFooter = <Text style={styles.releaseEmpty}>{UPCOMING_EMPTY_TEXT}</Text>;
	} else if (showUpcoming && upcoming.moreFailed) {
		upcomingFooter = (
			<TouchableOpacity style={styles.moreButton} onPress={upcoming.retry}>
				<Text style={styles.moreText}>Couldn't load more. Try Again</Text>
			</TouchableOpacity>
		);
	}

	const screen = (
		<>
			<Animated.View
				onLayout={onHeaderLayout}
				style={[styles.headerBlock, { paddingTop: top }, headerStyle]}
			>
				<View style={styles.headerCardWrap}>
					{/* Black from the screen top to the island's middle: nothing shows above it, only
					    around its rounded bottom corners. Rides along with the collapsing header */}
					<View
						pointerEvents="none"
						style={[styles.headerBackdrop, { top: -(top + spacing.md) }]}
					/>
					<View style={styles.headerCard}>
						<View style={styles.searchBarRow}>
							{submittedQuery ? (
								<TouchableOpacity
									style={styles.backButton}
									onPress={backToMain}
									activeOpacity={0.7}
									hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
									accessibilityLabel="Back"
								>
									<Icon name={IconName.CHEVRON_BACK_CIRCLE} size={30} color={colors.text} />
								</TouchableOpacity>
							) : (
								<View style={styles.searchIconWrap}>
									<Icon name={IconName.SEARCH} size={18} color={colors.textMuted} />
								</View>
							)}
							<TouchableOpacity
								style={styles.searchRow}
								onPress={openSearchInput}
								activeOpacity={0.7}
							>
								<Text
									allowFontScaling={false}
									style={[styles.searchInput, { color: colors.textMuted }]}
									numberOfLines={1}
								>
									{submittedQuery || "Search Shows & Movies"}
								</Text>
							</TouchableOpacity>
							{submittedQuery ? (
								<TouchableOpacity
									style={styles.clearButton}
									onPress={clearSearch}
									hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
									accessibilityLabel="Clear search"
								>
									<Icon
										name={IconName.CLOSE_CIRCLE}
										size={CLEAR_ICON_SIZE}
										color={colors.textMuted}
									/>
								</TouchableOpacity>
							) : null}
							<TouchableOpacity
								style={styles.viewToggle}
								onPress={toggleView}
								hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
								accessibilityLabel={isGrid ? "Show as list" : "Show as grid"}
							>
								<Icon name={isGrid ? IconName.LIST : IconName.GRID} size={20} color={colors.text} />
							</TouchableOpacity>
						</View>

						<SlidingTabs
							tabs={FILTER_TABS}
							activeKey={mediaFilter}
							onTabPress={(key) => setMediaFilter(key as MediaFilter)}
						/>
					</View>
				</View>
			</Animated.View>

			<Animated.View style={styles.content}>
				{!isLoading && submittedQuery.length > 0 && searchError && !resultItems?.length ? (
					// Failed (busy / offline), not empty: say so, with a retry
					<View style={[styles.errorWrap, { paddingTop: headerH }]}>
						<ErrorState
							info={describeSearchError(searchError)}
							mediaType={MediaType.TV}
							primary={{ label: "Try Again", onPress: () => retrySearch() }}
						/>
					</View>
				) : !isLoading && submittedQuery.length > 0 && !resultItems?.length ? (
					<View
						style={[
							styles.emptyWrap,
							{ paddingTop: headerH, paddingBottom: artReserve + artOverhang },
						]}
					>
						<NotFoundArt
							source={NO_RESULTS_ART}
							ratio={NO_RESULTS_RATIO}
							onOverhang={setArtOverhang}
						/>
						<Text style={styles.emptyText}>NOTHING FOUND</Text>
						<Text style={styles.emptyHint}>
							Searched the database, but nothing happened. Have you lost the way?
						</Text>
					</View>
				) : (
					<AnimatedLegendList
						ref={listRef}
						// Columns can't change on a mounted list: each layout is its own list
						key={`${view}${columns}`}
						data={displayData || []}
						keyExtractor={keyExtractor}
						renderItem={renderItem}
						numColumns={columns}
						estimatedItemSize={estimatedItemSize}
						columnWrapperStyle={isGrid ? styles.row : wide ? styles.listRow : undefined}
						sharedValues={listSharedValues}
						onScrollEndDrag={onScrollEndDrag}
						onMomentumScrollEnd={snapHeader}
						ListHeaderComponent={listHeader}
						ListFooterComponent={upcomingFooter}
						getItemType={getItemType}
						overrideItemLayout={overrideItemLayout}
						contentContainerStyle={[
							styles.grid,
							{
								paddingTop: 0,
								paddingBottom: 0,
							},
						]}
						onEndReached={onEndReached}
						onEndReachedThreshold={0.5}
						// Cards hold no state and expo-image has a recyclingKey — reusing views
						// avoids a full card mount for every row scrolled in
						recycleItems
					/>
				)}
			</Animated.View>

			<AddToListSheet entry={listEntry} onClose={() => setListTarget(null)} />

			<SearchModals {...searchModalProps(actions, handlePress)} />
		</>
	);

	// Results: right swipe anywhere slides back to Trending (transparent modal route, so it
	// shows underneath). Vertical drags fail the pan, so the list scroll / header collapse win
	return submittedQuery ? (
		<SwipeBackView onBack={backToMain} {...swipeBack} style={styles.container}>
			{screen}
		</SwipeBackView>
	) : (
		<View style={styles.container}>{screen}</View>
	);
}
