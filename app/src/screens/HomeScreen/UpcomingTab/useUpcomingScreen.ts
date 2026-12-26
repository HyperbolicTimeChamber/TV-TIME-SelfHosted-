import { useCallback, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../../../stores";
import { useUpcomingEpisodes, loadSeasonEpisodes } from "../../../hooks";
import { getCachedCatalogShow } from "../../../hooks/useWatchlist";
import { getCatalogShow, getShowDetails } from "../../../services";
import type { CalendarEpisode } from "../../useCalendarScreen";
import { UpcomingEpisode, MediaType, ShowDrawerData, CarouselEpisode } from "../../../types";
import { todayStr } from "../../../utils";
import { sortByAirTime } from "../../../utils/airTime";
import { uniqueRows } from "../../../utils/uniqueRows";

export type ListItem =
	{ type: "header"; date: string } | { type: "episode"; episode: UpcomingEpisode };

export const upcomingRowKey = (item: ListItem) =>
	item.type === "header"
		? `header_${item.date}`
		: `ep_${item.episode.tmdbShowId}_S${item.episode.season}E${item.episode.episode}`;

/**
 * Upcoming tab state + actions (past-days queue + upcoming list, episode modal,
 * show drawer). Shared by the mobile UpcomingTab and the web upcoming list.
 */
export function useUpcomingScreen(handleNavigateToShow: (tmdbShowId: number) => void) {
	const user = useAuthStore((s) => s.user);
	const queryClient = useQueryClient();
	const { data: upcoming, pastData, isLoading, error, retry } = useUpcomingEpisodes(user?.uid);
	// Past days (local queue, oldest first) above today/future
	const episodes = useMemo(() => [...pastData, ...upcoming], [pastData, upcoming]);

	// Episode detail modal
	const [epModalVisible, setEpModalVisible] = useState(false);
	const [epModalData, setEpModalData] = useState<{
		tmdbId: number;
		showTitle: string;
		showPosterPath: string | null;
		showBackdropPath: string | null;
		episodes: CarouselEpisode[];
		initialIndex: number;
		watchedKeys: Map<string, number>;
		currentNextEpisode: null;
	} | null>(null);
	// Aired episode: opened with its real watched state and buttons (TrackedEpisodeInfo, as the
	// Calendar's). Unaired, or not loadable for marking: the read-only card above
	const [trackedInfo, setTrackedInfo] = useState<CalendarEpisode | null>(null);

	// Show drawer
	const [drawerVisible, setDrawerVisible] = useState(false);
	const [drawerShow, setDrawerShow] = useState<ShowDrawerData | null>(null);

	const listData = useMemo(() => {
		if (!episodes || episodes.length === 0) return [] as ListItem[];

		const grouped = new Map<string, UpcomingEpisode[]>();
		for (const ep of episodes) {
			const existing = grouped.get(ep.airDate) || [];
			existing.push(ep);
			grouped.set(ep.airDate, existing);
		}

		const result: ListItem[] = [];
		for (const [date, eps] of [...grouped].sort(([a], [b]) => a.localeCompare(b))) {
			result.push({ type: "header", date });
			for (const ep of sortByAirTime(eps)) {
				result.push({ type: "episode", episode: ep });
			}
		}
		// The past-days queue and the live list can hold the same episode (its date moved): the live one stays
		return uniqueRows(result, upcomingRowKey);
	}, [episodes]);

	// Open scrolled to today (past days sit above)
	const firstUpcomingIndex = useMemo(() => {
		const today = todayStr();
		const idx = listData.findIndex((i) => i.type === "header" && i.date >= today);
		return idx === -1 ? Math.max(0, listData.length - 1) : idx;
	}, [listData]);

	const epModalTmdbIdRef = useRef<number | null>(null);

	const handleTitlePress = useCallback(async (ep: UpcomingEpisode) => {
		const catalog = await getCatalogShow(
			ep.tmdbShowId,
			ep.mediaType === MediaType.MOVIE ? MediaType.MOVIE : MediaType.TV,
		);
		if (catalog) {
			const catalogGenres = catalog.genres?.length ? catalog.genres.join(", ") : null;
			setDrawerShow({
				tmdbId: catalog.tmdbId,
				title: catalog.title,
				posterPath: catalog.posterPath,
				backdropPath: catalog.backdropPath,
				overview: catalog.overview || null,
				mediaType: catalog.mediaType,
				year: (catalog.firstAirDate || "")?.substring(0, 4) || null,
				totalSeasons: catalog.totalSeasons,
				totalEpisodes: catalog.totalEpisodes,
				runtime: catalog.runtime,
				voteAverage: catalog.voteAverage,
				...(catalogGenres ? { genres: catalogGenres } : {}),
			});
			setDrawerVisible(true);
			// The catalog has all the drawer shows: no TMDB call
			if (catalogGenres && catalog.overview) return;

			const apiKey = useAuthStore.getState().appTmdbApiKey;
			if (apiKey) {
				try {
					const data = (await getShowDetails(apiKey, catalog.tmdbId, catalog.mediaType)) as any;
					const genres = data?.genres?.map((g: any) => g.name).join(", ");
					const overview = data?.overview || "";
					setDrawerShow((prev) =>
						prev
							? {
									...prev,
									...(genres && { genres }),
									overview: overview || prev.overview || "",
								}
							: null,
					);
				} catch {
					setDrawerShow((prev) => (prev ? { ...prev, overview: prev.overview || "" } : null));
				}
			} else {
				setDrawerShow((prev) => (prev ? { ...prev, overview: prev.overview || "" } : null));
			}
		}
	}, []);

	// Shared with Calendar: TMDB season via the query cache, no Firestore fallback read
	const handleLoadEpisodeDetails = useCallback(
		(season: number) => loadSeasonEpisodes(queryClient, epModalTmdbIdRef.current, season),
		[queryClient],
	);

	// A movie has no episode to show (the popup sat loading a "season 0"): its drawer instead,
	// as on the watchlist
	const handleEpisodePress = useCallback(
		(ep: UpcomingEpisode) => {
			if (ep.mediaType === MediaType.MOVIE) {
				void handleTitlePress(ep);
				return;
			}
			const catalog = getCachedCatalogShow(ep.tmdbShowId, MediaType.TV);

			const carouselEp: CarouselEpisode = {
				season: ep.season,
				episode: ep.episode,
				title: ep.episodeTitle,
				airDate: ep.airDate,
				runtime: ep.runtime,
				stillPath: null,
				overview: null,
			};

			epModalTmdbIdRef.current = ep.tmdbShowId;
			setEpModalData({
				tmdbId: ep.tmdbShowId,
				showTitle: ep.showTitle,
				showPosterPath: ep.posterPath ?? null,
				showBackdropPath: catalog?.backdropPath ?? null,
				episodes: [carouselEp],
				initialIndex: 0,
				watchedKeys: new Map(),
				currentNextEpisode: null,
			});
			if (ep.airDate && ep.airDate <= todayStr()) {
				setTrackedInfo({ ...ep, backdropPath: catalog?.backdropPath ?? null, logoPath: null });
			} else setEpModalVisible(true);
		},
		[handleTitlePress],
	);

	const closeEpModal = useCallback(() => {
		setTrackedInfo(null);
		setEpModalVisible(false);
		setEpModalData(null);
	}, []);
	const handleTrackedUnavailable = useCallback(() => {
		setTrackedInfo(null);
		setEpModalVisible(true);
	}, []);

	const handleEpModalShowPress = useCallback(() => {
		if (!epModalData || !epModalData.episodes[0]) return;
		closeEpModal();
		handleNavigateToShow(epModalData.tmdbId);
	}, [epModalData, handleNavigateToShow, closeEpModal]);

	return {
		user,
		episodes,
		epModalVisible,
		epModalData,
		trackedInfo,
		handleTrackedUnavailable,
		closeEpModal,
		drawerVisible,
		setDrawerVisible,
		drawerShow,
		setDrawerShow,
		listData,
		firstUpcomingIndex,
		epModalTmdbIdRef,
		handleEpisodePress,
		handleLoadEpisodeDetails,
		handleTitlePress,
		handleEpModalShowPress,
		upcoming,
		pastData,
		isLoading,
		error,
		retry,
	};
}
