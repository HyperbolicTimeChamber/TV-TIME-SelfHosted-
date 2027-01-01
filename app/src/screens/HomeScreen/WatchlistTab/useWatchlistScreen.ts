import { useCallback, useRef, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";
import { useAuthStore, useUiStore } from "../../../stores";
import { requireOnline } from "../../../utils/requireOnline";
import {
	markMovieWatched,
	writeMovieWatchCount,
	writeEpisodeWatchCount,
	getShowDetails,
} from "../../../services";
import {
	WatchedEpisode,
	WatchedMovie,
	MediaType,
	QueryKey,
	WatchStatus,
	CarouselEpisode,
	EpisodeCardData,
	ShowDrawerData,
} from "../../../types";
import { warmupFirestoreWrite } from "../../../services/warmup";
import {
	Timestamp,
	getFirestore,
	collection,
	doc,
	query,
	where,
	getDocs,
	getDocsFromCache,
} from "@react-native-firebase/firestore";
import {
	insertWatchedEpisodeCache,
	setWatchedEpisodeCountsCache,
	insertWatchedMovieCache,
	setWatchedMovieCount,
	incrementDailyWatch,
	decrementDailyWatch,
	loadSeasonEpisodes,
	EnrichedTrackingItem,
} from "../../../hooks";
import {
	getCachedCatalogShow,
	prefillCatalog,
	whenCatalogRestored,
} from "../../../hooks/useWatchlist";
import { useWatchlistData } from "./useWatchlistData";
import { useHealOnView } from "../../../hooks/useHealOnView";
import { todayStr } from "../../../utils";
import { errorText } from "../../../utils/errorText";

/** How long an unwatch swipe's row stays flagged as swiped off (isSwipedOff) after its write */
const SWIPED_OFF_MS = 2000;

/**
 * Watchlist tab state + actions (episode modal, show drawer, previously-watched
 * sheets/swipes). Shared by the mobile WatchlistTab and the web watchlist.
 * Navigation is passed in so the hook stays platform-neutral.
 */
/** Watched counts keyed SxxEyy, as the episode modal reads them */
/** Everything before the show's next episode counts as watched once — what the watchlist card
 *  itself shows, so the popup can open with it while the real counts are fetched */
function watchedKeysBefore(
	eps: CarouselEpisode[],
	next: { season: number; episode: number },
): Map<string, number> {
	const keys = new Map<string, number>();
	for (const e of eps) {
		if (e.season > next.season || (e.season === next.season && e.episode >= next.episode)) break;
		keys.set(`S${String(e.season).padStart(2, "0")}E${String(e.episode).padStart(2, "0")}`, 1);
	}
	return keys;
}

/** No pointer: the released episode after the furthest watched one (null → none watched known) */
function afterLastWatched(
	eps: CarouselEpisode[],
	rows: WatchedEpisode[] | undefined,
): { season: number; episode: number } | null {
	if (!rows?.length) return null;
	const watched = new Set(rows.map((r) => `${r.season}_${r.episode}`));
	let last = -1;
	eps.forEach((e, i) => {
		if (watched.has(`${e.season}_${e.episode}`)) last = i;
	});
	const e = eps[Math.min(last + 1, eps.length - 1)];
	return last < 0 ? null : { season: e.season, episode: e.episode };
}

function watchedKeysOf(rows: WatchedEpisode[]): Map<string, number> {
	const keys = new Map<string, number>();
	for (const we of rows) {
		keys.set(
			`S${String(we.season).padStart(2, "0")}E${String(we.episode).padStart(2, "0")}`,
			we.watchCount ?? 1,
		);
	}
	return keys;
}

export function useWatchlistScreen(
	handleNavigateToShow: (tmdbId: number, mediaType: MediaType) => void,
) {
	const user = useAuthStore((s) => s.user);
	const queryClient = useQueryClient();
	useEffect(() => {
		if (user?.uid) warmupFirestoreWrite(user.uid);
	}, [user?.uid]);

	const {
		listData,
		promotions,
		wasJustMarked,
		wasJustLeft,
		noteListChange,
		listChangeArm,
		lastAdded,
		cardsHeld,
		loading,
		listSettled,
		typeOffline,
		accountEmpty,
		loadMoreTracking,
		loadingMoreTracking,
		loadMorePrevWatched,
		loadingMorePrevWatched,
		hasMorePrevWatched,
		hiddenPrevWatched,
		revealPrevWatched,
		loadedPrevWatched,
		prevWatchedOffset,
		updatingShows,
		handleMarkWatched,
		handleStopWatching,
		handleRemoveFromWatchlist,
		handleMarkWatchedThrough,
		handleUnmarkEpisode,
		handleCarouselMarkWatched,
		savesUnderWay,
		handleSkipEpisode,
		showMap,
		rewatchFloor,
		pointerFor,
		dropCardPatch,
		healShown,
	} = useWatchlistData(user?.uid);
	// Only cards the user keeps on screen get healed
	const onCardsVisible = useHealOnView(healShown);

	const isLoading = loading;
	const setWatchlistLoading = useUiStore((s) => s.setWatchlistLoading);

	// Action sheet state for previously watched episodes
	const [sheetVisible, setSheetVisible] = useState(false);
	const [sheetEpisode, setSheetEpisode] = useState<WatchedEpisode | null>(null);

	// Action sheet state for previously watched movies
	const [movieSheetVisible, setMovieSheetVisible] = useState(false);
	const [sheetMovie, setSheetMovie] = useState<WatchedMovie | null>(null);
	const [sheetMovieTitle, setSheetMovieTitle] = useState("");

	// Episode detail modal state
	const [epModalVisible, setEpModalVisible] = useState(false);
	const [epModalData, setEpModalData] = useState<
		| (EpisodeCardData & {
				/** Skipping is only offered during a rewatch */
				isRewatching: boolean;
				/** Rewatch run number while rewatching, else 0 */
				rewatchCount: number;
		  })
		| null
	>(null);
	const epModalTmdbIdRef = useRef<number | null>(null);
	// Show drawer state
	const [drawerVisible, setDrawerVisible] = useState(false);
	const [drawerShow, setDrawerShow] = useState<ShowDrawerData | null>(null);

	useEffect(() => {
		setWatchlistLoading(isLoading);
	}, [isLoading, setWatchlistLoading]);

	/**
	 * Episode popup for one show, opened on `focus` (a Previously Watched row's episode) or the
	 * show's next episode. A show without a pointer (cleared by an old double mark) still opens:
	 * on the episode after the last watched one, else the latest aired.
	 */
	const openEpisodeModal = useCallback(
		async (item: EnrichedTrackingItem, focus?: { season: number; episode: number } | null) => {
			const tmdbId = item.tmdbId;
			const pointer = item.nextEpisode ?? null;

			// Fresh launch: the saved card can render before the persisted catalog cache is
			// restored — wait for it (on-device, quick), then fill from the server only if the
			// show was never cached. The popup always opens; never the show page instead.
			let catalog = item.catalogShow;
			if (!catalog?.seasons?.length) {
				await whenCatalogRestored();
				catalog =
					getCachedCatalogShow(tmdbId, MediaType.TV) ??
					(await prefillCatalog(tmdbId, MediaType.TV)) ??
					catalog;
			}
			const today = todayStr();

			// Build flat episode list from catalog — all released episodes
			const allEps: CarouselEpisode[] = [];
			if (catalog?.seasons) {
				for (const s of catalog.seasons) {
					if (s.seasonNumber === 0) continue;
					for (const e of s.episodes) {
						if (!e.airDate || e.airDate <= today) {
							allEps.push({
								season: s.seasonNumber,
								episode: e.episodeNumber,
								title: e.title || null,
								airDate: e.airDate || null,
								runtime: e.runtime || null,
								stillPath: e.stillPath || null,
								overview: e.overview || null,
							});
						}
					}
				}
			}

			if (allEps.length === 0) return;

			const watchedKey = [QueryKey.WATCHED_EPISODES, user?.uid, tmdbId];
			const cachedWatched = queryClient.getQueryData<WatchedEpisode[]>(watchedKey);
			const ep = focus ?? pointer ?? afterLastWatched(allEps, cachedWatched);

			const rawIdx = ep
				? Math.max(
						0,
						allEps.findIndex((e) => e.season === ep.season && e.episode === ep.episode),
					)
				: allEps.length - 1;

			// Window to max 50 episodes around current
			const MAX_WINDOW = 50;
			let carouselEps = allEps;
			let initialIdx = rawIdx;
			if (allEps.length > MAX_WINDOW) {
				const half = Math.floor(MAX_WINDOW / 2);
				const start = Math.max(0, rawIdx - half);
				const end = Math.min(allEps.length, start + MAX_WINDOW);
				carouselEps = allEps.slice(start, end);
				initialIdx = rawIdx - start;
			}

			// Watched keys: this show's query cache when it's there, else what the pointer already
			// tells us — every released episode before `nextEpisode` has been watched. Awaiting
			// Firestore here held the popup shut for the whole round trip; the real counts patch
			// in below the moment they land.
			const wKeys = cachedWatched
				? watchedKeysOf(cachedWatched)
				: pointer
					? watchedKeysBefore(carouselEps, pointer)
					: new Map<string, number>();

			epModalTmdbIdRef.current = tmdbId;
			setEpModalData({
				tmdbId,
				showTitle: item.title,
				showPosterPath: item.posterPath ?? null,
				showBackdropPath: catalog?.backdropPath ?? null,
				episodes: carouselEps,
				initialIndex: initialIdx,
				watchedKeys: wKeys,
				currentNextEpisode: pointer,
				isRewatching: item.status === WatchStatus.REWATCHING,
				rewatchCount: item.status === WatchStatus.REWATCHING ? (item.rewatchCount ?? 0) : 0,
			});
			setEpModalVisible(true);

			// Opened again while a mark saves: the counts above are from before it, and a tap once it's
			// saved would count it twice
			void savesUnderWay(tmdbId)?.then(() => {
				const rows = queryClient.getQueryData<WatchedEpisode[]>(watchedKey);
				if (!rows) return;
				setEpModalData((prev) =>
					prev?.tmdbId === tmdbId ? { ...prev, watchedKeys: watchedKeysOf(rows) } : prev,
				);
			});

			// …and the real counts in the background, oldest source first
			if (cachedWatched) return;
			const uid = user?.uid;
			if (!uid) return;
			const db = getFirestore();
			const colRef = collection(doc(db, "users", uid), "watchedEpisodes");
			const q = query(colRef, where("tmdbShowId", "==", tmdbId));
			const rowsOf = (snap: { docs: { id: string; data: () => unknown }[] }) =>
				snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) })) as WatchedEpisode[];
			const patch = (rows: WatchedEpisode[]) => {
				queryClient.setQueryData(watchedKey, rows);
				setEpModalData((prev) =>
					prev?.tmdbId === tmdbId ? { ...prev, watchedKeys: watchedKeysOf(rows) } : prev,
				);
			};
			// Device copy first (instant, not a billed read), then the server's
			const cached = await getDocsFromCache(q).catch(() => null);
			if (cached && !cached.empty) patch(rowsOf(cached));
			await getDocs(q)
				.then((snap) => patch(rowsOf(snap)))
				.catch(() => {});
		},
		[user?.uid, queryClient, savesUnderWay],
	);

	// Reads the list through a ref: depending on listData made it a new function on every list
	// change, and every card re-rendered with it
	const listDataRef = useRef(listData);
	useEffect(() => {
		listDataRef.current = listData;
	}, [listData]);
	const handleCardPress = useCallback(
		(tmdbId: number, _mediaType: MediaType) => {
			const listItem = listDataRef.current.find(
				(li) => li.type === "show" && li.item.tmdbId === tmdbId,
			);
			if (!listItem || listItem.type !== "show") return;
			return openEpisodeModal(listItem.item);
		},
		[openEpisodeModal],
	);

	/** Previously Watched row body → the episode popup on that row's episode (its green circle
	 *  opens the watch count sheet instead) */
	const handleWatchedRowPress = useCallback(
		(episode: WatchedEpisode, show: EnrichedTrackingItem) =>
			openEpisodeModal(show, { season: episode.season, episode: episode.episode }),
		[openEpisodeModal],
	);

	// Skip in modal → move the modal's "current" episode along with the watchlist pointer
	const handleModalSkip = useCallback(
		async (tmdbId: number, season: number, episode: number) => {
			const next = await handleSkipEpisode(tmdbId, season, episode);
			if (next === undefined) return;
			if (!next) {
				setEpModalVisible(false);
				setEpModalData(null);
				return;
			}
			setEpModalData((prev) => (prev ? { ...prev, currentNextEpisode: next } : prev));
		},
		[handleSkipEpisode],
	);

	// Shared with Calendar: TMDB season via the query cache, no Firestore fallback read
	const handleLoadEpisodeDetails = useCallback(
		(season: number) => loadSeasonEpisodes(queryClient, epModalTmdbIdRef.current, season),
		[queryClient],
	);

	const handleEpModalShowPress = useCallback(() => {
		if (!epModalData) return;
		setEpModalVisible(false);
		setEpModalData(null);
		handleNavigateToShow(epModalData.tmdbId, MediaType.TV);
	}, [epModalData, handleNavigateToShow]);

	const handleTitlePress = useCallback(async (item: any) => {
		const cat = item.catalogShow;
		if (!cat) return;
		const catalogGenres = cat.genres?.length ? cat.genres.join(", ") : null;
		setDrawerShow({
			tmdbId: cat.tmdbId,
			title: cat.title,
			posterPath: cat.posterPath,
			backdropPath: cat.backdropPath,
			overview: cat.overview,
			mediaType: cat.mediaType,
			year: (cat.firstAirDate || cat.releaseDate || "")?.substring(0, 4) || null,
			releaseDate: cat.mediaType === MediaType.MOVIE ? cat.releaseDate || null : null,
			totalSeasons: cat.totalSeasons,
			totalEpisodes: cat.totalEpisodes,
			runtime: cat.runtime,
			voteAverage: cat.voteAverage,
			genres: catalogGenres,
		});
		setDrawerVisible(true);

		// Genres from TMDB only when the catalog has none
		if (catalogGenres) return;
		const apiKey = useAuthStore.getState().appTmdbApiKey;
		if (apiKey) {
			try {
				const data = (await getShowDetails(apiKey, cat.tmdbId, cat.mediaType)) as any;
				const genres = data?.genres?.map((g: any) => g.name).join(", ");
				if (genres) {
					setDrawerShow((prev) => (prev ? { ...prev, genres } : null));
				}
			} catch {}
		}
	}, []);

	const handleWatchedCheckmark = useCallback((episode: WatchedEpisode) => {
		setSheetEpisode(episode);
		setSheetVisible(true);
	}, []);

	/** Run-rule pointer for a Previously Watched row's count change (useWatchlistData.pointerFor) */
	const watchlistPointer = useCallback(
		(episode: WatchedEpisode, from: number, to: number) =>
			pointerFor(episode.tmdbShowId, episode.season, episode.episode, from, to),
		[pointerFor],
	);
	/** Row swipe +1: one more watch, through the watch count write; the pointer moves only by the
	 *  run rule (finishing the pointer episode in this run) — never for an extra watch */
	const handleWatchedSwipeLeft = useCallback(
		async (episode: WatchedEpisode) => {
			if (!requireOnline()) return false;
			if (!user?.uid) return;
			const uid = user.uid;
			const count = episode.watchCount || 0;
			const key = `${episode.season}_${episode.episode}`;
			const now = Timestamp.now();
			setWatchedEpisodeCountsCache(
				queryClient,
				uid,
				episode.tmdbShowId,
				new Map([[key, count + 1]]),
				now,
			);
			try {
				await writeEpisodeWatchCount(
					uid,
					episode.tmdbShowId,
					{
						season: episode.season,
						episode: episode.episode,
						title: episode.episodeTitle,
						runtime: episode.runtime,
					},
					count,
					count + 1,
					undefined,
					watchlistPointer(episode, count, count + 1) ?? null,
				);
			} catch (err: any) {
				setWatchedEpisodeCountsCache(
					queryClient,
					uid,
					episode.tmdbShowId,
					new Map([[key, count]]),
					episode.lastWatchedAt,
				);
				Alert.alert("Error", errorText(err, "Couldn't mark it watched again."));
				return;
			}
			incrementDailyWatch("episode");
		},
		[user?.uid, queryClient, watchlistPointer],
	);

	// Rows a swipe is taking off the list (their last watch unwatched): they wait on the swipe's
	// blue banner, and the list shrinks that banner away when they go (isSwipedOff)
	const swipedOff = useRef(new Set<string>());
	const isSwipedOff = useCallback((rowKey: string) => swipedOff.current.has(rowKey), []);
	const handleWatchedSwipeRight = useCallback(
		async (episode: WatchedEpisode): Promise<boolean | void> => {
			if (!requireOnline()) return false;
			if (!user?.uid) return false;
			const uid = user.uid;
			// Mid-rewatch: not below the rewatch number (as the sheet's −) — earlier runs stay. No
			// change: the swipe snaps back at once (returning nothing, its banner sat for 15s)
			const floor = rewatchFloor(episode.tmdbShowId);
			const count = episode.watchCount || 0;
			if (count <= floor) return false;
			noteListChange(episode.tmdbShowId);
			// Down to its first watch (or the floor): the row goes back to that watch's place
			const restoreAt = Math.max(floor, 1);
			// Gone (its last watch) or back at its first watch: either way it leaves its slot
			if (count - 1 <= restoreAt) swipedOff.current.add(`watched_${episode.id}`);
			const key = `${episode.season}_${episode.episode}`;
			/** Row at `n` watches (0 = gone); a row that's gone comes back via insert */
			const showCount = (
				n: number,
				prevN: number,
				first: WatchedEpisode["watchedAt"] | null = null,
			) => {
				if (prevN <= 0 && n > 0) {
					insertWatchedEpisodeCache(queryClient, uid, { ...episode, watchCount: n });
				} else {
					// Down: to the watch the write put it back to (the one before the undone play, or
					// its first at the floor); back up (a failed write): its own last watch again
					const at =
						n < prevN
							? (first ?? (n > 0 && n <= restoreAt ? episode.watchedAt : undefined))
							: episode.lastWatchedAt;
					setWatchedEpisodeCountsCache(
						queryClient,
						uid,
						episode.tmdbShowId,
						new Map([[key, n]]),
						at,
					);
				}
			};
			// The row takes its new count once the write is in: the swipe's banner spins meanwhile,
			// and the row leaves together with the card's flip (its pointer moves in the same
			// transaction) — taken off at once, the row went well before the card changed
			let final: number;
			/** The watch the write put the row back to (the one before the undone play, or its first) */
			let firstWatch: WatchedEpisode["watchedAt"] | null = null;
			try {
				// Off the real count (read first): a stale cached count can't delete watches. Only a
				// real 0 points the watchlist back to this episode
				final = await writeEpisodeWatchCount(
					uid,
					episode.tmdbShowId,
					{
						season: episode.season,
						episode: episode.episode,
						title: episode.episodeTitle,
						runtime: episode.runtime,
					},
					count,
					count - 1,
					undefined,
					watchlistPointer(episode, count, count - 1),
					restoreAt,
					(first) => {
						firstWatch = first;
					},
				);
			} catch (err: any) {
				swipedOff.current.delete(`watched_${episode.id}`);
				console.error("Unwatch failed:", err);
				Alert.alert("Error", errorText(err, "Couldn't unwatch it."));
				return false;
			}
			// Off Firestore's real count (a stale cached count can differ). Unchanged: the swipe
			// snaps back (it holds its banner until the row changes)
			if (final === count) {
				swipedOff.current.delete(`watched_${episode.id}`);
				return false;
			}
			// Noted again as the row changes: a slow write outlasted the "just changed" window, and
			// the row then left without its banner shrinking away
			noteListChange(episode.tmdbShowId);
			dropCardPatch(episode.tmdbShowId);
			// Put back to an earlier watch above the floor (the play before it): it leaves its slot too
			if (firstWatch) swipedOff.current.add(`watched_${episode.id}`);
			showCount(final, count, firstWatch);
			// Read by the list as it takes the change; a later move of the row (a rewatch) isn't one
			const off = `watched_${episode.id}`;
			setTimeout(() => swipedOff.current.delete(off), SWIPED_OFF_MS);
			decrementDailyWatch("episode");
		},
		[noteListChange, dropCardPatch, user?.uid, queryClient, rewatchFloor, watchlistPointer],
	);

	/**
	 * Watch count sheet settled on a new count for the sheet's episode. Optimistic: both cached
	 * lists take the exact count first (up also moves the row to the top — watched now), then one
	 * batch write (writeEpisodeWatchCount); a failed write puts the row back as it was.
	 */
	const handleEpisodeCountCommit = useCallback(
		async (from: number, to: number): Promise<number | void> => {
			if (!requireOnline()) return;
			const ep = sheetEpisode;
			if (!user?.uid || !ep || from === to) return;
			noteListChange(ep.tmdbShowId);
			const uid = user.uid;
			const key = `${ep.season}_${ep.episode}`;
			/** Row at `n` watches (0 = gone); a row that's gone comes back via insert */
			const showCount = (n: number, prevN: number, watchedAt: Timestamp) => {
				if (prevN <= 0 && n > 0) {
					insertWatchedEpisodeCache(queryClient, uid, {
						...ep,
						lastWatchedAt: watchedAt,
						watchCount: n,
					});
				} else {
					setWatchedEpisodeCountsCache(
						queryClient,
						uid,
						ep.tmdbShowId,
						new Map([[key, n]]),
						watchedAt,
					);
				}
			};
			// Down to its first watch (or the rewatch floor): back to that watch's place (as the
			// write does)
			const restoreAt = Math.max(rewatchFloor(ep.tmdbShowId), 1);
			showCount(
				to,
				from,
				to > from ? Timestamp.now() : to > 0 && to <= restoreAt ? ep.watchedAt : ep.lastWatchedAt,
			);
			let final: number;
			let restoredTo: Timestamp | null = null;
			try {
				final = await writeEpisodeWatchCount(
					uid,
					ep.tmdbShowId,
					{ season: ep.season, episode: ep.episode, title: ep.episodeTitle, runtime: ep.runtime },
					from,
					to,
					undefined,
					watchlistPointer(ep, from, to),
					restoreAt,
					(at) => {
						restoredTo = at;
					},
				);
			} catch (err: any) {
				showCount(from, to, ep.lastWatchedAt);
				console.error("Watch count change failed:", err);
				Alert.alert("Error", errorText(err, "Couldn't update the watch count."));
				return;
			}
			if (final < from) dropCardPatch(ep.tmdbShowId);
			// Put back to an earlier watch (the one before the undone play): the row takes its place
			if (restoredTo && final > 0) showCount(final, to, restoredTo);
			// Firestore's real count differed (a stale cached count) → the row follows it
			else if (final !== to) showCount(final, to, ep.lastWatchedAt);
			for (let i = 0; i < Math.abs(final - from); i++) {
				if (final > from) incrementDailyWatch("episode");
				else decrementDailyWatch("episode");
			}
			return final;
		},
		[noteListChange, dropCardPatch, user?.uid, sheetEpisode, queryClient, watchlistPointer, rewatchFloor],
	);

	// --- Watched movie handlers ---
	const handleMovieCheckmark = useCallback((movie: WatchedMovie, title: string) => {
		setSheetMovie(movie);
		setSheetMovieTitle(title);
		setMovieSheetVisible(true);
	}, []);

	const handleMovieSwipeLeft = useCallback(
		async (movie: WatchedMovie) => {
			if (!requireOnline()) return false;
			if (!user?.uid) return;
			try {
				await markMovieWatched(user.uid, movie.tmdbId, movie.runtime ?? 0);
			} catch (err: any) {
				// The row changes only after the write: nothing to put back, the swipe snaps back
				console.error("Movie rewatch failed:", err);
				Alert.alert("Error", errorText(err, "Couldn't mark it watched again."));
				return false;
			}
			insertWatchedMovieCache(queryClient, user.uid, {
				...movie,
				watchCount: (movie.watchCount || 0) + 1,
				lastWatchedAt: Timestamp.now(),
			});
			incrementDailyWatch("movie");
		},
		[user?.uid, queryClient],
	);

	const handleMovieSwipeRight = useCallback(
		async (movie: WatchedMovie) => {
			if (!requireOnline()) return false;
			if (!user?.uid) return false;
			const count = movie.watchCount || 0;
			if (count <= 0) return false;
			noteListChange(movie.tmdbId);
			const rowKey = `movie_${movie.id}`;
			if (count <= 1) swipedOff.current.add(rowKey);
			let final: number;
			try {
				// Off the real count (read first): a stale cached count can't delete watches
				final = await writeMovieWatchCount(
					user.uid,
					movie.tmdbId,
					movie.runtime ?? 0,
					count,
					count - 1,
				);
			} catch (err: any) {
				swipedOff.current.delete(rowKey);
				console.error("Movie unwatch failed:", err);
				Alert.alert("Error", errorText(err, "Couldn't unwatch it."));
				return false;
			}
			// Unchanged: the swipe snaps back
			if (final === count) {
				swipedOff.current.delete(rowKey);
				return false;
			}
			setWatchedMovieCount(queryClient, user.uid, movie.tmdbId, final);
			decrementDailyWatch("movie");
		},
		[noteListChange, user?.uid, queryClient],
	);

	/** Movie row's watch count sheet settled: optimistic like the episode one, then one batch write */
	const handleMovieCountCommit = useCallback(
		async (from: number, to: number): Promise<number | void> => {
			if (!requireOnline()) return;
			const movie = sheetMovie;
			if (!user?.uid || !movie || from === to) return;
			noteListChange(movie.tmdbId);
			const uid = user.uid;
			/** Row at `n` watches (0 = gone); a row that's gone comes back via insert */
			const showCount = (n: number, prevN: number, watchedAt: Timestamp) => {
				if (prevN <= 0 && n > 0) {
					insertWatchedMovieCache(queryClient, uid, {
						...movie,
						lastWatchedAt: watchedAt,
						watchCount: n,
					});
					return;
				}
				setWatchedMovieCount(queryClient, uid, movie.tmdbId, n, watchedAt);
			};
			showCount(to, from, to > from ? Timestamp.now() : movie.lastWatchedAt);
			let final: number;
			try {
				final = await writeMovieWatchCount(uid, movie.tmdbId, movie.runtime ?? 0, from, to);
			} catch (err: any) {
				showCount(from, to, movie.lastWatchedAt);
				console.error("Watch count change failed:", err);
				Alert.alert("Error", errorText(err, "Couldn't update the watch count."));
				return;
			}
			// Firestore's real count differed (a stale cached count) → the row follows it
			if (final !== to) showCount(final, to, movie.lastWatchedAt);
			for (let i = 0; i < Math.abs(final - from); i++) {
				if (final > from) incrementDailyWatch("movie");
				else decrementDailyWatch("movie");
			}
			return final;
		},
		[noteListChange, user?.uid, sheetMovie, queryClient],
	);

	// Sheet's show is rewatching (or has one paused) → no "Watched Once": it would wipe earlier
	// runs' watches. A show off the loaded watchlist pages counts as not rewatching
	const sheetStatus = sheetEpisode ? showMap.get(sheetEpisode.tmdbShowId)?.status : undefined;
	const sheetInRewatch =
		sheetStatus === WatchStatus.REWATCHING || sheetStatus === WatchStatus.PAUSED_REWATCH;
	// Mid-rewatch the sheet's − stops at the rewatch number (run x − 1): only this run's watch
	// (and extras) can come off — earlier runs' watches stay
	const sheetMinCount = sheetEpisode ? rewatchFloor(sheetEpisode.tmdbShowId) : 0;

	return {
		rewatchFloor,
		onCardsVisible,
		sheetInRewatch,
		sheetMinCount,
		user,
		queryClient,
		isLoading,
		setWatchlistLoading,
		sheetVisible,
		setSheetVisible,
		sheetEpisode,
		setSheetEpisode,
		movieSheetVisible,
		setMovieSheetVisible,
		sheetMovie,
		setSheetMovie,
		sheetMovieTitle,
		setSheetMovieTitle,
		epModalVisible,
		setEpModalVisible,
		epModalData,
		setEpModalData,
		epModalTmdbIdRef,
		drawerVisible,
		setDrawerVisible,
		drawerShow,
		setDrawerShow,
		handleCardPress,
		handleModalSkip,
		handleLoadEpisodeDetails,
		handleEpModalShowPress,
		handleTitlePress,
		handleWatchedCheckmark,
		handleWatchedSwipeLeft,
		handleWatchedSwipeRight,
		handleEpisodeCountCommit,
		handleMovieCheckmark,
		handleMovieSwipeLeft,
		handleMovieSwipeRight,
		handleMovieCountCommit,
		handleWatchedRowPress,
		listData,
		promotions,
		wasJustMarked,
		wasJustLeft,
		loading,
		listSettled,
		typeOffline,
		accountEmpty,
		loadMoreTracking,
		loadingMoreTracking,
		loadMorePrevWatched,
		loadingMorePrevWatched,
		hasMorePrevWatched,
		hiddenPrevWatched,
		revealPrevWatched,
		loadedPrevWatched,
		prevWatchedOffset,
		updatingShows,
		handleMarkWatched,
		handleStopWatching,
		handleRemoveFromWatchlist,
		handleMarkWatchedThrough,
		handleUnmarkEpisode,
		handleCarouselMarkWatched,
		handleSkipEpisode,
		isSwipedOff,
		listChangeArm,
		lastAdded,
		cardsHeld,
	};
}
