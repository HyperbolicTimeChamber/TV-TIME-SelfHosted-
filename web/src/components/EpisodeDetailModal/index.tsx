import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import Icon from "../Icon";
import { IconName } from "@app/enums";
import type { CarouselEpisode, EnrichedEpisode, EpisodeDetailModalProps } from "@app/types";
import ConfirmModal from "../ConfirmModal";
import { ModalArt, SPEEDSTER_ART } from "../ModalArt";
import { SKIP_AHEAD_TITLE, skipAheadConfirm, skipAheadHint } from "@app/utils/format";
import { colors } from "../../theme/index";
import EpisodeCard from "./EpisodeCard";
import { markWatchedLabel } from "@app/utils/format";
import { carouselRunBase } from "@app/utils/trackingAdvance";
import { SIDE_BLUR, SIDE_GAP, depthOf, sidePose } from "@app/utils/carouselDepth";
import { todayStr } from "@app/utils/todayStr";
import { skipsUnwatched } from "@app/utils/backfillCheck";
import { countsAfterMark, skipAheadLabel, skipAheadRange } from "@app/utils/skipAhead";
import { requireOnline } from "@app/utils/requireOnline";
import { epKey } from "./helpers";
import styles from "./styles/EpisodeDetailModal.module.scss";
import { cssVars } from "../../utils/cssVars";
import { useSwipeDownClose } from "../../hooks/useSwipeDownClose";
import { isTopDialog, useDialogFocus } from "../../hooks/useDialogFocus";

// readOnly (no watch buttons): logged-out visitors and the Calendar
type Props = EpisodeDetailModalProps;

