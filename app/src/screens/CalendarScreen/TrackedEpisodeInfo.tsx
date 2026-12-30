import EpisodeDetailModal from "../../components/modals/EpisodeDetailModal";
import TrackedEpisode, { type TrackedEpisodeInfoProps } from "./TrackedEpisode";

/** An aired episode's info card with real watch buttons (TrackedEpisode) */
export default function TrackedEpisodeInfo(props: TrackedEpisodeInfoProps) {
	return <TrackedEpisode Modal={EpisodeDetailModal} {...props} />;
}
