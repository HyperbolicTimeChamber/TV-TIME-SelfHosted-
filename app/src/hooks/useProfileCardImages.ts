import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuthStore } from "../stores";
import { CacheKey, MediaType, WatchStatus } from "../types";
import { EnrichedTrackingItem } from "./useWatchlist";

export interface ProfileCardImages {
	episodeBackdrop: string | null;
	movieBackdrop: string | null;
	trackingPosters: string[];
	watchTimePosters: string[];
}

const COLLAGE_COUNT = 16;

function pickRandom<T>(arr: T[], count: number, allowRepeat = false): T[] {
	if (arr.length === 0) return [];
	if (allowRepeat) {
		const tiled: T[] = [];
		while (tiled.length < count) tiled.push(...arr);
		return tiled.sort(() => Math.random() - 0.5).slice(0, count);
	}
	return [...arr].sort(() => Math.random() - 0.5).slice(0, count);
}

/** `item` is undefined when the watchlist has no TV show / completed movie with a backdrop */
function getBackdrop(item: EnrichedTrackingItem | undefined): string | null {
	return item?.catalogShow?.backdropPath ?? null;
}

const NO_IMAGES: ProfileCardImages = {
	episodeBackdrop: null,
	movieBackdrop: null,
	trackingPosters: [],
	watchTimePosters: [],
};

export function useProfileCardImages(watchlist: EnrichedTrackingItem[]) {
	const userId = useAuthStore((s) => s.user?.uid);
	const [images, setImages] = useState<ProfileCardImages>(NO_IMAGES);

	// The saved collage is shown only to the account it was made from
	useEffect(() => {
		setImages(NO_IMAGES);
		let alive = true;
		AsyncStorage.getItem(CacheKey.PROFILE_CARD_IMAGES).then((raw) => {
			if (!alive || !raw) return;
			try {
				const parsed = JSON.parse(raw);
				if (parsed.userId !== userId) return;
				setImages({
					episodeBackdrop: parsed.episodeBackdrop ?? null,
					movieBackdrop: parsed.movieBackdrop ?? null,
					trackingPosters: parsed.trackingPosters ?? [],
					watchTimePosters: parsed.watchTimePosters ?? [],
				});
			} catch {}
		});
		return () => {
			alive = false;
		};
	}, [userId]);

	useEffect(() => {
		if (watchlist.length === 0) return;

		const tvShows = watchlist.filter((w) => w.mediaType === MediaType.TV && getBackdrop(w));
		const movies = watchlist.filter(
			(w) =>
				w.mediaType === MediaType.MOVIE && w.status === WatchStatus.COMPLETED && getBackdrop(w),
		);
		const allWithPosters = watchlist.filter((w) => w.posterPath);

		const latestTV = [...tvShows].sort((a, b) => {
			const aTime = a.lastWatchedAt?.toMillis?.() ?? 0;
			const bTime = b.lastWatchedAt?.toMillis?.() ?? 0;
			return bTime - aTime;
		})[0];

		const latestMovie = [...movies].sort((a, b) => {
			const aTime = a.lastWatchedAt?.toMillis?.() ?? 0;
			const bTime = b.lastWatchedAt?.toMillis?.() ?? 0;
			return bTime - aTime;
		})[0];

		const allPosterPaths = allWithPosters.map((w) => w.posterPath!);
		const useScatter = allPosterPaths.length >= 10;
		const trackingPosters = pickRandom(allPosterPaths, COLLAGE_COUNT, useScatter);
		const watchTimePosters = pickRandom(allPosterPaths, COLLAGE_COUNT, useScatter);

		const updated: ProfileCardImages = {
			episodeBackdrop: getBackdrop(latestTV),
			movieBackdrop: getBackdrop(latestMovie),
			trackingPosters,
			watchTimePosters,
		};

		setImages(updated);
		const owner = useAuthStore.getState().user?.uid;
		AsyncStorage.setItem(
			CacheKey.PROFILE_CARD_IMAGES,
			JSON.stringify({ userId: owner, ...updated }),
		).catch(() => {});
	}, [watchlist]);

	return images;
}
