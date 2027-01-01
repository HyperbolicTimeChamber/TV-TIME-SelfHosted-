import { useMemo, useEffect, useCallback, useState, useRef } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Timestamp } from "@react-native-firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	useWatchlist,
	EnrichedTrackingItem,
	getCachedCatalogShow,
	prefillCatalog,
	useWatchedEpisodes,
	useWatchedMovies,
	WATCHED_EPISODES_PAGE_SIZE,
	WATCHED_MOVIES_PAGE_SIZE,
	insertWatchedEpisodeCache,
	showWatchedEpisodeRow,
	insertWatchedMovieCache,
	isShowVisible,
	pendingRelease,
	sortByPriority,
	useUpcomingMutations,
	incrementDailyWatch,
	removeWatchedEpisodeCache,
	setWatchedEpisodeCountsCache,
	decrementDailyWatch,
} from "../../../hooks";
import {
	markEpisodeWatched,
	markMovieWatched,
	markSeasonWatchedCF,
	writeEpisodeWatchCount,
	stopWatching,
	removeFromTracking,
	skipRewatchEpisode,
} from "../../../services";
import { removeShowFromCalendarGlobal } from "../../../hooks/useCalendarEpisodes";
import { stopHistoryLoad } from "../../../hooks/watchedHistoryCache";
import {
	emitShowCompleted,
	emitShowRemoved,
	onShowAdded,
	todayStr,
	pickEpisodeTitle,
	isFinaleEpisode,
	adjacentPointer,
} from "../../../utils";
import { findNextEpisodeInCatalog } from "../../../utils/nextEpisode";
import {
	addAiredCards,
	unreachedCount,
	mergeCachedShows,
	promoteShows,
	showCardIds,
	unseenCardIds,
	changedCardCount,
	isBulkCardChange,
	cardEntryMode,
	cardEntryOrder,
	type CardRelease,
} from "../../../utils/watchlistOrder";
import {
	CARD_ENTRY_MAX_PENDING_MS,
	CARD_ENTRY_RUN_MS,
	CardEntryMode,
	HoldSource,
	MediaFilter,
	PENDING_CARD_LIMIT,
	PREV_WATCHED_CACHE_SIZE,
} from "../../../enums";
import { HISTORY_REVEAL_ROWS } from "../../../utils/historyScroll";
import {
	coldStartHistory,
	historyToLoad,
	revealFrom,
	safeHistory,
} from "../../../utils/watchedHistory";
import {
	filterSavedList,
	filterType,
	matchesFilter,
	narrowHistory,
} from "../../../utils/mediaFilter";
import { useMediaFilterStore } from "../../../stores/mediaFilterStore";
import { useRetryOnReconnect } from "../../../hooks/useRetryOnReconnect";
import {
	MediaType,
	CacheKey,
	QueryKey,
	WatchStatus,
	WatchedEpisode,
	WatchedMovie,
} from "../../../types";
import type { WatchlistListItem } from "../../../types/watchlist";
import { hasAired, nextEpisodeAirStamp } from "../../../utils/airTime";
import { fetchEpisodeRuntime } from "../../../services/tmdb";
import { useAuthStore } from "../../../stores";
import { requireOnline } from "../../../utils/requireOnline";
import { batchEndOffsets, staggerFinishTimes } from "../../../utils/stagger";
import { rowKey } from "../../../utils/watchlistList";
import { uniqueRows } from "../../../utils/uniqueRows";
import { holdKey, oncePerKey, savingMarks, savingUnmarks, writeKey } from "../../../utils/savingMarks";
import { skipAheadRange } from "../../../utils/skipAhead";
import { watchlistHold } from "../../../utils/listHold";
import { steadyList } from "../../../utils/steadyList";
import { errorText } from "../../../utils/errorText";
import { withoutSavingRows, type MarkedRow } from "../../../utils/markedRow";

/** Only schedule the air-time re-check for episodes airing within a day */
const AIR_RECHECK_MAX_MS = 86_400_000;
/** Between arming the card glide for cards reaching their air time and showing them: armed in
 *  the same commit as the move, the glide didn't run (the rows jumped) */
const AIR_ARM_LEAD_MS = 120;
/** A card that joined at launch is held until the first load is over, then this long: with the
 *  launch's work still running, the rows took their new place frames before their glide started */
const CARD_RELEASE_QUIET_MS = 500;
/** Longest it's held if the first load never reports finished */
const CARD_RELEASE_MAX_HOLD_MS = 8000;
/** A title the user changed (a mark, an unwatch, a pause): what follows for it this long after shows at once, even while
 *  the list is held still */
const OWN_CHANGE_MS = 15_000;
/** Longest it then waits for the JS thread to go idle */
const CARD_RELEASE_MAX_WAIT_MS = 2000;

const ACTIVE_CACHE_LIMIT = 100;
/** Fewer cards than this on "What's Up Next" → load the next tracking page */
const AUTO_LOAD_MIN_CARDS = 10;

/** Compute remaining aired episodes after nextEp */
function computeRemaining(item: EnrichedTrackingItem, today: string): number | null {
	const nextEp = item.nextEpisode;
	const catalog = item.catalogShow;
	if (!nextEp || !catalog?.seasons) return null;
	let count = 0;
	const now = Date.now();
	for (const s of catalog.seasons) {
		if (s.seasonNumber < nextEp.season) continue;
		for (const e of s.episodes) {
			if (s.seasonNumber === nextEp.season && e.episodeNumber <= nextEp.episode) continue;
			// Same aired test as the card's own visibility (exact time first, else the day): a
			// sibling released with the next episode counts the moment that one shows
			if (hasAired(e.airStamp, e.airDate, today, now)) count++;
		}
	}
	return count > 0 ? count : null;
}

/** Build a flat card item with all computed fields baked in */
function buildCardItem(item: EnrichedTrackingItem, today: string) {
	const nextEp = item.nextEpisode;
	const catalog = item.catalogShow;
	const catalogSeason = nextEp
		? catalog?.seasons?.find((s: any) => s.seasonNumber === nextEp.season)
		: undefined;
	const catalogEp = catalogSeason?.episodes?.find((e: any) => e.episodeNumber === nextEp?.episode);

	const nextNext =
		nextEp && catalog ? findNextEpisodeInCatalog(catalog, nextEp.season, nextEp.episode) : null;

	return {
		...item,
		// Catalog first: the tracking doc's name is copied at mark time and goes stale when TMDB
		// corrects a title; the catalog is healed from fresh TMDB seasons (healCatalogSeason)
		nextEpisodeName: pickEpisodeTitle(catalogEp?.title, item.nextEpisodeName),
		nextEpisodeAirDate: item.nextEpisodeAirDate ?? catalogEp?.airDate ?? null,
		nextEpisodeRuntime: catalogEp?.runtime || 0,
		releaseDate: item.releaseDate ?? catalog?.releaseDate ?? null,
		director: catalog?.credits?.directors?.[0] ?? null,
		remaining: computeRemaining(item, today),
		// Pre-computed next-next for optimistic mark watched
		nextNextEpisode: nextNext ? { season: nextNext.season, episode: nextNext.episode } : null,
		nextNextEpisodeName: nextNext?.title ?? null,
		nextNextEpisodeAirDate: nextNext?.airDate ?? null,
		nextNextEpisodeRuntime: nextNext?.runtime ?? 0,
		// Only mark as last episode if catalog is available to confirm — prevents premature COMPLETED
		isLastEpisode: nextEp != null && catalog != null && !nextNext,
		// TMDB's explicit finale marker only (the last listed episode may just be the latest)
		isSeasonFinale: isFinaleEpisode(catalogEp),
	};
}

/** A card leaving "What's Up Next" this soon after its mark left because of it (the listener
 *  confirming the write takes a round trip; generous for a slow network) */
const JUST_MARKED_MS = 20_000;

/** A mark's client time vs the priority Firestore stores for it (a server timestamp may lag) */
const PROMOTE_CLOCK_SKEW_MS = 5000;

export type CardItem = ReturnType<typeof buildCardItem>;
/** A card saved with the watchlist before its episode was out */
type PendingCard = CardRelease & { card: CardItem };

/**
 * Daily reorder: cached cards whose next episode has aired since the cache was
 * written move to the top (any gap length). Their `remaining` is nulled — the
 * cache has no catalog; the live listener refills it.
 */
function reorderCachedList(
	list: CacheableWatchlistListItem[],
	today: string,
): CacheableWatchlistListItem[] {
	const prevWatchedHeader = list.find(
		(i) => i.type === "sectionHeader" && i.title === "Previously Watched",
	);
	const upNextHeader = list.find((i) => i.type === "sectionHeader" && i.title === "What's Up Next");
	const prevWatched = list.filter((i) => i.type === "watchedEpisode" || i.type === "watchedMovie");
	const showCards = list.filter((i) => i.type === "show") as Array<{
		type: "show";
		card: any;
	}>;

	const promoted: typeof showCards = [];
	const rest: typeof showCards = [];

	for (const item of showCards) {
		const card = item.card;
		const airDate = card.nextEpisodeAirDate;
		if (airDate && airDate <= today && card.nextEpisode) {
			promoted.push({
				...item,
				card: { ...card, remaining: null },
			});
		} else {
			rest.push(item);
		}
	}

	// Sort promoted by airDate desc (most recent first)
	promoted.sort((a, b) => {
		const dateA = a.card.nextEpisodeAirDate || "";
		const dateB = b.card.nextEpisodeAirDate || "";
		return dateB.localeCompare(dateA);
	});

	const result: CacheableWatchlistListItem[] = [];
	if (prevWatchedHeader && prevWatched.length > 0) {
		result.push(prevWatchedHeader);
		result.push(...prevWatched);
	}
	const allShows = [...promoted, ...rest];
	if (allShows.length > 0) {
		result.push(upNextHeader ?? { type: "sectionHeader", title: "What's Up Next" });
		result.push(...allShows);
	}
	return result;
}

/** Serializable list item for caching */
export type CacheableWatchlistListItem =
	| { type: "sectionHeader"; title: string }
	| { type: "show"; card: CardItem }
	| {
			type: "watchedEpisode";
			episode: WatchedEpisode;
			showTitle: string;
			posterPath: string | null;
			tmdbId: number;
	  }
	| {
			type: "watchedMovie";
			movie: WatchedMovie;
			showTitle: string;
			posterPath: string | null;
			tmdbId: number;
	  };

