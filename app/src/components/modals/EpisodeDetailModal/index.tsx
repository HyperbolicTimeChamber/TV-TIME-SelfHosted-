import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import { View, FlatList, Pressable, Animated, Modal, StyleSheet } from "react-native";
import { GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Reanimated from "react-native-reanimated";

import { AnimatedFlatList, epKey, IMAGE_HEIGHT, META_OVERLAP } from "./constants";
import { spacing } from "../../../theme";
import { CardMeasure } from "./CardMeasure";
import { styles } from "./styles";
import { Card3DWrapper } from "./Card3DWrapper";
import { EpisodeCard } from "./EpisodeCard";
import { BackfillModal } from "./BackfillModal";
import { useCarouselSize } from "./useCarouselSize";
import { useSheetInsets } from "../../../hooks/useLayout";
import { useSwipeDownClose } from "./useSwipeDownClose";
import { markWatchedLabel } from "../../../utils/format";
import { todayStr } from "../../../utils/todayStr";
import { carouselRunBase } from "../../../utils/trackingAdvance";
import { requireOnline } from "../../../utils/requireOnline";
import type {
	CarouselEpisode,
	EnrichedEpisode,
	EpisodeDetailModalProps,
} from "../../../types/episodeCarousel";

export type { CarouselEpisode } from "../../../types/episodeCarousel";

/** Enough to put on screen now: anything with a title, a still or an overview renders (the
 *  missing pieces fill in as the season loads). Only a card with nothing at all — a neighbour
 *  whose season hasn't been fetched — falls back to the skeleton. */
const hasContent = (ep: CarouselEpisode) => !!(ep.title || ep.stillPath || ep.overview);

/** Has the full detail, so its season needn't be fetched again. `loaded` only decides card vs
 *  skeleton — a card can be on screen from catalog data and still be waiting for its overview */
const isFull = (ep: CarouselEpisode) => !!(ep.overview && ep.stillPath);

export default function EpisodeDetailModal({
	visible,
	tmdbId,
	showTitle,
	showPosterPath,
	showBackdropPath,
	episodes,
	initialIndex,
	watchedKeys,
	currentNextEpisode,
	rewatchCount = 0,
	onMarkWatched,
	onMarkWatchedThrough,
	onUnmarkWatched,
	onSkipEpisode,
	onShowPress,
	onClose,
	onLoadEpisodeDetails,
	onIndexChange,
	readOnly,
}: Readonly<EpisodeDetailModalProps>) {
	const carouselRef = useRef<FlatList>(null);
	const [localWatched, setLocalWatched] = useState<Map<string, number>>(watchedKeys);
	const noLoader = !onLoadEpisodeDetails;
	const [enrichedEps, setEnrichedEps] = useState<EnrichedEpisode[]>(() =>
		episodes.map((ep) => ({ ...ep, loaded: noLoader || hasContent(ep) })),
	);
	const loadingSeasons = useRef(new Set<number>());
	const fetchedSeasons = useRef(new Set<number>());
	const { cardW, snap, sidePadding, minCardH, maxCardH } = useCarouselSize();
	// Side by side pages: on the half it was opened from
	const inset = useSheetInsets(visible);
	const scrollX = useRef(new Animated.Value(initialIndex * snap)).current;
	const [markingKey, setMarkingKey] = useState<string | null>(null);
	const [activeIndex, setActiveIndex] = useState(initialIndex);
	const { pan, panRef, cardStyle, backdropStyle, onDescriptionScroll } = useSwipeDownClose(
		visible,
		onClose,
	);

	// Backfill confirm
	const [confirmVisible, setConfirmVisible] = useState(false);
	const [confirmLoading, setConfirmLoading] = useState(false);
	const [confirmTarget, setConfirmTarget] = useState<{ season: number; episode: number } | null>(
		null,
	);

	useEffect(() => {
		setLocalWatched(watchedKeys);
	}, [watchedKeys]);

	// Watched in this run = count above runBase. From the counts the modal opened with (the
	// pointer episode sits at it), not the stored rewatch number — that one can lag, which
	// showed the next rewatch episode as already watched (Unwatch / Rewatch / Skip)
	const runBase = useMemo(() => {
		const inRewatch = rewatchCount > 0 || !!onSkipEpisode;
		if (!inRewatch || !currentNextEpisode) return inRewatch ? Math.max(1, rewatchCount) : 0;
		const at = episodes.findIndex(
			(e) => e.season === currentNextEpisode.season && e.episode === currentNextEpisode.episode,
		);
		const prev = at > 0 ? episodes[at - 1] : null;
		return carouselRunBase(
			true,
			watchedKeys.get(epKey(currentNextEpisode.season, currentNextEpisode.episode)),
			prev ? watchedKeys.get(epKey(prev.season, prev.episode)) : null,
			rewatchCount,
		);
	}, [rewatchCount, onSkipEpisode, currentNextEpisode, episodes, watchedKeys]);

	// Folded / unfolded while open: the list starts over at its new size, on the card it was at
	const snapRef = useRef(snap);
	const openedSnap = useRef(snap);
	const activeRef = useRef(activeIndex);
	activeRef.current = activeIndex;
	useLayoutEffect(() => {
		if (snapRef.current === snap) return;
		snapRef.current = snap;
		scrollX.setValue(activeRef.current * snap);
	}, [snap, scrollX]);

	useEffect(() => {
		if (!visible) return;
		setEnrichedEps(episodes.map((ep) => ({ ...ep, loaded: noLoader || hasContent(ep) })));
		setActiveIndex(initialIndex);
		scrollX.setValue(initialIndex * snapRef.current);
	}, [visible, episodes, initialIndex, noLoader, scrollX]);

	const fetchSeason = useCallback(
		async (seasonNum: number) => {
			if (loadingSeasons.current.has(seasonNum) || fetchedSeasons.current.has(seasonNum)) return;
			loadingSeasons.current.add(seasonNum);
			try {
				let seasonEps: CarouselEpisode[] | null = null;
				if (onLoadEpisodeDetails) {
					seasonEps = await onLoadEpisodeDetails(seasonNum);
				}
				const detailMap = new Map<string, CarouselEpisode>();
				if (seasonEps) {
					for (const ep of seasonEps) {
						detailMap.set(epKey(ep.season, ep.episode), ep);
					}
				}
				setEnrichedEps((prev) =>
					prev.map((ep) => {
						if (ep.season !== seasonNum || isFull(ep)) return ep;
						const detail = detailMap.get(epKey(ep.season, ep.episode));
						// Keep what the card is already showing where the fetch has nothing better
						return detail
							? {
									...ep,
									...detail,
									title: detail.title ?? ep.title,
									stillPath: detail.stillPath ?? ep.stillPath,
									overview: detail.overview ?? ep.overview,
									loaded: true,
								}
							: { ...ep, loaded: true };
					}),
				);
				fetchedSeasons.current.add(seasonNum);
			} finally {
				loadingSeasons.current.delete(seasonNum);
			}
		},
		[onLoadEpisodeDetails],
	);

	const handleSnap = useCallback(
		(index: number) => {
			setActiveIndex(index);
			// Another card, its description at the top
			onDescriptionScroll(0);
			onIndexChange?.(index, enrichedEps.length);
			const seasonsToFetch = new Set<number>();
			for (let i = index; i <= Math.min(index + 2, enrichedEps.length - 1); i++) {
				const ep = enrichedEps[i];
				if (ep && !isFull(ep)) {
					seasonsToFetch.add(ep.season);
				}
			}
			for (const sn of seasonsToFetch) {
				fetchSeason(sn);
			}
		},
		[enrichedEps, fetchSeason, onIndexChange, onDescriptionScroll],
	);

	useEffect(() => {
		if (!visible) return;
		const seasonsToFetch = new Set<number>();
		const start = Math.max(0, initialIndex);
		const end = Math.min(episodes.length, start + 3);
		fetchedSeasons.current.clear();
		for (let i = start; i < end; i++) {
			const ep = episodes[i];
			if (!isFull(ep)) {
				seasonsToFetch.add(ep.season);
			}
		}
		for (const sn of seasonsToFetch) {
			fetchSeason(sn);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visible]);

	const handleMark = useCallback(
		(ep: CarouselEpisode) => {
			// Offline: nothing is marked, the card stays as it is (popup from requireOnline)
			if (!requireOnline()) return;
			const key = epKey(ep.season, ep.episode);
			if (!currentNextEpisode) {
				setMarkingKey(key);
				onMarkWatched(tmdbId, ep.season, ep.episode, ep.runtime).finally(() => {
					setLocalWatched((prev) => new Map(prev).set(key, (prev.get(key) ?? 0) + 1));
					setMarkingKey(null);
				});
				return;
			}

			const isAhead =
				ep.season > currentNextEpisode.season ||
				(ep.season === currentNextEpisode.season && ep.episode > currentNextEpisode.episode);
			const isNext =
				ep.season === currentNextEpisode.season && ep.episode === currentNextEpisode.episode;

			if (isNext || !isAhead) {
				setMarkingKey(key);
				onMarkWatched(tmdbId, ep.season, ep.episode, ep.runtime).finally(() => {
					setLocalWatched((prev) => new Map(prev).set(key, (prev.get(key) ?? 0) + 1));
					setMarkingKey(null);
				});
			} else {
				const hasGaps = episodes.some((e) => {
					const eKey = epKey(e.season, e.episode);
					const isBetween =
						(e.season > currentNextEpisode.season ||
							(e.season === currentNextEpisode.season &&
								e.episode >= currentNextEpisode.episode)) &&
						(e.season < ep.season || (e.season === ep.season && e.episode < ep.episode));
					return isBetween && (localWatched.get(eKey) ?? 0) <= runBase;
				});

				if (hasGaps) {
					setConfirmTarget({ season: ep.season, episode: ep.episode });
					setConfirmVisible(true);
				} else {
					setMarkingKey(key);
					onMarkWatched(tmdbId, ep.season, ep.episode, ep.runtime).finally(() => {
						setLocalWatched((prev) => new Map(prev).set(key, (prev.get(key) ?? 0) + 1));
						setMarkingKey(null);
					});
				}
			}
		},
		[currentNextEpisode, episodes, localWatched, runBase, tmdbId, onMarkWatched],
	);

	const handleConfirmBackfill = useCallback(async () => {
		if (!confirmTarget || !requireOnline()) return;
		setConfirmLoading(true);
		const key = epKey(confirmTarget.season, confirmTarget.episode);
		setMarkingKey(key);

		try {
			const markedRefs = await onMarkWatchedThrough(
				tmdbId,
				confirmTarget.season,
				confirmTarget.episode,
			);
			// Mirror the write: the episodes the handler reports, else every episode from the
			// current next one through the target gets one more watch (already-counted ones too
			// during a rewatch)
			const from = currentNextEpisode ?? { season: 1, episode: 1 };
			const onOrAfter = (s: number, e: number) =>
				s > from.season || (s === from.season && e >= from.episode);
			const onOrBefore = (s: number, e: number) =>
				s < confirmTarget.season || (s === confirmTarget.season && e <= confirmTarget.episode);
			const reported = markedRefs
				? new Set(markedRefs.map((r) => epKey(r.season, r.episode)))
				: null;
			setLocalWatched((prev) => {
				const next = new Map(prev);
				for (const ep of episodes) {
					const inRange = reported
						? reported.has(epKey(ep.season, ep.episode))
						: onOrAfter(ep.season, ep.episode) && onOrBefore(ep.season, ep.episode);
					if (inRange) {
						const k = epKey(ep.season, ep.episode);
						next.set(k, (next.get(k) ?? 0) + 1);
					}
				}
				return next;
			});
		} finally {
			setMarkingKey(null);
			setConfirmLoading(false);
			setConfirmVisible(false);
			setConfirmTarget(null);
		}
		// Caught up through this card (a failed mark threw above): slide on to the next one, or close
		// after the last
		const at = enrichedEps.findIndex(
			(e) => e.season === confirmTarget.season && e.episode === confirmTarget.episode,
		);
		if (at >= 0 && at < enrichedEps.length - 1) {
			carouselRef.current?.scrollToIndex({ index: at + 1, animated: true });
		} else {
			onClose();
		}
	}, [
		confirmTarget,
		tmdbId,
		episodes,
		enrichedEps,
		onMarkWatchedThrough,
		currentNextEpisode,
		onClose,
	]);

	const handleDeclineBackfill = useCallback(async () => {
		if (!confirmTarget || !requireOnline()) return;
		setConfirmVisible(false);
		const key = epKey(confirmTarget.season, confirmTarget.episode);
		setMarkingKey(key);

		try {
			const target = enrichedEps.find(
				(e) => e.season === confirmTarget.season && e.episode === confirmTarget.episode,
			);
			await onMarkWatched(tmdbId, confirmTarget.season, confirmTarget.episode, target?.runtime);
			setLocalWatched((prev) => new Map(prev).set(key, (prev.get(key) ?? 0) + 1));
		} finally {
			setMarkingKey(null);
			setConfirmTarget(null);
		}
	}, [confirmTarget, tmdbId, enrichedEps, onMarkWatched]);

	// One height for every card: the longest text block + the tallest bottom block, never below the
	// old fixed size, capped near the screen (then the description scrolls)
	const [textHeights, setTextHeights] = useState<Record<string, number>>({});
	const [bottomHeight, setBottomHeight] = useState(0);
	const onMeasureText = useCallback((key: string, h: number) => {
		setTextHeights((prev) => (Math.abs((prev[key] ?? 0) - h) < 1 ? prev : { ...prev, [key]: h }));
	}, []);
	const onBottomLayout = useCallback((h: number) => {
		setBottomHeight((prev) => (h > prev + 0.5 ? h : prev));
	}, []);
	const maxText = Math.max(0, ...Object.values(textHeights));
	const cardHeight = Math.round(
		Math.min(
			maxCardH,
			// + a little slack: a description must never end up a line short
			Math.max(minCardH, IMAGE_HEIGHT + META_OVERLAP + maxText + bottomHeight + spacing.lg),
		),
	);

	const renderItem = useCallback(
		({ item, index }: { item: EnrichedEpisode; index: number }) => {
			const key = epKey(item.season, item.episode);
			const wc = localWatched.get(key) ?? 0;
			// Rewatch n is a fresh run: watched only once seen more than n times
			const isWatched = wc > runBase;
			const isCurrentNext =
				currentNextEpisode?.season === item.season && currentNextEpisode?.episode === item.episode;
			const onSkip =
				onSkipEpisode && isCurrentNext
					? () => {
							if (!requireOnline()) return;
							setMarkingKey(key);
							onSkipEpisode(tmdbId, item.season, item.episode).finally(() => setMarkingKey(null));
						}
					: undefined;

			return (
				<Card3DWrapper
					index={index}
					scrollX={scrollX}
					cardW={cardW}
					snap={snap}
					renderCard={(layer) => (
						<Pressable onPress={() => {}}>
							<EpisodeCard
								{...layer}
								cardW={cardW}
								cardHeight={cardHeight}
								// Only the real card is measured, scrolled and pulled down
								onBottomLayout={layer.copy ? undefined : onBottomLayout}
								tmdbId={tmdbId}
								ep={item}
								showTitle={showTitle}
								showPosterPath={showPosterPath}
								showBackdropPath={showBackdropPath}
								isWatched={isWatched}
								watchCount={wc}
								isLoaded={!!item.loaded}
								isMarking={markingKey === key}
								// Not aired yet: nothing to watch
								readOnly={readOnly || (!!item.airDate && item.airDate > todayStr())}
								markLabel={markWatchedLabel(runBase)}
								onMarkWatched={() => handleMark(item)}
								onUnwatch={() => {
									if (!requireOnline()) return;
									setMarkingKey(key);
									onUnmarkWatched(tmdbId, item.season, item.episode).finally(() => {
										setLocalWatched((prev) => {
											const n = new Map(prev);
											const count = n.get(key) ?? 1;
											if (count <= 1) {
												n.delete(key);
											} else {
												n.set(key, count - 1);
											}
											return n;
										});
										setMarkingKey(null);
									});
								}}
								onRewatch={() => {
									if (!requireOnline()) return;
									setMarkingKey(key);
									onMarkWatched(tmdbId, item.season, item.episode, item.runtime).finally(() => {
										setLocalWatched((prev) => new Map(prev).set(key, (prev.get(key) ?? 0) + 1));
										setMarkingKey(null);
									});
								}}
								onSkip={onSkip}
								onShowPress={onShowPress}
								closePan={layer.copy ? undefined : panRef}
								onDescriptionScroll={layer.copy ? undefined : onDescriptionScroll}
							/>
						</Pressable>
					)}
				/>
			);
		},
		[
			localWatched,
			markingKey,
			readOnly,
			handleMark,
			showTitle,
			showPosterPath,
			showBackdropPath,
			tmdbId,
			onUnmarkWatched,
			onMarkWatched,
			onSkipEpisode,
			currentNextEpisode,
			runBase,
			onShowPress,
			scrollX,
			cardW,
			snap,
			cardHeight,
			onBottomLayout,
			panRef,
			onDescriptionScroll,
		],
	);

	const confirmLabel = confirmTarget
		? `E${String(currentNextEpisode?.episode ?? 1).padStart(2, "0")}–E${String(confirmTarget.episode).padStart(2, "0")}`
		: "";

	const getItemLayout = useCallback(
		(_: any, index: number) => ({
			length: snap,
			offset: snap * index,
			index,
		}),
		[snap],
	);

	const onViewableItemsChanged = useRef(
		({ viewableItems }: { viewableItems: Array<{ index: number | null }> }) => {
			if (viewableItems.length > 0 && viewableItems[0].index != null) {
				handleSnap(viewableItems[0].index);
			}
		},
	).current;

	const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;

	return (
		<Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
			{/* A Modal is its own native window: gesture-handler needs a root inside it */}
			<GestureHandlerRootView style={styles.root}>
				<Reanimated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
				<Pressable
					style={[styles.modalOverlay, { paddingLeft: inset.left, paddingRight: inset.right }]}
					onPress={onClose}
				>
					<CardMeasure
						episodes={enrichedEps.filter((e) => e.loaded)}
						showTitle={showTitle}
						cardW={cardW}
						onMeasure={onMeasureText}
					/>
					<GestureDetector gesture={pan}>
						<Reanimated.View style={[styles.carousel, cardStyle]}>
							<AnimatedFlatList
								ref={carouselRef}
								key={snap}
								data={enrichedEps}
								renderItem={renderItem}
								keyExtractor={(item: CarouselEpisode) => epKey(item.season, item.episode)}
								horizontal
								snapToInterval={snap}
								snapToAlignment="start"
								decelerationRate="fast"
								disableIntervalMomentum
								showsHorizontalScrollIndicator={false}
								initialScrollIndex={snap === openedSnap.current ? initialIndex : activeIndex}
								getItemLayout={getItemLayout}
								onViewableItemsChanged={onViewableItemsChanged}
								viewabilityConfig={viewabilityConfig}
								onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
									useNativeDriver: true,
								})}
								scrollEventThrottle={16}
								contentContainerStyle={{
									paddingHorizontal: sidePadding,
								}}
								windowSize={5}
								maxToRenderPerBatch={3}
								extraData={cardHeight}
								style={{ flexGrow: 0 }}
							/>
							{enrichedEps.length > 1 && (
								<View style={styles.dotRow}>
									{activeIndex > 0 && <View style={styles.dot} />}
									<View style={[styles.dot, styles.dotActive]} />
									{activeIndex < enrichedEps.length - 1 && <View style={styles.dot} />}
								</View>
							)}
						</Reanimated.View>
					</GestureDetector>
				</Pressable>
			</GestureHandlerRootView>
			{confirmVisible && (
				<BackfillModal
					visible={confirmVisible}
					confirmLabel={confirmLabel}
					loading={confirmLoading}
					onConfirm={handleConfirmBackfill}
					onDecline={handleDeclineBackfill}
					onCancel={() => {
						setConfirmVisible(false);
						setConfirmTarget(null);
					}}
				/>
			)}
		</Modal>
	);
}
