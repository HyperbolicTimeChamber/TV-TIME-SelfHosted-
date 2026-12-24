import { useEffect } from "react";
import { Timestamp } from "@react-native-firebase/firestore";
import { useQueryClient } from "@tanstack/react-query";
import { MediaType, QueryKey } from "../enums";
import { setAlertMarkListener } from "../services/alertActions";
import { insertWatchedEpisodeCache } from "./useWatchedEpisodes";
import { insertWatchedMovieCache } from "./useWatchedMovies";
import { incrementDailyWatch } from "./useWeeklyActivity";

/**
 * Something was marked from an alert while the app is open: Previously Watched and the week's count get it
 * straight away (the watchlist follows through the tracking sync)
 */
export function useAlertMarks() {
	const queryClient = useQueryClient();
	useEffect(
		() =>
			setAlertMarkListener(({ uid, tmdbId, mediaType, season, episode, name, runtime }) => {
				const now = Timestamp.now();
				if (mediaType === MediaType.MOVIE || season === null || episode === null) {
					incrementDailyWatch("movie").catch(() => {});
					if (!queryClient.getQueryData([QueryKey.WATCHED_MOVIES, uid])) return false;
					insertWatchedMovieCache(queryClient, uid, {
						id: `${tmdbId}_watched`,
						tmdbId,
						watchedAt: now,
						lastWatchedAt: now,
						runtime,
						watchCount: 1,
					} as Parameters<typeof insertWatchedMovieCache>[2]);
					return true;
				}
				incrementDailyWatch("episode").catch(() => {});
				// Inserting into an unloaded list would stand in for its first page
				if (!queryClient.getQueryData([QueryKey.WATCHED_EPISODES, uid, undefined])) return false;
				insertWatchedEpisodeCache(queryClient, uid, {
					id: `${tmdbId}_S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`,
					tmdbShowId: tmdbId,
					season,
					episode,
					episodeTitle: name,
					runtime,
					lastWatchedAt: now,
					watchedAt: now,
					watchCount: 1,
				});
				return true;
			}),
		[queryClient],
	);
}