/** Rows and what they show that a change can animate (order, cards' episodes, watch counts) */
function listShapeKey(list: readonly CacheableWatchlistListItem[]): string {
	return list
		.map((i) =>
			i.type === "sectionHeader"
				? `h${i.title}`
				: i.type === "show"
					? `s${i.card.tmdbId}:${i.card.nextEpisode?.season ?? 0}-${i.card.nextEpisode?.episode ?? 0}`
					: i.type === "watchedEpisode"
						? `e${i.episode.id}:${i.episode.watchCount ?? 0}`
						: `m${i.movie.id}:${i.movie.watchCount ?? 0}`,
		)
		.join("|");
}

type PrevItem =
	| { kind: MediaType.TV; ep: WatchedEpisode; time: number }
	| { kind: MediaType.MOVIE; movie: WatchedMovie; time: number };

/**
 * The Previously Watched rows a list shows, from one set of history pages (all, or one type's).
 * `windowKey` names the set: another one starts over at its own opening rows
 */
function useHistoryWindow(
	pages: { eps: PrevItem[]; movies: PrevItem[]; hasMoreEps: boolean; hasMoreMovies: boolean },
	allLoading: boolean,
	windowKey: MediaFilter,
) {
	const { eps, movies, hasMoreEps, hasMoreMovies } = pages;
	// Only rows whose chronological place is confirmed (see safeHistory), oldest first
	const safe = useMemo(
		() => safeHistory(eps, movies, hasMoreEps, hasMoreMovies),
		[eps, movies, hasMoreEps, hasMoreMovies],
	);
	// The rows the list opens with: what a cold start has, as saved with it. More may be loaded (utils/historyScroll)
	const openingRows = useMemo(
		() =>
			coldStartHistory(
				eps,
				movies,
				hasMoreEps,
				hasMoreMovies,
				WATCHED_EPISODES_PAGE_SIZE,
				WATCHED_MOVIES_PAGE_SIZE,
			).slice(-PREV_WATCHED_CACHE_SIZE),
		[eps, movies, hasMoreEps, hasMoreMovies],
	);
	// The oldest row shown stays the oldest: in a window of the newest rows an unwatched row pulled the next-older one
	// in at the top (and a mark pushed the top one out) — a row appearing / going above the view, which the list
	// answered by scrolling. Rows newer than this all show; it moves only when older ones are let in
	const [shown, setShown] = useState<{ key: MediaFilter; from: number } | null>(null);
	const shownFrom = shown?.key === windowKey ? shown.from : null;
	if (shownFrom === null && !allLoading && openingRows.length > 0)
		setShown({ key: windowKey, from: openingRows[0].time });
	// Already ascending: newest at the bottom
	const items = useMemo(
		() => (shownFrom === null ? openingRows : safe.filter((i) => i.time >= shownFrom)),
		[shownFrom, openingRows, safe],
	);
	const reveal = useCallback(
		() =>
			setShown((cur) =>
				cur === null
					? cur
					: { key: cur.key, from: revealFrom(safe, cur.from, HISTORY_REVEAL_ROWS) },
			),
		[safe],
	);
	return { items, hidden: shownFrom === null ? 0 : safe.length - items.length, reveal };
}

