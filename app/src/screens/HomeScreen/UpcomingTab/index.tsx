import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from "react-native";
import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import { useNavigation, CompositeNavigationProp } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { LoadingSpinner, EpisodeDetailModal, ShowDrawer } from "../../../components";
import { colors, spacing, typography, themedStyles } from "../../../theme";
import { HomeStackParamList, MainStackParamList, Route, MediaType } from "../../../types";
import DateHeader from "./DateHeader";
import { upcomingRowKey, useUpcomingScreen, type ListItem } from "./useUpcomingScreen";
import UpcomingEpisodeRow from "./UpcomingEpisodeRow";
import TrackedEpisodeInfo from "../../CalendarScreen/TrackedEpisodeInfo";
import HomeEmpty, { UPCOMING_EMPTY_ART } from "../HomeEmpty";
import { todayStr } from "../../../utils";
import { useListGlide } from "../../../hooks/useListGlide";
import JumpPill from "../../../components/JumpPill";
import {
	FILTER_BUTTON_CLEARANCE,
	HomeList,
	MediaFilter,
	UPCOMING_EMPTY_CARD_TEXT,
	UPCOMING_EMPTY_CARD_TITLE,
} from "../../../enums";
import { useMediaFilterStore } from "../../../stores/mediaFilterStore";

/** A date header's and an episode card's height (card + its gap). Guessed at the one estimated size,
 *  the past days above today were re-measured after the list opened and its scroll corrected —
 *  hidden while Upcoming pre-mounts, a visible jump when it's opened right after launch. Cards stay
 *  estimated, not fixed: a list with nothing to measure never finished opening (blank until touched) */
const HEADER_ROW_H = 40.25;
const EPISODE_ROW_H = 100 + spacing.sm;
const fixedRowSize = (item: ListItem) => (item.type === "header" ? HEADER_ROW_H : undefined);

type NavProp = CompositeNavigationProp<
	NativeStackNavigationProp<HomeStackParamList, Route.HOME_TABS>,
	NativeStackNavigationProp<MainStackParamList>
>;