/**
 * Swipeable episode carousel (app EpisodeDetailModal): scroll-snap on touch,
 * arrows/keys on desktop, side cards smaller and blurred, seasons loaded lazily.
 */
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
}: Props) {
	const scrollerRef = useRef<HTMLDivElement>(null);
	const [localWatched, setLocalWatched] = useState<Map<string, number>>(watchedKeys);
	const noLoader = !onLoadEpisodeDetails;
	const [enrichedEps, setEnrichedEps] = useState<EnrichedEpisode[]>([]);
	const loadingSeasons = useRef(new Set<number>());
	const [scrollPos, setScrollPos] = useState(initialIndex);
	// Cards being saved: the ref is checked at once, the state draws their spinners
	const pendingRef = useRef(new Set<string>());
	const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(() => new Set());
	const setPending = useCallback((key: string, on: boolean) => {
		if (on) pendingRef.current.add(key);
		else pendingRef.current.delete(key);
		setPendingKeys(new Set(pendingRef.current));
	}, []);
	const [activeIndex, setActiveIndex] = useState(initialIndex);
	// The centred card as of the last scroll event: two can come before a render, and the second was
	// compared with a stale index (the card on screen then stayed inert)
	const centred = useRef(initialIndex);
	const [confirmTarget, setConfirmTarget] = useState<{ season: number; episode: number } | null>(
		null,
	);
	const [confirmLoading, setConfirmLoading] = useState(false);

	useSwipeDownClose(scrollerRef, visible, onClose);
	const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
	useDialogFocus(dialog, visible);

	useEffect(() => setLocalWatched(watchedKeys), [watchedKeys]);

	// Watched in this run = count above runBase — from the counts the modal opened with (the
	// pointer episode sits at it), not the possibly stale stored rewatch number (app parity)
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

	useEffect(() => {
		if (!visible) return;
		setEnrichedEps(
			episodes.map((ep) => ({ ...ep, loaded: noLoader || !!(ep.overview && ep.stillPath) })),
		);
		centred.current = initialIndex;
		setActiveIndex(initialIndex);
		setScrollPos(initialIndex);
	}, [visible, episodes, initialIndex, noLoader]);

	const snapWidth = () =>
		scrollerRef.current?.firstElementChild?.getBoundingClientRect().width ?? 1;

	// Open on the tapped episode
	useLayoutEffect(() => {
		if (!visible || !scrollerRef.current) return;
		const el = scrollerRef.current;
		requestAnimationFrame(() => {
			el.scrollLeft = initialIndex * snapWidth();
		});
	}, [visible, initialIndex, enrichedEps.length]);

	const fetchSeason = useCallback(
		async (seasonNum: number) => {
			if (loadingSeasons.current.has(seasonNum)) return;
			loadingSeasons.current.add(seasonNum);
			try {
				const seasonEps = onLoadEpisodeDetails ? await onLoadEpisodeDetails(seasonNum) : null;
				const detailMap = new Map<string, CarouselEpisode>();
				for (const ep of seasonEps ?? []) detailMap.set(epKey(ep.season, ep.episode), ep);
				setEnrichedEps((prev) =>
					prev.map((ep) => {
						if (ep.season !== seasonNum || ep.loaded) return ep;
						const detail = detailMap.get(epKey(ep.season, ep.episode));
						return detail ? { ...detail, loaded: true } : { ...ep, loaded: true };
					}),
				);
			} finally {
				loadingSeasons.current.delete(seasonNum);
			}
		},
		[onLoadEpisodeDetails],
	);

	// Load details for the visible card + the next two
	useEffect(() => {
		if (!visible) return;
		const seasons = new Set<number>();
		for (let i = activeIndex; i <= Math.min(activeIndex + 2, enrichedEps.length - 1); i++) {
			const ep = enrichedEps[i];
			if (ep && !ep.loaded) seasons.add(ep.season);
		}
		seasons.forEach(fetchSeason);
	}, [visible, activeIndex, enrichedEps, fetchSeason]);

	const onScroll = () => {
		const el = scrollerRef.current;
		if (!el) return;
		const pos = el.scrollLeft / snapWidth();
		setScrollPos(pos);
		const idx = Math.round(pos);
		if (idx !== centred.current) {
			centred.current = idx;
			setActiveIndex(idx);
			onIndexChange?.(idx, enrichedEps.length);
		}
	};

	const scrollTo = useCallback((idx: number) => {
		scrollerRef.current?.scrollTo({ left: idx * snapWidth(), behavior: "smooth" });
	}, []);

	useEffect(() => {
		if (!visible) return;
		const onKey = (e: KeyboardEvent) => {
			// The popup on top has the keys: Escape closes only it (nothing while it saves)
			if (confirmTarget) {
				if (e.key === "Escape" && !confirmLoading) setConfirmTarget(null);
				return;
			}
			// Another sheet over the card (Where to Watch) has them too
			if (e.defaultPrevented || !isTopDialog(dialog)) return;
			if (e.key === "Escape") onClose();
			if (e.key === "ArrowRight") scrollTo(Math.min(activeIndex + 1, enrichedEps.length - 1));
			if (e.key === "ArrowLeft") scrollTo(Math.max(activeIndex - 1, 0));
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [
		visible,
		dialog,
		activeIndex,
		enrichedEps.length,
		onClose,
		scrollTo,
		confirmTarget,
		confirmLoading,
	]);

	/** Runs a card's mark / unwatch; its count moves only once that's saved (app parity). A card
	 *  already saving is left alone: the action isn't even started */
	const applyCount = async (key: string, delta: 1 | -1, action: () => Promise<boolean | void>) => {
		if (pendingRef.current.has(key)) return;
		// From the tap: the counts may be read again (with this very watch) before it's done
		const count = (localWatched.get(key) ?? 0) + delta;
		setPending(key, true);
		try {
			if ((await action()) === false) return;
			setLocalWatched((prev) => {
				const next = new Map(prev);
				if (count <= 0) next.delete(key);
				else next.set(key, count);
				return next;
			});
		} finally {
			setPending(key, false);
		}
	};

	const markOne = (ep: CarouselEpisode) => {
		if (!requireOnline()) return;
		void applyCount(epKey(ep.season, ep.episode), 1, () =>
			onMarkWatched(tmdbId, ep.season, ep.episode, ep.runtime),
		);
	};

	// Same gap rule as the app: marking past the next episode offers to backfill
	const handleMark = (ep: CarouselEpisode) => {
		// Offline: nothing is marked, the card stays as it is (popup from requireOnline)
		if (!requireOnline()) return;
		if (pendingRef.current.has(epKey(ep.season, ep.episode))) return;
		if (skipsUnwatched(ep, currentNextEpisode, episodes, localWatched, runBase))
			setConfirmTarget({ season: ep.season, episode: ep.episode });
		else markOne(ep);
	};

	const confirmBackfill = async () => {
		if (!confirmTarget || !requireOnline()) return;
		const key = epKey(confirmTarget.season, confirmTarget.episode);
		if (pendingRef.current.has(key)) return;
		setConfirmLoading(true);
		setPending(key, true);
		try {
			const saved = await onMarkWatchedThrough(
				tmdbId,
				confirmTarget.season,
				confirmTarget.episode,
				new Set([...localWatched].filter(([, n]) => n > runBase).map(([k]) => k)),
			);
			// Nothing saved (the handler said why): the carousel stays where it is
			if (saved === false) return;
			// Mirror the write: the episodes the handler reports, else the whole range
			setLocalWatched((prev) =>
				countsAfterMark(
					prev,
					saved || skipAheadRange(episodes, currentNextEpisode, confirmTarget, prev, runBase),
					runBase,
				),
			);
			// Only part of it was saved: stay, the card is still unwatched
			if (saved && !saved.some((r) => epKey(r.season, r.episode) === key)) return;
		} finally {
			setPending(key, false);
			setConfirmLoading(false);
			setConfirmTarget(null);
		}
		// Caught up through this card: slide on to the next one, or close after the last
		const at = enrichedEps.findIndex(
			(e) => e.season === confirmTarget.season && e.episode === confirmTarget.episode,
		);
		if (at >= 0 && at < enrichedEps.length - 1) scrollTo(at + 1);
		else onClose();
	};

	const confirmLabel = confirmTarget
		? skipAheadLabel(
				skipAheadRange(episodes, currentNextEpisode, confirmTarget, localWatched, runBase),
				confirmTarget,
			)
		: "";

	return createPortal(
		<>
			<AnimatePresence>
				{visible && (
					<motion.div
						ref={setDialog}
						role="dialog"
						aria-modal="true"
						aria-label={`${showTitle} episodes`}
						tabIndex={-1}
						className={`${styles.overlay} outline-none`}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						onClick={onClose}
					>
						<div className={styles.scroller} ref={scrollerRef} onScroll={onScroll}>
							{enrichedEps.map((ep, index) => {
								const key = epKey(ep.season, ep.episode);
								const wc = localWatched.get(key) ?? 0;
								const distance = index - scrollPos;
								const depth = depthOf(distance);
								const side = Math.sign(distance);
								const { scale, share, gaps } = sidePose(distance);
								const blur = depth * SIDE_BLUR;
								const isCurrentNext =
									currentNextEpisode?.season === ep.season &&
									currentNextEpisode?.episode === ep.episode;
								return (
									<div
										key={key}
										className={styles.slide}
										// The one closer to the centre lies on top
										style={{ zIndex: -Math.round(Math.abs(distance)) }}
									>
										<div
											className={`${styles.cardWrapper} ${index !== activeIndex ? styles.sideCard : ""} ${blur > 0.1 ? styles.blurred : ""} [transform:translateX(var(--tx))_scale(var(--sc))]`}
											onClick={(e) => {
												e.stopPropagation();
												// Side card: bring it to the centre instead of acting on it
												if (index !== activeIndex) scrollTo(index);
											}}
											style={cssVars({
												// App sideShift, with the card's CSS width
												"--tx": `calc(${-side} * (var(--card-w) * ${share} - ${gaps * SIDE_GAP}px))`,
												"--sc": scale,
												"--blur": `${blur}px`,
											})}
										>
											{/* A side card is out of the keyboard's reach (the wrapper takes its clicks) */}
											<div className={styles.cardInner} inert={index !== activeIndex}>
												<EpisodeCard
													tmdbId={tmdbId}
													ep={ep}
													showTitle={showTitle}
													showPosterPath={showPosterPath}
													showBackdropPath={showBackdropPath}
													// Rewatch n is a fresh run: watched only once seen more than n times
													isWatched={wc > runBase}
													watchCount={wc}
													isLoaded={!!ep.loaded}
													isMarking={pendingKeys.has(key)}
													markLabel={markWatchedLabel(runBase)}
													// Not aired yet: nothing to watch
													readOnly={readOnly || (!!ep.airDate && ep.airDate > todayStr())}
													onMarkWatched={() => handleMark(ep)}
													onUnwatch={() => {
														if (!requireOnline()) return;
														void applyCount(key, -1, () =>
															onUnmarkWatched(tmdbId, ep.season, ep.episode),
														);
													}}
													onRewatch={() => markOne(ep)}
													onSkip={
														onSkipEpisode && isCurrentNext && !readOnly
															? () => {
																	if (!requireOnline() || pendingRef.current.has(key)) return;
																	setPending(key, true);
																	onSkipEpisode(tmdbId, ep.season, ep.episode).finally(() =>
																		setPending(key, false),
																	);
																}
															: undefined
													}
													onShowPress={onShowPress}
												/>
											</div>
										</div>
									</div>
								);
							})}
						</div>

						{enrichedEps.length > 1 && (
							<>
								<button
									className={`${styles.arrow} ${styles.arrowLeft}`}
									aria-label="Previous episode"
									disabled={activeIndex === 0}
									onClick={(e) => {
										e.stopPropagation();
										scrollTo(activeIndex - 1);
									}}
								>
									<Icon name={IconName.CHEVRON_BACK} size={22} />
								</button>
								<button
									className={`${styles.arrow} ${styles.arrowRight}`}
									aria-label="Next episode"
									disabled={activeIndex >= enrichedEps.length - 1}
									onClick={(e) => {
										e.stopPropagation();
										scrollTo(activeIndex + 1);
									}}
								>
									<Icon name={IconName.CHEVRON_FORWARD} size={22} />
								</button>
								<div className={styles.dotRow}>
									{activeIndex > 0 && <span className={styles.dot} />}
									<span className={`${styles.dot} ${styles.dotActive}`} />
									{activeIndex < enrichedEps.length - 1 && <span className={styles.dot} />}
								</div>
							</>
						)}
					</motion.div>
				)}
			</AnimatePresence>

			<ConfirmModal
				visible={!!confirmTarget}
				title={SKIP_AHEAD_TITLE}
				hideCancel
				image={<ModalArt src={SPEEDSTER_ART} />}
				hint={skipAheadHint(confirmLabel)}
				confirmLabel={skipAheadConfirm(confirmLabel)}
				confirmColor={colors.watchedGreen}
				loading={confirmLoading}
				onConfirm={confirmBackfill}
				secondaryLabel="Just This One"
				onSecondary={() => {
					if (!requireOnline()) return;
					const t = confirmTarget!;

					setConfirmTarget(null);
					markOne({ season: t.season, episode: t.episode } as CarouselEpisode);
				}}
				onClose={() => setConfirmTarget(null)}
			/>
		</>,
		document.body,
	);
}