export function useWatchlistData(userId: string | undefined) {
	// The Home filter: one more input to this pipeline. "All" leaves every value as it was
	const filter = useMediaFilterStore((s) => s.filter);
	const activeType = filterType(filter);
	const {
		items,
		pageItems,
		typed,
		requestType,
		loading,
		loadMore: loadMoreTracking,
		loadingMore: loadingMoreTracking,
		hasMore: hasMoreTracking,
		removeItem,
		healShown,
	} = useWatchlist(userId);

	const {
		episodes: watchedEps,
		loading: watchedEpsLoading,
		loadMore: loadMoreEps,
		loadingMore: loadingMoreEps,
		hasMore: hasMoreEps,
	} = useWatchedEpisodes(userId);
	const {
		movies: watchedMovies,
		loading: watchedMoviesLoading,
		loadMore: loadMoreMovies,
		loadingMore: loadingMoreMovies,
		hasMore: hasMoreMovies,
	} = useWatchedMovies(userId);

	const queryClient = useQueryClient();
	const { removeShowFromUpcoming } = useUpcomingMutations();
	const [updatingShows, setUpdatingShows] = useState<Map<number, string>>(new Map());
	// Marked episodes' Previously Watched rows, kept off the list while their cards are still green
	const [markedRows, setMarkedRows] = useState<ReadonlyMap<number, MarkedRow<WatchedEpisode>>>(
		new Map(),
	);
	const watchedEpsRef = useRef(watchedEps);
	watchedEpsRef.current = watchedEps;
	// Optimistic card patches applied after Firestore write, before listener re-enriches
	const [optimisticCards, setOptimisticCards] = useState<Map<number, Partial<CardItem>>>(new Map());
	// Shows just marked → top of the list at once (tmdbId → when), before Firestore confirms the
	// new priority (~a round trip). The saved list carries it too: closing the app in that window
	// brought the card back in its old spot on the next launch, then it jumped up
	const [promoted, setPromoted] = useState<ReadonlyMap<number, number>>(new Map());
	// Bumped on every mark that lifts a card — the list animates card moves only right after one
	const [promotions, setPromotions] = useState(0);
	const promote = useCallback((tmdbId: number) => {
		setPromoted((prev) => new Map(prev).set(tmdbId, Date.now()));
		setPromotions((n) => n + 1);
	}, []);
	const unpromote = useCallback((tmdbId: number) => {
		setPromoted((prev) => {
			if (!prev.has(tmdbId)) return prev;
			const next = new Map(prev);
			next.delete(tmdbId);
			return next;
		});
	}, []);
	// Cards a mark just took off "What's Up Next" (nothing aired left to watch): hidden at once,
	// so the card leaves from where it is — lifted to the top until Firestore confirmed, it sat
	// there a round trip before going. Cleared once the live list drops it too, or the write fails
	const [leftUpNext, setLeftUpNext] = useState<ReadonlySet<number>>(new Set());
	const keepInUpNext = useCallback((tmdbId: number) => {
		setLeftUpNext((prev) => {
			if (!prev.has(tmdbId)) return prev;
			const next = new Set(prev);
			next.delete(tmdbId);
			return next;
		});
	}, []);
	// Titles just marked / unwatched from the list (tmdbId → when): a card or row that leaves or
	// joins the list soon after is that change's doing, and the list animates it (grow / shrink)
	const justMarked = useRef(new Map<number, number>());
	// Bumped by each noted change, before the list data moves: the list arms its card glide on
	// it (a transition switched on in the same commit as the move didn't animate it)
	const [listChangeArm, setListChangeArm] = useState(0);
	// Titles just paused / removed from the list (a long press): the card itself shrinks away,
	// not a mark's green "Watched" banner
	const justLeft = useRef(new Set<number>());
	/** A card about to join by itself (aired, synced) */
	const noteCardJoin = useCallback((tmdbId: number) => {
		justMarked.current.set(tmdbId, Date.now());
		justLeft.current.delete(tmdbId);
		setListChangeArm((n) => n + 1);
	}, []);
	const ownChanges = useRef(new Map<number, number>());
	/** The user is changing this title */
	const noteListChange = useCallback(
		(tmdbId: number) => {
			ownChanges.current.set(tmdbId, Date.now());
			noteCardJoin(tmdbId);
		},
		[noteCardJoin],
	);
	/** Cards still drawn though they left the list (held still, see steadyList): nothing to mark on them */
	const goneCards = useRef<ReadonlySet<number>>(new Set());
	const wasJustMarked = useCallback(
		(tmdbId: number) => Date.now() - (justMarked.current.get(tmdbId) ?? 0) < JUST_MARKED_MS,
		[],
	);
	// Titles whose tracking doc has loaded this session (kept after a removal: it was reached).
	// `reachedAny`: also the ones only the filter's sets hold
	const reachedIds = useRef(new Set<number>());
	const reachedAny = useRef(new Set<number>());
	const noteLeftList = useCallback(
		(tmdbId: number) => {
			// Removed here: its saved copy must not come back, loaded page or not
			reachedIds.current.add(tmdbId);
			noteListChange(tmdbId);
			justLeft.current.add(tmdbId);
		},
		[noteListChange],
	);
	const wasJustLeft = useCallback(
		(tmdbId: number) => justLeft.current.has(tmdbId) && wasJustMarked(tmdbId),
		[wasJustMarked],
	);
	// Pointer (`season-episode`) each patch was made from — the listener moving it anywhere else
	// (an unwatch, another screen) means the patch is stale
	const optimisticFrom = useRef(new Map<number, string>());

	// --- Cache: store and restore the display list directly ---
	const [cachedList, setCachedList] = useState<CacheableWatchlistListItem[] | null>(null);
	const [reordering, setReordering] = useState(false);
	const cacheRestored = useRef(false);
	// The saved list's show cards (tmdb ids), set once at restore
	const savedShowIds = useRef<ReadonlySet<number>>(new Set());
	// The saved list's cards, until the live pages have caught up with it (null after)
	const [savedCardIds, setSavedCardIds] = useState<ReadonlySet<number> | null>(null);

	useEffect(() => {
		if (!userId || cacheRestored.current) return;
		AsyncStorage.getItem(CacheKey.WATCHLIST_ACTIVE).then((raw) => {
			if (!raw) {
				cacheRestored.current = true;
				return;
			}
			try {
				const cached = JSON.parse(raw);
				if (cached.userId !== userId || !cached.list?.length) {
					cacheRestored.current = true;
					return;
				}

				const today = todayStr();
				// Episodes that came out while the app was closed: drawn with the first frame
				const pending: PendingCard[] = cached.pending ?? [];
				const isOut = (p: PendingCard) => hasAired(p.airStamp, p.airDate, today);
				const aired = pending
					.filter(isOut)
					.sort((a, b) => (b.airDate ?? "").localeCompare(a.airDate ?? ""))
					.map((p) => ({ type: "show" as const, card: { ...p.card, remaining: null } }));
				const savedList: CacheableWatchlistListItem[] = addAiredCards<CacheableWatchlistListItem>(
					cached.list,
					aired,
					{ type: "sectionHeader", title: "What's Up Next" },
				);
				if (cached.date === today) {
					// Same day — use cache as-is
					setCachedList(savedList);
					savedShowIds.current = showCardIds(savedList);
					setSavedCardIds(savedShowIds.current);
				} else {
					// Different day — reorder: promote newly-airable shows to top
					setReordering(true);
					const reordered = reorderCachedList(savedList, today);
					setCachedList(reordered);
					savedShowIds.current = showCardIds(reordered);
					setSavedCardIds(savedShowIds.current);
					// Persist with today's date
					AsyncStorage.setItem(
						CacheKey.WATCHLIST_ACTIVE,
						JSON.stringify({
							userId,
							date: today,
							list: reordered,
							pending: pending.filter((p) => !isOut(p)),
						}),
					).catch(() => {});
					setReordering(false);
				}
			} catch {}
			cacheRestored.current = true;
		});
	}, [userId]);

	// Last session's confirmation that no tracking page is left — until this session's own
	// listeners confirm it, the list can already show the caught-up state instead of skeletons
	const [cachedExhausted, setCachedExhausted] = useState(false);
	useEffect(() => {
		if (!userId) return;
		AsyncStorage.getItem(CacheKey.WATCHLIST_EXHAUSTED)
			.then((raw) => {
				if (!raw) return;
				const cached = JSON.parse(raw);
				if (cached.userId === userId && cached.exhausted === true) setCachedExhausted(true);
			})
			.catch(() => {});
	}, [userId]);

	// --- Computed data from Firestore ---
	const showMap = useMemo(() => {
		const map = new Map<number, EnrichedTrackingItem>();
		for (const item of items) map.set(item.tmdbId, item);
		return map;
	}, [items]);

	/** Rewatch floor: no episode goes below the rewatch count (any status — the rewatch number
	 *  is the lowest count). − / swipe / Unwatch stop there; only the show page can go lower,
	 *  behind a "Reduce Rewatch" confirmation */
	const rewatchFloor = useCallback(
		(tmdbId: number) => showMap.get(tmdbId)?.rewatchCount ?? 0,
		[showMap],
	);

	/**
	 * Where a watch count change on one episode moves the watchlist pointer, by the run rule
	 * (adjacentPointer): an episode (with what its card shows), null (stays), or undefined when
	 * the show / its episode order isn't loaded, or it's completed → writeEpisodeWatchCount's
	 * legacy "back to this episode at a real 0". No reads: status, rewatch number, pointer and
	 * episode order are all cached
	 */
	const pointerFor = useCallback(
		(tmdbId: number, season: number, episode: number, from: number, to: number) => {
			const item = showMap.get(tmdbId);
			if (!item) return undefined;
			const status = item.status;
			const run =
				status === WatchStatus.WATCHING || status === WatchStatus.PAUSED
					? 1
					: status === WatchStatus.REWATCHING || status === WatchStatus.PAUSED_REWATCH
						? (item.rewatchCount ?? 0) + 1
						: null;
			if (run === null) return undefined;
			const catalog = item.catalogShow ?? getCachedCatalogShow(tmdbId, MediaType.TV);
			if (!catalog?.seasons?.length) return undefined;
			const seasons = catalog.seasons
				.filter((s) => s.seasonNumber > 0)
				.sort((x, y) => x.seasonNumber - y.seasonNumber);
			const order = seasons.flatMap((s) =>
				s.episodes.map((e) => ({ season: s.seasonNumber, episode: e.episodeNumber })),
			);
			// Right after a mark the card is ahead of the listener: unwatching then left the pointer where the mark put it
			const at = optimisticCards.get(tmdbId)?.nextEpisode ?? item.nextEpisode;
			const target = adjacentPointer(order, at, { season, episode }, from, to, run);
			if (!target) return null;
			const info = seasons
				.find((s) => s.seasonNumber === target.season)
				?.episodes.find((e) => e.episodeNumber === target.episode);
			return { ...target, name: info?.title ?? null, airDate: info?.airDate ?? null };
		},
		[showMap, optimisticCards],
	);

	/** An unwatch moved the pointer back: a mark's patch must not keep showing what came after it */
	const dropCardPatch = useCallback((tmdbId: number) => {
		optimisticFrom.current.delete(tmdbId);
		setOptimisticCards((prev) => {
			if (!prev.has(tmdbId)) return prev;
			const next = new Map(prev);
			next.delete(tmdbId);
			return next;
		});
	}, []);

	/** Count a mark brings an episode to when the exact one isn't cached (see
	 *  insertWatchedEpisodeCache): the run under way (rewatch n → n + 1), else a first watch */
	const markedCount = useCallback(
		(tmdbId: number) => {
			const it = showMap.get(tmdbId);
			return it?.status === WatchStatus.REWATCHING || it?.status === WatchStatus.PAUSED_REWATCH
				? (it.rewatchCount ?? 0) + 1
				: 1;
		},
		[showMap],
	);

	// Re-check visibility when the next not-yet-aired episode reaches its air time (within a day)
	const [airClock, setAirClock] = useState(0);
	// Cards that reached their air time together, waiting to come in one at a time (the entry
	// queue below); a catch-up of WATCHLIST_BULK_CHANGE_CARDS or more comes in as one swap instead
	const [airQueue, setAirQueue] = useState<ReadonlySet<number>>(new Set());
	useEffect(() => {
		const now = Date.now();
		let next = Infinity;
		let showTimer: ReturnType<typeof setTimeout> | undefined;
		for (const item of items) {
			const stamp = nextEpisodeAirStamp(item.nextEpisode, item.catalogShow);
			const t = stamp ? Date.parse(stamp) : NaN;
			if (t > now && t < next) next = t;
		}
		if (next - now > AIR_RECHECK_MAX_MS) return;
		const timer = setTimeout(
			() => {
				// Cards this re-check brings into "What's Up Next" wait in the entry queue, which lets
				// them in one at a time (each grows in); a catch-up comes in as one swap
				const joining = items
					.filter((item) => {
						if (!isShowVisible(item)) return false;
						const stamp = nextEpisodeAirStamp(item.nextEpisode, item.catalogShow);
						const t = stamp ? Date.parse(stamp) : NaN;
						return t > now;
					})
					.map((item) => item.tmdbId);
				if (cardEntryMode(joining.length) === CardEntryMode.STAGED) {
					setAirQueue((prev) => new Set([...prev, ...joining]));
				}
				showTimer = setTimeout(() => setAirClock((c) => c + 1), AIR_ARM_LEAD_MS);
			},
			next - now + 1000,
		);
		return () => {
			clearTimeout(timer);
			clearTimeout(showTimer);
		};
	}, [items, airClock, noteListChange]);

	// "All": the loaded pages' titles, plus any just marked from further down (a filtered view's
	// card that the write is moving to the top)
	const allItems = useMemo(() => {
		if (pageItems === items || promoted.size === 0) return pageItems;
		const onPages = new Set(pageItems.map((i) => i.id));
		const lifted = items.filter((i) => !onPages.has(i.id) && promoted.has(i.tmdbId));
		return lifted.length === 0 ? pageItems : [...pageItems, ...lifted];
	}, [items, pageItems, promoted]);
	const sortedActive = useMemo(() => {
		const visible = allItems.filter((item) => isShowVisible(item));
		return sortByPriority(visible);
		// airClock: re-filter once an episode's air time passes
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [allItems, airClock]);
	// The picked type's titles, wherever they sort
	const typeActive = useMemo(() => {
		if (activeType === null) return null;
		return sortByPriority(
			items.filter((item) => matchesFilter(item.mediaType, filter) && isShowVisible(item)),
		);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [items, airClock, filter]);

	// --- Build the display list with all fields baked in ---
	const today = todayStr();

	const epHistory = useMemo<PrevItem[]>(
		() =>
			withoutSavingRows(watchedEps, markedRows, updatingShows).map((ep) => ({
				kind: MediaType.TV,
				ep,
				time: ep.lastWatchedAt?.toMillis?.() || 0,
			})),
		[watchedEps, markedRows, updatingShows],
	);
	const movieHistory = useMemo<PrevItem[]>(
		() =>
			watchedMovies.map((movie) => ({
				kind: MediaType.MOVIE,
				movie,
				time: movie.lastWatchedAt?.toMillis?.() || 0,
			})),
		[watchedMovies],
	);
	const allLoading = loading || watchedEpsLoading || watchedMoviesLoading;

	const allHistory = useMemo(
		() => ({ eps: epHistory, movies: movieHistory, hasMoreEps, hasMoreMovies }),
		[epHistory, movieHistory, hasMoreEps, hasMoreMovies],
	);
	// The picked type's history alone: nothing waits for, or loads, the other type
	const viewHistory = useMemo(
		() => narrowHistory(epHistory, movieHistory, hasMoreEps, hasMoreMovies, filter),
		[epHistory, movieHistory, hasMoreEps, hasMoreMovies, filter],
	);
	const all = useHistoryWindow(allHistory, allLoading, MediaFilter.ALL);
	const typeWindow = useHistoryWindow(viewHistory, allLoading, filter);
	const view = activeType === null ? all : typeWindow;
	const prevWatchedItems = all.items;
	const viewPrevItems = view.items;

	// Previously Watched rows of a title that's neither on a loaded watchlist page nor in the
	// catalog cache drew a blank card (e.g. marked from its page, its tracking page not loaded).
	// Fill its catalog once — cached + persisted, so later launches label it with no read — then
	// rebuild the list
	const [catalogFillTick, setCatalogFillTick] = useState(0);
	useEffect(() => {
		// Not before the first load: the cards' titles come in one read, and it waited for each of these
		if (allLoading) return;
		for (const item of new Set([...prevWatchedItems, ...viewPrevItems])) {
			const [id, type] =
				item.kind === MediaType.MOVIE
					? [item.movie.tmdbId, MediaType.MOVIE]
					: [item.ep.tmdbShowId, MediaType.TV];
			if (showMap.has(id) || getCachedCatalogShow(id, type)) continue;
			prefillCatalog(id, type).then((catalog) => {
				if (catalog) setCatalogFillTick((t) => t + 1);
			});
		}
	}, [allLoading, prevWatchedItems, viewPrevItems, showMap]);

	const buildList = useCallback(
		(history: PrevItem[], active: EnrichedTrackingItem[]): CacheableWatchlistListItem[] => {
			const result: CacheableWatchlistListItem[] = [];
			if (history.length > 0) {
				result.push({ type: "sectionHeader", title: "Previously Watched" });
				for (const item of history) {
					if (item.kind === MediaType.MOVIE) {
						const show = showMap.get(item.movie.tmdbId);
						const cat = show ? null : getCachedCatalogShow(item.movie.tmdbId, MediaType.MOVIE);
						result.push({
							type: "watchedMovie",
							movie: item.movie,
							showTitle: show?.title ?? cat?.title ?? (item.movie as any).title ?? "",
							posterPath:
								show?.posterPath ?? cat?.posterPath ?? (item.movie as any).posterPath ?? null,
							tmdbId: item.movie.tmdbId,
						});
					} else {
						const show = showMap.get(item.ep.tmdbShowId);
						const cat = show ? null : getCachedCatalogShow(item.ep.tmdbShowId, MediaType.TV);
						result.push({
							type: "watchedEpisode",
							episode: item.ep,
							showTitle: show?.title ?? cat?.title ?? "",
							posterPath: show?.posterPath ?? cat?.posterPath ?? null,
							tmdbId: item.ep.tmdbShowId,
						});
					}
				}
			}
			if (active.length > 0) {
				result.push({ type: "sectionHeader", title: "What's Up Next" });
				for (const item of active.slice(0, ACTIVE_CACHE_LIMIT)) {
					result.push({ type: "show", card: buildCardItem(item, today) });
				}
			}
			return result;
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps -- catalogFillTick: rebuild once a fill lands
		[showMap, today, catalogFillTick],
	);
	const liveList = useMemo(
		() => (allLoading ? [] : buildList(prevWatchedItems, sortedActive)),
		[allLoading, buildList, prevWatchedItems, sortedActive],
	);

	const orderedLive = useMemo(() => promoteShows(liveList, promoted), [liveList, promoted]);
	// What the filtered list is made of. Kept apart from orderedLive, which is what gets saved
	const viewLive = useMemo(() => {
		if (typeActive === null) return orderedLive;
		return allLoading ? [] : promoteShows(buildList(viewPrevItems, typeActive), promoted);
	}, [typeActive, orderedLive, allLoading, buildList, viewPrevItems, promoted]);

	// Firestore's own order has caught up (priority at least the mark's) → drop the promotion
	useEffect(() => {
		if (promoted.size === 0) return;
		for (const [tmdbId, at] of promoted) {
			const live = items.find((i) => i.tmdbId === tmdbId);
			const ms = live?.priorityDate?.toMillis?.() ?? 0;
			if (!live || ms >= at - PROMOTE_CLOCK_SKEW_MS) unpromote(tmdbId);
		}
	}, [items, promoted, unpromote]);

	// The live pages have caught up with last session's list (or there are no more pages): the
	// saved cards can stop holding the bottom of the list
	const reachedCount = useMemo(() => {
		for (const i of pageItems) reachedIds.current.add(i.tmdbId);
		return reachedIds.current.size;
	}, [pageItems]);
	const reachedAnyCount = useMemo(() => {
		for (const i of items) reachedAny.current.add(i.tmdbId);
		return reachedAny.current.size;
	}, [items]);
	// Saved cards whose page hasn't loaded yet. Counted by id, not by how many cards are shown: a
	// card marked off made the live list one short of the saved one for good, the session never
	// "caught up", the saved copy came back with its old episode and the list was never saved
	// again (a restart showed it too, and its tap counted the episode twice)
	const unreachedSaved = useMemo(
		() => unreachedCount(savedShowIds.current, reachedIds.current),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- refs, versioned by these
		[reachedCount, cachedList],
	);
	const liveCaughtUp = !hasMoreTracking || unreachedSaved === 0;

	// --- Persist list cache when live data updates (only cached tier, not volatile) ---
	useEffect(() => {
		if (!userId || allLoading || orderedLive.length === 0) return;
		// Live shows still arriving: saving now would shrink the saved list to the first pages
		if (cachedList && !liveCaughtUp) return;

		// Cache: newest PREV_WATCHED_CACHE_SIZE watched items + the show cards
		const cacheList: CacheableWatchlistListItem[] = [];
		// Only rows a cold start loads too: this session's history pages can hold more than a
		// fresh first page (a mark adds its row), and a saved row the live list then lacked
		// vanished above the view a moment after launch — the list jumped by a row
		const freshRows = new Set<WatchedEpisode | WatchedMovie>(
			coldStartHistory(
				epHistory,
				movieHistory,
				hasMoreEps,
				hasMoreMovies,
				WATCHED_EPISODES_PAGE_SIZE,
				WATCHED_MOVIES_PAGE_SIZE,
			).map((i) => (i.kind === MediaType.TV ? i.ep : i.movie)),
		);
		const cachedWatchedItems = orderedLive.filter(
			(i) =>
				(i.type === "watchedEpisode" && freshRows.has(i.episode)) ||
				(i.type === "watchedMovie" && freshRows.has(i.movie)),
		);
		const cachedOnly = cachedWatchedItems.slice(-PREV_WATCHED_CACHE_SIZE);
		if (cachedOnly.length > 0) {
			cacheList.push({ type: "sectionHeader", title: "Previously Watched" });
			cacheList.push(...cachedOnly);
		}
		// Show cards without catalogShow (too big to persist)
		const showItems = orderedLive.filter((i) => i.type === "show");
		if (showItems.length > 0) {
			cacheList.push({ type: "sectionHeader", title: "What's Up Next" });
			for (const item of showItems) {
				if (item.type === "show") {
					const { catalogShow: _catalogShow, ...rest } = item.card;
					cacheList.push({ type: "show" as const, card: rest as CardItem });
				}
			}
		}

		// Cards not out yet, ready for a launch after they air
		const pending: PendingCard[] = pageItems
			.flatMap((item) => {
				const release = pendingRelease(item);
				if (!release) return [];
				const { catalogShow: _catalogShow, ...card } = buildCardItem(item, todayStr());
				return [{ ...release, card: card as CardItem }];
			})
			.sort((a, b) => (a.airDate ?? "~").localeCompare(b.airDate ?? "~"))
			.slice(0, PENDING_CARD_LIMIT);

		AsyncStorage.setItem(
			CacheKey.WATCHLIST_ACTIVE,
			JSON.stringify({ userId, date: todayStr(), list: cacheList, pending }),
		).catch(() => {});
		if (cachedList) setCachedList(null);
	}, [
		userId,
		allLoading,
		orderedLive,
		pageItems,
		cachedList,
		liveCaughtUp,
		epHistory,
		movieHistory,
		hasMoreEps,
		hasMoreMovies,
	]);

	// Confirmed by the live listeners: first load done, no page pending, none left
	const liveExhausted = !allLoading && !loadingMoreTracking && !hasMoreTracking;
	useEffect(() => {
		if (!userId || allLoading || loadingMoreTracking) return;
		AsyncStorage.setItem(
			CacheKey.WATCHLIST_EXHAUSTED,
			JSON.stringify({ userId, exhausted: !hasMoreTracking }),
		).catch(() => {});
	}, [userId, allLoading, loadingMoreTracking, hasMoreTracking]);

	// A card the saved list didn't have (its episode aired while the app was closed) grows in like
	// one reaching its air time. While it's held the list has its glide on (cardsHeld), so the rows
	// can move with it when it's let through a moment later; shown at once, they jumped (AIR_ARM_LEAD_MS)
	const [releasedCards, setReleasedCards] = useState<ReadonlySet<number>>(new Set());
	const heldCards = useMemo(() => {
		const unseen = unseenCardIds(savedCardIds, releasedCards, orderedLive);
		if (unseen.size === 0 || !savedCardIds) return unseen;
		// A big catch-up isn't held: the whole change lands as one list swap (WATCHLIST_BULK_CHANGE_CARDS)
		const changes = changedCardCount(savedCardIds, showCardIds(orderedLive), liveCaughtUp);
		return isBulkCardChange(changes) ? new Set<number>() : unseen;
	}, [savedCardIds, releasedCards, orderedLive, liveCaughtUp]);
	const firstLoadDone = !allLoading && liveCaughtUp;

	// --- Entry queue: cards joining together come in one at a time ---
	// Waiting: the launch's held cards and the ones that reached their air time together, in list
	// order (cardEntryOrder: top first; ones the live list lost are dropped). Each is let through
	// alone: noted (its grow-in + the rows' glide arm), shown, then the list is held still for its
	// run (CARD_ENTRY_RUN_MS, `entryRun`) — anything that changes meanwhile (a live update, the
	// user's own mark / unwatch) is shown when the run is over, and the next card waits a further
	// run if that changed the list. Five or more waiting come in at once (one swap). A queue that
	// keeps restarting lets everything in after CARD_ENTRY_MAX_PENDING_MS
	const liveCardIds = useMemo(
		() => new Set([...showCardIds(orderedLive), ...showCardIds(viewLive)]),
		[orderedLive, viewLive],
	);
	const pendingEntry = useMemo(() => {
		const all = new Set(heldCards);
		for (const id of airQueue) if (liveCardIds.has(id)) all.add(id);
		return all;
	}, [heldCards, airQueue, liveCardIds]);
	// Top of the list on screen first; cards the filter hides still get their turn
	const entryOrder = useMemo(
		() => [
			...new Set(
				cardEntryOrder(
					pendingEntry,
					viewLive === orderedLive ? orderedLive : [...viewLive, ...orderedLive],
				),
			),
		],
		[pendingEntry, orderedLive, viewLive],
	);
	const entryKey = entryOrder.join();
	const [entryRun, setEntryRun] = useState<number | null>(null);
	const entryToken = useRef(0);
	/** The list changed while the last run held it still: the next card waits a run */
	const changedDuringRun = useRef(false);
	/** When the list last changed shape (set below, where the shown list is worked out) */
	const shapeChangedAt = useRef(0);
	/** Launch held cards wait for the first load before the first one comes in */
	const launchStarted = useRef(false);
	// Added by the user (Search, an info page, a list): theirs like a mark, so neither the still list nor the entry queue
	// makes it wait. The add takes a moment to save: back on the list by then, scrolling it kept the card out
	const [lastAdded, setLastAdded] = useState<{ tmdbId: number; at: number } | null>(null);
	useEffect(
		() =>
			onShowAdded(({ tmdbId }) => {
				noteListChange(tmdbId);
				setReleasedCards((prev) => new Set(prev).add(tmdbId));
				setLastAdded({ tmdbId, at: Date.now() });
			}),
		[noteListChange],
	);
	// Read in the effect below through a ref: the set is rebuilt on every live update, and as a
	// dependency it restarted the wait each time
	const heldRef = useRef(heldCards);
	heldRef.current = heldCards;
	const letIn = useCallback((ids: readonly number[]) => {
		setAirQueue((prev) => {
			if (!ids.some((id) => prev.has(id))) return prev;
			const next = new Set(prev);
			for (const id of ids) next.delete(id);
			return next;
		});
		setReleasedCards((prev) => new Set([...prev, ...ids]));
	}, []);
	useEffect(() => {
		if (!entryKey || entryRun !== null) return;
		const ids = entryKey.split(",").map(Number);
		const launchWait = !launchStarted.current && ids.some((id) => heldRef.current.has(id));
		const delay = launchWait
			? firstLoadDone
				? CARD_RELEASE_QUIET_MS
				: CARD_RELEASE_MAX_HOLD_MS
			: changedDuringRun.current
				? CARD_ENTRY_RUN_MS
				: 0;
		let idle: number | undefined;
		let armed: ReturnType<typeof setTimeout> | undefined;
		const begin = () => {
			// Not under the user's finger: once the list is left alone
			const busyFor = watchlistHold.quietIn();
			if (busyFor > 0) {
				armed = setTimeout(begin, busyFor);
				return;
			}
			launchStarted.current = true;
			changedDuringRun.current = false;
			// A catch-up: all at once, no animation (the list sees a bulk change)
			if (cardEntryMode(ids.length) === CardEntryMode.SWAP) {
				letIn(ids);
				return;
			}
			const id = ids[0];
			noteCardJoin(id);
			// Shown once the JS thread is free: on a busy one the card's view came about a second
			// after the rows had moved, over a blank gap
			const show = () => {
				// Not on top of another change: one the list just took (a mark, a live update) gets
				// its run first
				const since = Date.now() - shapeChangedAt.current;
				if (since < CARD_ENTRY_RUN_MS) {
					armed = setTimeout(show, CARD_ENTRY_RUN_MS - since);
					return;
				}
				if (watchlistHold.quietIn() > 0) {
					begin();
					return;
				}
				entryToken.current += 1;
				setEntryRun(entryToken.current);
				letIn([id]);
			};
			armed = setTimeout(() => {
				if (typeof requestIdleCallback === "function") {
					idle = requestIdleCallback(show, { timeout: CARD_RELEASE_MAX_WAIT_MS });
				} else show();
			}, AIR_ARM_LEAD_MS);
		};
		const start = setTimeout(begin, delay);
		return () => {
			clearTimeout(start);
			if (armed !== undefined) clearTimeout(armed);
			if (idle !== undefined) cancelIdleCallback(idle);
		};
	}, [entryKey, entryRun, firstLoadDone, noteCardJoin, letIn]);
	// Failsafe: nothing waits forever
	useEffect(() => {
		if (!entryKey) return;
		const ids = entryKey.split(",").map(Number);
		const t = setTimeout(() => letIn(ids), CARD_ENTRY_MAX_PENDING_MS);
		return () => clearTimeout(t);
	}, [entryKey, letIn]);
	// A card added later in the session isn't one of these
	useEffect(() => {
		if (savedCardIds && !allLoading && liveCaughtUp && heldCards.size === 0) setSavedCardIds(null);
	}, [savedCardIds, allLoading, liveCaughtUp, heldCards]);

	// --- Effective display: blend cached shows + live previously watched ---
	const rawDisplayList = useMemo(() => {
		const live =
			pendingEntry.size === 0
				? orderedLive
				: orderedLive.filter((i) => i.type !== "show" || !pendingEntry.has(i.card.tmdbId));
		if (!cachedList) return live;
		if (live.length === 0) return cachedList;
		// Live pages arrive a few at a time: the saved cards they haven't reached yet keep their
		// saved spot, so the list doesn't shrink to the first page and grow back (cards vanishing,
		// then returning). They drop out as the live ones take over (liveCaughtUp)
		return mergeCachedShows(cachedList, live, reachedIds.current);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- reachedIds is versioned by reachedCount
	}, [cachedList, orderedLive, pendingEntry, reachedCount]);
	const effectiveLoading = reordering || (allLoading && !cachedList);

	// Every title of the picked type is here: no pages left, or its own set is in
	const typeComplete = activeType !== null && (!hasMoreTracking || !!typed[activeType]?.ready);
	const rawView = useMemo(() => {
		if (activeType === null) return rawDisplayList;
		const live =
			pendingEntry.size === 0
				? viewLive
				: viewLive.filter((i) => i.type !== "show" || !pendingEntry.has(i.card.tmdbId));
		if (!cachedList) return live;
		const saved = filterSavedList(cachedList, filter);
		if (allLoading) return saved;
		return typeComplete ? live : mergeCachedShows(saved, live, reachedAny.current);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- reachedAny is versioned by reachedAnyCount
	}, [
		activeType,
		rawDisplayList,
		pendingEntry,
		viewLive,
		cachedList,
		filter,
		allLoading,
		typeComplete,
		reachedAnyCount,
	]);

	// Apply optimistic card patches (and hide cards a mark just took off — leftUpNext)
	const latestList = useMemo(() => {
		const shown =
			leftUpNext.size === 0
				? rawView
				: rawView.filter((i) => i.type !== "show" || !leftUpNext.has(i.card.tmdbId));
		if (optimisticCards.size === 0) return shown;
		return shown.map((item) => {
			if (item.type !== "show") return item;
			const patch = optimisticCards.get(item.card.tmdbId);
			if (!patch) return item;
			return { ...item, card: { ...item.card, ...patch } };
		});
	}, [rawView, optimisticCards, leftUpNext]);

	// Kept still while the user is busy with it: a sync's cards moving under the finger got the wrong one marked.
	// Worked out here, when the data changes, so touching the list renders nothing
	const saving = updatingShows.size > 0;
	useEffect(() => {
		if (saving) watchlistHold.start(HoldSource.SAVING);
		else watchlistHold.end(HoldSource.SAVING);
	}, [saving]);
	useEffect(() => () => watchlistHold.end(HoldSource.SAVING), []);
	const lastShown = useRef<{ userId?: string; filter?: MediaFilter; list: typeof latestList }>({
		list: [],
	});
	const steadied = useRef({ from: latestList, list: latestList });
	// Switching the filter is the user's own doing: it lands at once
	const holdStill =
		!effectiveLoading &&
		lastShown.current.userId === userId &&
		lastShown.current.filter === filter &&
		watchlistHold.quietIn() > 0;
	if (!holdStill) {
		steadied.current = { from: latestList, list: latestList };
		if (goneCards.current.size > 0) goneCards.current = new Set();
	} else if (steadied.current.from !== latestList) {
		const own = new Set<number>();
		for (const [id, at] of ownChanges.current) if (Date.now() - at < OWN_CHANGE_MS) own.add(id);
		const { list, gone } = steadyList(lastShown.current.list, latestList, own);
		steadied.current = { from: latestList, list };
		goneCards.current = gone;
	}
	const displayList = steadied.current.list;
	const heldBack = displayList !== latestList;
	const [holdCheck, setHoldCheck] = useState(0);
	useEffect(() => {
		if (!heldBack) return;
		const t = setTimeout(() => setHoldCheck((n) => n + 1), Math.max(50, watchlistHold.quietIn()));
		return () => clearTimeout(t);
	}, [heldBack, holdCheck]);

	// The list caught up (the card's gone from what it would draw) → stop hiding it, so a later
	// unwatch brings it back. Checked against the drawn list, not the live one: a card still drawn
	// from the saved list (its live page not loaded yet) was never live, so the hide was dropped
	// at once and the saved copy came back until the live doc arrived and took it off again
	useEffect(() => {
		if (leftUpNext.size === 0) return;
		const drawn = new Set<number>();
		for (const i of rawDisplayList) if (i.type === "show") drawn.add(i.card.tmdbId);
		// A title off the loaded pages isn't on that list: hidden until it's no longer up next
		if (pageItems !== items) {
			const onPages = new Set(pageItems.map((i) => i.id));
			for (const i of items) if (!onPages.has(i.id) && isShowVisible(i)) drawn.add(i.tmdbId);
		}
		const confirmed = [...leftUpNext].filter((id) => !drawn.has(id));
		if (confirmed.length === 0) return;
		setLeftUpNext((prev) => {
			const next = new Set(prev);
			for (const id of confirmed) next.delete(id);
			return next;
		});
	}, [rawDisplayList, leftUpNext, items, pageItems]);

	// Clear optimistic patches when listener provides matching data
	useEffect(() => {
		if (optimisticCards.size === 0 || loading) return;
		setOptimisticCards((prev) => {
			const next = new Map(prev);
			for (const [tmdbId, patch] of prev) {
				const liveItem = items.find((i) => i.tmdbId === tmdbId);
				if (!liveItem) {
					next.delete(tmdbId);
					continue;
				}
				// Patch applied — listener has caught up when nextEpisode matches
				const patchEp = patch.nextEpisode;
				const liveEp = liveItem.nextEpisode;
				const liveKey = liveEp ? `${liveEp.season}-${liveEp.episode}` : null;
				const patchKey = patchEp ? `${patchEp.season}-${patchEp.episode}` : null;
				const from = optimisticFrom.current.get(tmdbId);
				// Stale: the pointer went somewhere else than before / after this patch. Kept, the
				// card showed the patch's episode and the next tap marked that one
				const movedElsewhere = !!from && liveKey !== from && liveKey !== patchKey;
				if ((patchKey && patchKey === liveKey) || movedElsewhere) {
					next.delete(tmdbId);
					optimisticFrom.current.delete(tmdbId);
				}
			}
			return next.size === prev.size ? prev : next;
		});
	}, [items, optimisticCards, loading]);

	// A staged card's run: the list shown stays as it was when the card came in (with the
	// promotions count the list animates marks by), so nothing lands mid-run; what changed
	// meanwhile is shown when the run ends
	const frozenRun = useRef<{
		token: number;
		filter: MediaFilter;
		list: typeof displayList;
		promotions: number;
	} | null>(null);
	if (entryRun === null) frozenRun.current = null;
	else if (frozenRun.current?.token !== entryRun || frozenRun.current.filter !== filter) {
		frozenRun.current = { token: entryRun, filter, list: displayList, promotions };
	}
	const shownList = frozenRun.current?.list ?? displayList;
	lastShown.current = { userId, filter, list: shownList };
	const shownPromotions = frozenRun.current?.promotions ?? promotions;
	const latestDisplay = useRef({ list: displayList, promotions });
	latestDisplay.current = { list: displayList, promotions };
	// When the list last changed shape (a staged card waits for a quiet list: see the entry queue)
	const shownShape = `${promotions}|${listShapeKey(displayList)}`;
	const lastShape = useRef(shownShape);
	if (lastShape.current !== shownShape) {
		lastShape.current = shownShape;
		shapeChangedAt.current = Date.now();
	}
	useEffect(() => {
		if (entryRun === null) return;
		const t = setTimeout(() => {
			const held = frozenRun.current;
			changedDuringRun.current =
				!!held &&
				(held.promotions !== latestDisplay.current.promotions ||
					listShapeKey(held.list) !== listShapeKey(latestDisplay.current.list));
			setEntryRun(null);
		}, CARD_ENTRY_RUN_MS);
		return () => clearTimeout(t);
	}, [entryRun]);

	// --- Convert to WatchlistListItem for renderItem ---
	const listData: WatchlistListItem[] = useMemo(() => {
		const rows = shownList.map((item): WatchlistListItem => {
			if (item.type === "sectionHeader") return item;
			if (item.type === "watchedMovie") {
				const show =
					showMap.get(item.tmdbId) ??
					({
						tmdbId: item.tmdbId,
						title: item.showTitle,
						posterPath: item.posterPath,
						mediaType: MediaType.MOVIE,
						catalogShow: getCachedCatalogShow(item.tmdbId, MediaType.MOVIE),
					} as EnrichedTrackingItem);
				return {
					type: "watchedMovie" as const,
					movie: item.movie,
					// Tracking docs of movies added via "mark watched" store releaseDate null —
					// fall back to the catalog like active cards do (buildCardItem)
					show: {
						...show,
						releaseDate: show.releaseDate ?? show.catalogShow?.releaseDate ?? null,
					},
				};
			}
			if (item.type === "watchedEpisode") {
				const show = showMap.get(item.tmdbId);
				return {
					type: "watchedEpisode" as const,
					episode: item.episode,
					show:
						show ??
						({
							tmdbId: item.tmdbId,
							title: item.showTitle,
							posterPath: item.posterPath,
						} as EnrichedTrackingItem),
				};
			}
			return {
				type: "show" as const,
				item: item.card as unknown as EnrichedTrackingItem,
			};
		});
		// Whatever feeds the list, a repeated row must not reach it (it draws as a hole)
		return uniqueRows(rows, rowKey, (row) => row.type === "show");
	}, [shownList, showMap]);

	// --- Auto-load more if fewer visible items than cached ---
	useEffect(() => {
		if (
			!loading &&
			hasMoreTracking &&
			!loadingMoreTracking &&
			(sortedActive.length < AUTO_LOAD_MIN_CARDS || unreachedSaved > 0) &&
			pageItems.length > 0
		) {
			loadMoreTracking();
		}
	}, [
		loading,
		hasMoreTracking,
		loadingMoreTracking,
		sortedActive.length,
		unreachedSaved,
		pageItems.length,
		loadMoreTracking,
	]);

	// Derive offset from actual display list (works with cache + live data)
	const prevWatchedOffset = useMemo(() => {
		const watchedCount = displayList.filter(
			(i) => i.type === "watchedEpisode" || i.type === "watchedMovie",
		).length;
		if (watchedCount === 0) return 0;
		// sectionHeader (40) + watchedCount items (99 each)
		return 40 + watchedCount * 99;
	}, [displayList]);

	/** Resolves once the show's marks / unwatches under way are done; null = none */
	const savesUnderWay = useCallback((tmdbId: number) => {
		const saves = [...savingMarks, ...savingUnmarks]
			.filter(([key]) => key.startsWith(`${tmdbId}_`))
			.map(([, saving]) => saving);
		return saves.length > 0 ? Promise.allSettled(saves) : null;
	}, []);

	const markCard = useCallback(
		async (item: EnrichedTrackingItem) => {
			if (!userId) return;
			noteListChange(item.tmdbId);
			// One frame for the list to arm its glide before this mark moves the cards
			await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
			const card = item as any as CardItem;

			if (item.mediaType === MediaType.MOVIE) {
				setUpdatingShows((prev) => new Map(prev).set(item.tmdbId, MediaType.MOVIE));
				// Watched → off "What's Up Next" now (see leftUpNext)
				setLeftUpNext((prev) => new Set(prev).add(item.tmdbId));
				// Previously Watched row first (optimistic, like the watch count sheet), not after
				// the write's server ack: the row used to land a round trip after the tap.
				await stopHistoryLoad(queryClient, [QueryKey.WATCHED_MOVIES, userId]);
				const movieNow = Timestamp.now();
				const undoRow = insertWatchedMovieCache(queryClient, userId, {
					id: `${item.tmdbId}_watched`,
					tmdbId: item.tmdbId,
					watchedAt: movieNow,
					lastWatchedAt: movieNow,
					runtime: card.nextEpisodeRuntime ?? 0,
					watchCount: 1,
					title: item.title,
					posterPath: item.posterPath,
				} as any);
				try {
					await markMovieWatched(userId, item.tmdbId, card.nextEpisodeRuntime ?? 0);
				} catch (err: any) {
					// Clear on failure so movie reappears in What's Up Next, and its row goes
					undoRow();
					keepInUpNext(item.tmdbId);
					setUpdatingShows((prev) => {
						const next = new Map(prev);
						next.delete(item.tmdbId);
						return next;
					});
					console.error("markMovieWatched failed:", err);
					Alert.alert("Error", errorText(err, "Failed to mark as watched."));
					return;
				}
				// Spinner stays until the listener confirms COMPLETED (effect below clears it).
				incrementDailyWatch("movie");
				emitShowCompleted({
					tmdbId: item.tmdbId,
					mediaType: MediaType.MOVIE,
					title: item.title,
					posterPath: item.posterPath,
					genres: item.catalogShow?.genres ?? [],
				});
				return;
			}

			const currentEp = item.nextEpisode ?? { season: 1, episode: 1 };
			const epKey = `${currentEp.season}-${currentEp.episode}`;
			setUpdatingShows((prev) => new Map(prev).set(item.tmdbId, epKey));

			// Read pre-computed fields from card — no catalog fetch needed
			const epTitle = card.nextEpisodeName || "";
			// Card runtime comes from the stored catalog; a just-aired episode may not have one yet
			const epRuntime =
				card.nextEpisodeRuntime ||
				(await fetchEpisodeRuntime(
					useAuthStore.getState().appTmdbApiKey,
					item.tmdbId,
					currentEp.season,
					currentEp.episode,
				));
			// What comes next, from the catalog at mark time — not the card's pre-computed fields:
			// a card still showing an optimistic patch has none (a fast second mark once wrote
			// nextEpisode: null with episodes left, and the card lost its pointer for good)
			const catalog = item.catalogShow?.seasons?.length
				? item.catalogShow
				: getCachedCatalogShow(item.tmdbId, MediaType.TV);
			const hasSeasons = !!catalog?.seasons?.length;
			const after = hasSeasons
				? findNextEpisodeInCatalog(catalog, currentEp.season, currentEp.episode)
				: null;
			const nextEpisode = after
				? { season: after.season, episode: after.episode }
				: (card.nextNextEpisode ?? null);
			const nextEpisodeName = after ? after.title : (card.nextNextEpisodeName ?? null);
			const nextEpisodeAirDate = after ? after.airDate : (card.nextNextEpisodeAirDate ?? null);
			const nextEpisodeRuntime = after ? after.runtime : (card.nextNextEpisodeRuntime ?? 0);
			// Last only when the catalog says so (no catalog → never completed on a guess)
			const isComplete = hasSeasons && !nextEpisode;
			// The episode after the new pointer, so the patched card can be marked again at once
			const afterNext =
				hasSeasons && nextEpisode
					? findNextEpisodeInCatalog(catalog, nextEpisode.season, nextEpisode.episode)
					: null;

			// Nothing aired left after this one (finale, next not out yet) → the card leaves from
			// where it is; otherwise it goes to the top with its next episode
			const leaves = !isShowVisible({
				...item,
				nextEpisode,
				nextEpisodeAirDate,
				status: isComplete ? WatchStatus.COMPLETED : item.status,
			});
			if (leaves) setLeftUpNext((prev) => new Set(prev).add(item.tmdbId));
			else promote(item.tmdbId);
			// Previously Watched row now, with the Upcoming removal above — not after the write's
			// server ack (the card left Upcoming at once and its row landed a round trip later).
			// A failed write takes the row out again.
			await stopHistoryLoad(queryClient, [QueryKey.WATCHED_EPISODES, userId, undefined]);
			const epNow = Timestamp.now();
			const rowId = `${item.tmdbId}_S${String(currentEp.season).padStart(2, "0")}E${String(currentEp.episode).padStart(2, "0")}`;
			// A card that stays flips once it's saved: the list shows the row then. One that leaves goes at once, its row
			// with it
			if (!leaves) {
				const before = watchedEpsRef.current.find((e) => e.id === rowId) ?? null;
				setMarkedRows((prev) =>
					new Map(prev).set(item.tmdbId, { episode: epKey, id: rowId, before }),
				);
			}
			const undoRow = insertWatchedEpisodeCache(queryClient, userId, {
				id: rowId,
				tmdbShowId: item.tmdbId,
				season: currentEp.season,
				episode: currentEp.episode,
				episodeTitle: epTitle,
				runtime: epRuntime,
				lastWatchedAt: epNow,
				watchedAt: epNow,
				watchCount: markedCount(item.tmdbId),
			});
			try {
				let already: WatchedEpisode | null = null;
				const counted = await markEpisodeWatched(
					userId,
					item.tmdbId,
					currentEp.season,
					currentEp.episode,
					epTitle,
					epRuntime,
					nextEpisode,
					isComplete,
					false,
					nextEpisodeName,
					nextEpisodeAirDate,
					{
						firstWatchOnly:
							item.status !== WatchStatus.REWATCHING && item.status !== WatchStatus.PAUSED_REWATCH,
						onAlreadyWatched: (record) => {
							already = record;
						},
					},
				);
				// Already watched (a stale card, or marked on another device): nothing counted, the pointer
				// moved on. The row goes to that watch's place — taken out alone, the show left the page
				if (!counted) {
					undoRow();
					if (already) showWatchedEpisodeRow(queryClient, userId, already);
				}

				// Optimistic UI: apply nextNext as new next immediately
				if (nextEpisode) {
					optimisticFrom.current.set(item.tmdbId, epKey);
					setOptimisticCards((prev) => {
						const next = new Map(prev);
						next.set(item.tmdbId, {
							nextEpisode,
							nextEpisodeName,
							nextEpisodeAirDate,
							nextEpisodeRuntime,
							nextNextEpisode: afterNext
								? { season: afterNext.season, episode: afterNext.episode }
								: null,
							nextNextEpisodeName: afterNext?.title ?? null,
							nextNextEpisodeAirDate: afterNext?.airDate ?? null,
							nextNextEpisodeRuntime: afterNext?.runtime ?? 0,
							isLastEpisode: hasSeasons && !afterNext,
							isSeasonFinale: false,
						} as Partial<CardItem>);
						return next;
					});
				}

				// Spinner cleared by useEffect when listener confirms nextEpisode changed
				incrementDailyWatch("episode");
				if (isComplete) {
					emitShowCompleted({
						tmdbId: item.tmdbId,
						mediaType: MediaType.TV,
						title: item.title,
						posterPath: item.posterPath,
						genres: item.catalogShow?.genres ?? [],
					});
				}
				return true;
			} catch (err: any) {
				unpromote(item.tmdbId);
				keepInUpNext(item.tmdbId);
				undoRow();
				setUpdatingShows((prev) => {
					const next = new Map(prev);
					next.delete(item.tmdbId);
					return next;
				});
				console.error("markEpisodeWatched failed:", err);
				Alert.alert("Error", errorText(err, "Failed to mark as watched."));
				return false;
			}
		},
		[noteListChange, keepInUpNext, userId, promote, unpromote, queryClient, markedCount],
	);

	const handleMarkWatched = useCallback(
		async (item: EnrichedTrackingItem): Promise<boolean | void> => {
			if (!requireOnline()) return;
			if (!userId) return;
			if (goneCards.current.has(item.tmdbId)) return false;
			if (item.mediaType === MediaType.MOVIE) return markCard(item);
			const ep = item.nextEpisode ?? { season: 1, episode: 1 };
			return oncePerKey(savingMarks, writeKey(item.tmdbId, ep.season, ep.episode), () =>
				markCard(item),
			);
		},
		[userId, markCard],
	);

	const handleMarkWatchedThrough = useCallback(
		async (
			tmdbId: number,
			targetSeason: number,
			targetEpisode: number,
			watched?: ReadonlySet<string>,
		): Promise<false | Array<{ season: number; episode: number }>> => {
			if (!requireOnline()) return false;
			if (!userId) return false;
			const item = items.find((i) => i.tmdbId === tmdbId);
			if (!item || !item.catalogShow) return false;

			const catalog = item.catalogShow;

			// From the current next one through the target, minus what's already watched in this run
			const range = skipAheadRange(
				(catalog.seasons ?? []).flatMap((s) =>
					s.episodes.map((e) => ({
						season: s.seasonNumber,
						episode: e.episodeNumber,
						episodeNumber: e.episodeNumber,
						name: e.title || "",
						runtime: e.runtime || 0,
					})),
				),
				item.nextEpisode ?? { season: 1, episode: 1 },
				{ season: targetSeason, episode: targetEpisode },
				new Map([...(watched ?? [])].map((k) => [k, 1])),
				0,
			);
			if (range.length === 0) return false;

			// An episode another mark is still saving is left to it; the rest are held for this one
			const holds = new Map<string, (saved: boolean) => void>();
			const refs: Array<{ season: number; episode: number }> = [];
			try {
				const hold = (key: string) => holds.set(key, holdKey(savingMarks, key));
				// Picked up now: a write leaves the map as it settles, and looking it up after
				// waiting for another one would write it a second time
				const busy: Array<{
					e: (typeof range)[number];
					key: string;
					saving: Promise<boolean | void>;
				}> = [];
				for (const e of range) {
					const key = writeKey(tmdbId, e.season, e.episode);
					const saving = savingMarks.get(key);
					if (saving) busy.push({ e, key, saving });
					else hold(key);
				}
				const savedElsewhere = new Set<(typeof range)[number]>();
				for (const { e, key, saving } of busy) {
					let pending: Promise<boolean | void> | undefined = saving;
					let done = false;
					while (pending && !done) {
						done = (await pending.catch(() => false)) === true;
						pending = savingMarks.get(key);
					}
					if (done) savedElsewhere.add(e);
					// Its write failed: this one does it
					else hold(key);
				}
				const epsToMark = range.filter((e) => !savedElsewhere.has(e));
				refs.push(...[...savedElsewhere].map((e) => ({ season: e.season, episode: e.episode })));
				if (epsToMark.length === 0) return refs;

				// Find what comes after the target episode
				const nextAfterTarget = findNextEpisodeInCatalog(catalog, targetSeason, targetEpisode);
				const nextEpisode = nextAfterTarget
					? { season: nextAfterTarget.season, episode: nextAfterTarget.episode }
					: null;
				const isComplete = !nextAfterTarget;

				// Group by season for markSeasonWatchedCF
				const bySeason = new Map<number, typeof epsToMark>();
				for (const ep of epsToMark) {
					const list = bySeason.get(ep.season) ?? [];
					list.push(ep);
					bySeason.set(ep.season, list);
				}

				// Mark each season batch — only last batch updates tracking doc. The Speedster backfill
				// is packed: a second apart, ending now (oldest first), so the whole catch-up reads as
				// just watched — runtime gaps put E1… hours back, behind other recent marks
				const seasonEntries = [...bySeason.entries()].sort(([a], [b]) => a - b);
				const endOffsets = batchEndOffsets(
					seasonEntries.map(([, eps]) => eps.map((e) => e.runtime || 0)),
					true,
				);
				promote(tmdbId);
				let saved = 0;
				try {
					for (let i = 0; i < seasonEntries.length; i++) {
						const [sn, eps] = seasonEntries[i];
						const isLast = i === seasonEntries.length - 1;
						await markSeasonWatchedCF(
							userId,
							tmdbId,
							sn,
							eps.map((e) => ({
								episodeNumber: e.episodeNumber,
								name: e.name,
								runtime: e.runtime,
							})),
							isLast ? nextEpisode : null,
							isLast ? isComplete : false,
							isLast ? (nextAfterTarget?.title ?? null) : null,
							isLast ? (nextAfterTarget?.airDate ?? null) : null,
							{ endOffsetMs: endOffsets[i], packed: true },
						);
						saved++;
					}
				} catch (err: any) {
					unpromote(tmdbId);
					console.error("markWatchedThrough failed:", err);
					Alert.alert("Error", errorText(err, "Failed to mark episodes."));
				}

				// Insert what was saved into watched cache + update daily counter, at the same back-to-back finish
				// times the function stores (each season ending where the next starts)
				const nowMs = Date.now();
				for (let i = 0; i < saved; i++) {
					const ordered = [...seasonEntries[i][1]].sort(
						(a, b) => a.episodeNumber - b.episodeNumber,
					);
					const finished = staggerFinishTimes(
						ordered.map((e) => e.runtime || 0),
						nowMs - endOffsets[i],
						true,
					);
					ordered.forEach((ep, k) => {
						const at = Timestamp.fromMillis(finished[k]);
						insertWatchedEpisodeCache(queryClient, userId, {
							id: `${tmdbId}_S${String(ep.season).padStart(2, "0")}E${String(ep.episodeNumber).padStart(2, "0")}`,
							tmdbShowId: tmdbId,
							season: ep.season,
							episode: ep.episodeNumber,
							episodeTitle: ep.name,
							runtime: ep.runtime,
							lastWatchedAt: at,
							watchedAt: at,
							watchCount: markedCount(tmdbId),
						});
						incrementDailyWatch("episode", finished[k]);
						refs.push({ season: ep.season, episode: ep.episodeNumber });
					});
				}
				return refs.length > 0 ? refs : false;
			} finally {
				// Saved or not, the held episodes are free again
				for (const [key, release] of holds)
					release(refs.some((r) => writeKey(tmdbId, r.season, r.episode) === key));
			}
		},
		[userId, items, queryClient, markedCount, promote, unpromote],
	);

	const unmarkEpisode = useCallback(
		async (tmdbId: number, season: number, episode: number): Promise<boolean | void> => {
			if (!userId) return false;
			noteListChange(tmdbId);
			const item = items.find((i) => i.tmdbId === tmdbId);
			const catalog = item?.catalogShow;
			const catalogSeason = catalog?.seasons?.find((s) => s.seasonNumber === season);
			const catalogEp = catalogSeason?.episodes?.find((e) => e.episodeNumber === episode);
			const known = item
				? { status: item.status, rewatchCount: item.rewatchCount ?? 0 }
				: undefined;
			// Carousel Unwatch takes one watch off (its card shows the count dropping by one)
			const count =
				queryClient
					.getQueryData<WatchedEpisode[]>([QueryKey.WATCHED_EPISODES, userId, tmdbId])
					?.find((e) => e.season === season && e.episode === episode)?.watchCount ?? 1;
			// Mid-rewatch never below the rewatch number: earlier runs' watches stay, so stepping
			// back through the carousel unwatching can't end the rewatch
			if (count <= rewatchFloor(tmdbId)) return false;
			const pointer = pointerFor(tmdbId, season, episode, count, count - 1);

			// Off the real count (read first): a stale cached count can't delete watches
			let restoredTo: Timestamp | null = null;
			let final: number;
			try {
				final = await writeEpisodeWatchCount(
					userId,
					tmdbId,
					{
						season,
						episode,
						title: catalogEp?.title || "",
						runtime: catalogEp?.runtime || 0,
						airDate: catalogEp?.airDate || null,
					},
					count,
					count - 1,
					known,
					pointer,
					undefined,
					(at) => {
						restoredTo = at;
					},
				);
			} catch (err: any) {
				console.error("Unwatch failed:", err);
				Alert.alert("Error", errorText(err, "Couldn't unwatch it."));
				return false;
			}
			decrementDailyWatch("episode");
			if (final > 0) {
				// Put back to the watch before the undone play → its row goes back to that place
				setWatchedEpisodeCountsCache(
					queryClient,
					userId,
					tmdbId,
					new Map([[`${season}_${episode}`, final]]),
					restoredTo ?? undefined,
				);
			} else {
				removeWatchedEpisodeCache(queryClient, userId, tmdbId, season, episode);
			}
			// The write pointed the watchlist back at this episode (run rule, or a real 0 without
			// one) — show it on the card now, and replace a mark's patch that would otherwise keep
			// showing the old next episode
			const movedBack = pointer
				? pointer.season === season && pointer.episode === episode
				: pointer === undefined && final <= 0;
			if (movedBack && item?.nextEpisode) {
				const after = catalog ? findNextEpisodeInCatalog(catalog, season, episode) : null;
				const inRewatch =
					item.status === WatchStatus.REWATCHING || item.status === WatchStatus.PAUSED_REWATCH;
				optimisticFrom.current.set(
					tmdbId,
					`${item.nextEpisode.season}-${item.nextEpisode.episode}`,
				);
				setOptimisticCards((prev) =>
					new Map(prev).set(tmdbId, {
						nextEpisode: { season, episode },
						nextEpisodeName: catalogEp?.title || null,
						nextEpisodeAirDate: catalogEp?.airDate || null,
						nextEpisodeRuntime: catalogEp?.runtime || 0,
						nextNextEpisode: after ? { season: after.season, episode: after.episode } : null,
						nextNextEpisodeName: after?.title ?? null,
						nextNextEpisodeAirDate: after?.airDate ?? null,
						nextNextEpisodeRuntime: after?.runtime ?? 0,
						isLastEpisode: !after,
						isSeasonFinale: false,
						// A rewatch stays a rewatch; otherwise it's a first watch again
						status: inRewatch ? item.status : WatchStatus.WATCHING,
					} as Partial<CardItem>),
				);
			}
		},
		[noteListChange, userId, items, queryClient, rewatchFloor, pointerFor],
	);

	const handleUnmarkEpisode = useCallback(
		async (tmdbId: number, season: number, episode: number): Promise<boolean | void> => {
			if (!requireOnline()) return false;
			return oncePerKey(savingUnmarks, writeKey(tmdbId, season, episode), () =>
				unmarkEpisode(tmdbId, season, episode),
			);
		},
		[unmarkEpisode],
	);

	const markFromCarousel = useCallback(
		async (
			tmdbId: number,
			season: number,
			episode: number,
			cardRuntime?: number | null,
		): Promise<boolean | void> => {
			if (!userId) return false;
			const item = items.find((i) => i.tmdbId === tmdbId);
			if (!item) return false;
			const catalog = item.catalogShow;
			const catalogSeason = catalog?.seasons?.find((s) => s.seasonNumber === season);
			const catalogEp = catalogSeason?.episodes?.find((e) => e.episodeNumber === episode);
			const currentNext = item.nextEpisode ?? { season: 1, episode: 1 };

			// Only advance pointer if this is the current next episode
			const isCurrentNext = currentNext.season === season && currentNext.episode === episode;
			const skipTracking = !isCurrentNext;

			const nextInCatalog =
				isCurrentNext && catalog ? findNextEpisodeInCatalog(catalog, season, episode) : null;

			try {
				await markEpisodeWatched(
					userId,
					tmdbId,
					season,
					episode,
					catalogEp?.title || "",
					// A fresh episode can lack a runtime in the stored catalog: the card's (TMDB) one,
					// else ask TMDB — or the watch counts 0 minutes ("N/A") until the next sync
					catalogEp?.runtime ||
						cardRuntime ||
						(await fetchEpisodeRuntime(
							useAuthStore.getState().appTmdbApiKey,
							tmdbId,
							season,
							episode,
						)),
					isCurrentNext
						? nextInCatalog
							? { season: nextInCatalog.season, episode: nextInCatalog.episode }
							: null
						: currentNext,
					isCurrentNext && !nextInCatalog,
					skipTracking,
					nextInCatalog?.title ?? null,
					nextInCatalog?.airDate ?? null,
				);
			} catch (err: any) {
				console.error("markEpisodeWatched failed:", err);
				Alert.alert("Error", errorText(err, "Failed to mark as watched."));
				return false;
			}

			await stopHistoryLoad(queryClient, [QueryKey.WATCHED_EPISODES, userId, undefined]);
			const now = Timestamp.now();
			insertWatchedEpisodeCache(queryClient, userId, {
				id: `${tmdbId}_S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`,
				tmdbShowId: tmdbId,
				season,
				episode,
				episodeTitle: catalogEp?.title || "",
				runtime: catalogEp?.runtime || 0,
				lastWatchedAt: now,
				watchedAt: now,
				watchCount: markedCount(tmdbId),
			});
			incrementDailyWatch("episode");
			return true;
		},
		[userId, items, queryClient, markedCount],
	);

	const handleCarouselMarkWatched = useCallback(
		async (
			tmdbId: number,
			season: number,
			episode: number,
			cardRuntime?: number | null,
		): Promise<boolean | void> => {
			if (!requireOnline()) return false;
			return oncePerKey(savingMarks, writeKey(tmdbId, season, episode), () =>
				markFromCarousel(tmdbId, season, episode, cardRuntime),
			);
		},
		[markFromCarousel],
	);

	/** Rewatch only: skip the current episode — pointer moves on, nothing marked watched */
	const handleSkipEpisode = useCallback(
		async (tmdbId: number, season: number, episode: number) => {
			if (!requireOnline()) return;
			if (!userId) return;
			const item = items.find((i) => i.tmdbId === tmdbId);
			if (!item || item.status !== WatchStatus.REWATCHING) return;
			const cur = item.nextEpisode;
			if (!cur || cur.season !== season || cur.episode !== episode) return;

			const next = item.catalogShow
				? findNextEpisodeInCatalog(item.catalogShow, season, episode)
				: null;
			const nextEpisode = next ? { season: next.season, episode: next.episode } : null;
			try {
				await skipRewatchEpisode(
					userId,
					tmdbId,
					nextEpisode,
					next?.title ?? null,
					next?.airDate ?? null,
				);
			} catch (err: any) {
				Alert.alert("Error", errorText(err, "Failed to skip episode."));
				return;
			}
			if (nextEpisode) {
				const after = findNextEpisodeInCatalog(item.catalogShow, next!.season, next!.episode);
				optimisticFrom.current.set(tmdbId, `${season}-${episode}`);
				setOptimisticCards((prev) =>
					new Map(prev).set(tmdbId, {
						nextEpisode,
						nextEpisodeName: next!.title,
						nextEpisodeAirDate: next!.airDate,
						nextEpisodeRuntime: next!.runtime,
						nextNextEpisode: after ? { season: after.season, episode: after.episode } : null,
						nextNextEpisodeName: after?.title ?? null,
						nextNextEpisodeAirDate: after?.airDate ?? null,
						nextNextEpisodeRuntime: after?.runtime ?? 0,
						isLastEpisode: !after,
						isSeasonFinale: false,
					} as Partial<CardItem>),
				);
			}
			return nextEpisode;
		},
		[userId, items],
	);

	// Safety timeout: clear stuck spinners after 15s
	useEffect(() => {
		if (updatingShows.size === 0) return;
		const timeout = setTimeout(() => {
			setUpdatingShows((prev) => (prev.size > 0 ? new Map() : prev));
		}, 15000);
		return () => clearTimeout(timeout);
	}, [updatingShows]);

	// Clear spinners once the listener confirms the mark
	useEffect(() => {
		if (updatingShows.size === 0) return;
		setUpdatingShows((prev) => {
			const next = new Map(prev);
			for (const [tmdbId, markedEpKey] of prev) {
				const item = items.find((i) => i.tmdbId === tmdbId);
				if (!item) {
					next.delete(tmdbId);
				} else if (markedEpKey === MediaType.MOVIE) {
					if (item.status === WatchStatus.COMPLETED) next.delete(tmdbId);
				} else {
					const ep = item.nextEpisode ?? { season: 1, episode: 1 };
					const currentKey = `${ep.season}-${ep.episode}`;
					if (currentKey !== markedEpKey) next.delete(tmdbId);
				}
			}
			return next.size === prev.size ? prev : next;
		});
	}, [items, updatingShows]);

	const handleStopWatching = useCallback(
		async (item: EnrichedTrackingItem) => {
			if (!requireOnline()) return;
			if (!userId) return;
			// Noted before the write, in a render of its own: the card then leaves shrinking (app
			// listMotion; web reads its exit animation from the card's last render before removal)
			noteLeftList(item.tmdbId);
			await stopWatching(userId, item.tmdbId, item.status, item.mediaType);
			removeItem(item.tmdbId);
			// Clean upcoming + calendar caches
			removeShowFromUpcoming(item.tmdbId);
			removeShowFromCalendarGlobal(item.tmdbId);
		},
		[userId, removeItem, removeShowFromUpcoming, noteLeftList],
	);

	// A movie on "What's Up Next" (not watched yet) can't be paused — it has no episodes to
	// come back to. Its long press removes it from tracking instead (as its page's Remove)
	const handleRemoveFromWatchlist = useCallback(
		async (item: EnrichedTrackingItem) => {
			if (!requireOnline()) return;
			if (!userId) return;
			noteLeftList(item.tmdbId);
			await removeFromTracking(userId, item.tmdbId, item.mediaType);
			removeItem(item.tmdbId);
			removeShowFromUpcoming(item.tmdbId);
			removeShowFromCalendarGlobal(item.tmdbId);
			emitShowRemoved(item.tmdbId);
		},
		[userId, removeItem, removeShowFromUpcoming, noteLeftList],
	);

	const hasMorePrevWatched = viewHistory.hasMoreEps || viewHistory.hasMoreMovies;
	const loadingMorePrevWatched =
		(filter !== MediaFilter.MOVIE && loadingMoreEps) ||
		(filter !== MediaFilter.TV && loadingMoreMovies);
	const loadMorePrevWatched = useCallback(() => {
		const next = historyToLoad(
			viewHistory.eps,
			viewHistory.movies,
			viewHistory.hasMoreEps,
			viewHistory.hasMoreMovies,
		);
		if (next.episodes) loadMoreEps();
		if (next.movies) loadMoreMovies();
	}, [viewHistory, loadMoreEps, loadMoreMovies]);

	// A type picked: its own titles (one query, only while pages are left; see trackingStore)
	useEffect(() => {
		if (activeType !== null && !loading) requestType(activeType);
	}, [activeType, loading, hasMoreTracking, requestType]);
	const typeFailed = activeType !== null && !!typed[activeType]?.failed;
	useRetryOnReconnect(typeFailed, () => activeType !== null && requestType(activeType));

	const settled =
		activeType === null
			? liveExhausted || (allLoading && cachedExhausted)
			: liveExhausted || (!allLoading && typeComplete) || (allLoading && cachedExhausted);
	// A filtered list has everything of its type: scrolling it doesn't page the whole collection
	const loadMorePages = useCallback(async () => {
		if (activeType === null) await loadMoreTracking();
	}, [activeType, loadMoreTracking]);

	return {
		removeItem,
		handleRemoveFromWatchlist,
		/** Cards that stayed on screen → heal their missing data (see useWatchlist) */
		healShown,
		listData,
		promotions: shownPromotions,
		wasJustMarked,
		wasJustLeft,
		noteListChange,
		listChangeArm,
		lastAdded,
		cardsHeld: pendingEntry.size > 0 || entryRun !== null,
		loading: effectiveLoading,
		// Everything fetched (confirmed now, or by the last session while this one still loads):
		// only then can an empty "What's Up Next" really mean "all caught up". Until then the
		// footer is skeletons — never blank
		listSettled: settled,
		/** The picked type's titles couldn't be read and none are saved: only what's loaded shows */
		typeOffline: typeFailed && !settled,
		/** Nothing on the unfiltered list either (the welcome screen, whatever is picked) */
		accountEmpty: rawDisplayList.length === 0 && listData.length === 0,
		loadMoreTracking: loadMorePages,
		loadingMoreTracking,
		loadMorePrevWatched,
		loadingMorePrevWatched,
		hasMorePrevWatched,
		/** Loaded rows older than the ones shown, letting some in, and how many rows are loaded in all */
		hiddenPrevWatched: view.hidden,
		revealPrevWatched: view.reveal,
		loadedPrevWatched: viewHistory.eps.length + viewHistory.movies.length,
		prevWatchedOffset,
		updatingShows,
		handleMarkWatched,
		handleStopWatching,
		handleMarkWatchedThrough,
		handleUnmarkEpisode,
		handleCarouselMarkWatched,
		savesUnderWay,
		handleSkipEpisode,
		rewatchFloor,
		pointerFor,
		dropCardPatch,
		/** Loaded tracking items by tmdbId (status for the watch count sheet) */
		showMap,
	};
}