export default function UpcomingTab() {
	const { height: windowH } = useWindowDimensions();
	const navigation = useNavigation<NavProp>();

	const handleNavigateToShow = useCallback(
		(tmdbShowId: number, mediaType: MediaType = MediaType.TV) => {
			navigation.navigate(Route.SHOW_DETAIL, {
				tmdbId: tmdbShowId,
				mediaType,
			});
		},
		[navigation],
	);

	const {
		epModalVisible,
		epModalData,
		trackedInfo,
		handleTrackedUnavailable,
		closeEpModal,
		drawerVisible,
		setDrawerVisible,
		drawerShow,
		setDrawerShow,
		episodes,
		filter,
		listData,
		firstUpcomingIndex,
		handleEpisodePress,
		handleLoadEpisodeDetails,
		handleTitlePress,
		handleEpModalShowPress,
		isLoading,
		error,
		retry,
	} = useUpcomingScreen(handleNavigateToShow);

	const stickyIndices = useMemo(
		() =>
			listData.reduce<number[]>((acc, item, i) => {
				if (item.type === "header") acc.push(i);
				return acc;
			}, []),
		[listData],
	);

	const noopMark = useCallback(async () => {}, []);

	const renderItem = useCallback(
		({ item }: { item: ListItem }) => {
			if (item.type === "header") {
				return <DateHeader date={item.date} />;
			}
			return (
				<UpcomingEpisodeRow
					episode={item.episode}
					onPress={handleNavigateToShow}
					onTitlePress={handleTitlePress}
					onEpisodePress={handleEpisodePress}
				/>
			);
		},
		[handleNavigateToShow, handleTitlePress, handleEpisodePress],
	);

	// Scrolled more than a screen up into past days: a button back to where the list opens
	const listRef = useRef<LegendListRef | null>(null);
	const [farUp, setFarUp] = useState(false);
	const noteScroll = useCallback(() => {
		const state = listRef.current?.getState();
		const top = state?.positionAtIndex(firstUpcomingIndex);
		setFarUp(!!state && top !== undefined && state.scroll < top - state.scrollLength);
	}, [firstUpcomingIndex]);
	const { jumpTo } = useListGlide(listRef);
	const backToUpcoming = useCallback(() => {
		const top = listRef.current?.getState().positionAtIndex(firstUpcomingIndex);
		if (top === undefined) return;
		jumpTo(top, () =>
			listRef.current?.scrollToIndex({ index: firstUpcomingIndex, animated: false, viewOffset: 0 }),
		);
	}, [firstUpcomingIndex, jumpTo]);

	// Another type: the list remounts at its own opening place (below)
	useEffect(() => setFarUp(false), [filter]);
	const hasTitles = isLoading ? null : !!episodes?.length;
	useEffect(() => {
		useMediaFilterStore.getState().setHasTitles(HomeList.UPCOMING, hasTitles);
	}, [hasTitles]);

	if (isLoading) {
		return (
			<View style={styles.center}>
				<LoadingSpinner />
				<Text style={styles.loadingText}>Predicting Your Future...</Text>
				<Text style={styles.loadingHint}>This may take a moment</Text>
			</View>
		);
	}

	if (error) {
		return (
			<View style={styles.center}>
				<Text style={styles.errorText}>{error}</Text>
				<TouchableOpacity style={styles.retryButton} onPress={retry}>
					<Text style={styles.retryText}>Retry</Text>
				</TouchableOpacity>
			</View>
		);
	}

	// Nothing from today on: the empty state — alone, or under the already-aired days still unwatched
	const nothingUpcoming = !listData.some((i) => i.type === "header" && i.date >= todayStr());
	const opensOn = listData[firstUpcomingIndex];
	const opensOnToday = opensOn?.type === "header" && opensOn.date === todayStr();
	const emptyText = UPCOMING_EMPTY_CARD_TEXT[filter];
	const emptyState = (
		<HomeEmpty
			art={UPCOMING_EMPTY_ART}
			framed
			title={UPCOMING_EMPTY_CARD_TITLE}
			subtitle={emptyText.subtitle}
			tagline={emptyText.tagline}
			buttonLabel={emptyText.button}
			onAddShows={() => {
				useMediaFilterStore.getState().requestSearch(filter);
				navigation.navigate(Route.SWIPE_TABS, { screen: Route.SEARCH });
			}}
			onShowAll={
				filter === MediaFilter.ALL
					? undefined
					: () => useMediaFilterStore.getState().setFilter(MediaFilter.ALL)
			}
		/>
	);
	if (listData.length === 0) return emptyState;

	return (
		<>
			<LegendList
				key={filter}
				data={listData}
				ref={listRef}
				keyExtractor={upcomingRowKey}
				onScroll={noteScroll}
				renderItem={renderItem}
				recycleItems
				drawDistance={windowH * 2}
				estimatedItemSize={EPISODE_ROW_H}
				stickyHeaderIndices={stickyIndices}
				initialScrollIndex={firstUpcomingIndex}
				getFixedItemSize={fixedRowSize}
				ListFooterComponent={nothingUpcoming ? emptyState : null}
				style={styles.list}
				contentContainerStyle={styles.listContent}
			/>

			<JumpPill visible={farUp} label={opensOnToday ? "Today" : "Upcoming"} onPress={backToUpcoming} />

			{trackedInfo && (
				<TrackedEpisodeInfo
					episode={trackedInfo}
					onUnavailable={handleTrackedUnavailable}
					onShowPress={handleEpModalShowPress}
					onClose={closeEpModal}
				/>
			)}
			{epModalData && !trackedInfo && (
				<EpisodeDetailModal
					visible={epModalVisible}
					tmdbId={epModalData.tmdbId}
					showTitle={epModalData.showTitle}
					showPosterPath={epModalData.showPosterPath}
					showBackdropPath={epModalData.showBackdropPath}
					episodes={epModalData.episodes}
					initialIndex={epModalData.initialIndex}
					watchedKeys={epModalData.watchedKeys}
					currentNextEpisode={epModalData.currentNextEpisode}
					readOnly
					onMarkWatched={noopMark}
					onMarkWatchedThrough={noopMark}
					onUnmarkWatched={noopMark}
					onLoadEpisodeDetails={handleLoadEpisodeDetails}
					onShowPress={handleEpModalShowPress}
					onClose={closeEpModal}
				/>
			)}

			<ShowDrawer
				visible={drawerVisible}
				show={drawerShow}
				onGoToShow={
					drawerShow?.tmdbId
						? () => {
								const id = drawerShow.tmdbId!;
								const mediaType = drawerShow.mediaType;
								setDrawerVisible(false);
								setDrawerShow(null);
								handleNavigateToShow(id, mediaType);
							}
						: undefined
				}
				onClose={() => {
					setDrawerVisible(false);
					setDrawerShow(null);
				}}
			/>
		</>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	list: {
		flex: 1,
		backgroundColor: colors.background,
	},
	listContent: {
		// The last card clears the filter button
		paddingBottom: FILTER_BUTTON_CLEARANCE,
	},
	center: {
		flex: 1,
		backgroundColor: colors.background,
		justifyContent: "center",
		alignItems: "center",
	},
	loadingText: {
		...typography.subtitle,
		color: colors.textSecondary,
		marginTop: spacing.lg,
	},
	loadingHint: {
		...typography.caption,
		color: colors.textMuted,
		marginTop: spacing.xs,
	},
	errorText: {
		...typography.subtitle,
		color: colors.destructiveRed,
	},
	retryButton: {
		marginTop: spacing.lg,
		backgroundColor: colors.primary,
		paddingHorizontal: spacing.xl,
		paddingVertical: spacing.md,
		borderRadius: 8,
	},
	retryText: {
		...typography.subtitle,
		fontSize: 14,
		color: colors.onPrimary,
	},
}));
