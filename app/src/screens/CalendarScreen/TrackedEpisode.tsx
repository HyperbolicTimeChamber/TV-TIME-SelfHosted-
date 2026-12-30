import { useEffect, useRef, type ComponentType } from "react";
import { useSeasonActions } from "../../components/useSeasonActions";
import { useShowDetailActions } from "../DetailScreens/useShowDetailActions";
import { MediaType, type EpisodeDetailModalProps } from "../../types";
import type { CalendarEpisode } from "../useCalendarScreen";

export interface TrackedEpisodeInfoProps {
	episode: CalendarEpisode;
	onShowPress: () => void;
	onClose: () => void;
	/** The episode can't be opened for marking (show / season data missing) */
	onUnavailable: () => void;
}

interface Props extends TrackedEpisodeInfoProps {
	/** The platform's own episode card (app / web EpisodeDetailModal) */
	Modal: ComponentType<EpisodeDetailModalProps>;
}

/**
 * Info card of an aired episode with real watch buttons: the season list's own marking logic
 * (tracking advance, rewatch rules, "Whoa there Speedster!" backfill) driven for one episode.
 * Renders nothing until the show, its tracking doc and watched counts are in. App and web share
 * it: no React Native in here.
 */
export default function TrackedEpisode({
	Modal,
	episode,
	onShowPress,
	onClose,
	onUnavailable,
}: Props) {
	const { show, episodesBySeason, watchlistItem, trackingLoading, seasonLayout, error } =
		useShowDetailActions(episode.tmdbShowId, MediaType.TV);
	const season = show?.seasons?.find((s) => s.season_number === episode.season);
	if (!show || !season) {
		return <Unavailable ready={!!show || !!error} onUnavailable={onUnavailable} />;
	}
	return (
		<Opener
			Modal={Modal}
			key={`${episode.tmdbShowId}_${episode.season}_${episode.episode}`}
			episode={episode}
			season={season}
			episodesBySeason={episodesBySeason}
			watchlistItem={watchlistItem}
			trackingLoading={trackingLoading}
			seasonLayout={seasonLayout}
			onShowPress={onShowPress}
			onClose={onClose}
			onUnavailable={onUnavailable}
		/>
	);
}

/** Show failed to load, or loaded without this season → give up; show still loading → wait */
function Unavailable({ ready, onUnavailable }: { ready: boolean; onUnavailable: () => void }) {
	useEffect(() => {
		if (ready) onUnavailable();
	}, [ready, onUnavailable]);
	return null;
}

function Opener({
	Modal,
	episode,
	season,
	episodesBySeason,
	watchlistItem,
	trackingLoading,
	seasonLayout,
	onShowPress,
	onClose,
	onUnavailable,
}: Props & {
	season: NonNullable<
		NonNullable<NonNullable<ReturnType<typeof useShowDetailActions>["show"]>["seasons"]>[number]
	>;
	episodesBySeason: ReturnType<typeof useShowDetailActions>["episodesBySeason"];
	watchlistItem: any;
	trackingLoading: boolean;
	seasonLayout: ReturnType<typeof useShowDetailActions>["seasonLayout"];
}) {
	const a = useSeasonActions({
		tmdbId: episode.tmdbShowId,
		season,
		showTitle: episode.showTitle,
		showPosterPath: episode.posterPath,
		showBackdropPath: episode.backdropPath,
		isTracked: !!watchlistItem,
		preloadedEpisodes: episodesBySeason.get(season.season_number),
		trackingItem: watchlistItem,
		seasonLayout,
		episodesBySeason,
	});
	const opened = useRef(false);
	const ready = !trackingLoading && !a.isLoading && !a.watchedLoading;
	useEffect(() => {
		if (opened.current || !ready) return;
		const tmdbEp = a.episodes.find((e: any) => e.episode_number === episode.episode);
		if (!tmdbEp) {
			opened.current = true;
			onUnavailable();
			return;
		}
		opened.current = true;
		a.handleEpisodePress(tmdbEp);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ready]);

	const d = a.epInfoData;
	if (!d) return null;
	return (
		<Modal
			visible={a.epInfoVisible}
			tmdbId={d.tmdbId}
			showTitle={d.showTitle}
			showPosterPath={d.showPosterPath}
			showBackdropPath={d.showBackdropPath}
			episodes={d.episodes}
			initialIndex={d.initialIndex}
			watchedKeys={d.watchedKeys}
			currentNextEpisode={d.currentNextEpisode}
			rewatchCount={d.rewatchCount}
			onMarkWatched={a.handleCarouselMark}
			onMarkWatchedThrough={a.handleCarouselMarkThrough}
			onUnmarkWatched={a.handleCarouselUnmark}
			onShowPress={onShowPress}
			onClose={onClose}
		/>
	);
}
