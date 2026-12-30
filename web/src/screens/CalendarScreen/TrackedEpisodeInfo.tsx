import EpisodeDetailModal from "../../components/EpisodeDetailModal";
import TrackedEpisode, {
	type TrackedEpisodeInfoProps,
} from "@app/screens/CalendarScreen/TrackedEpisode";

/** An aired episode's info card with real watch buttons (app TrackedEpisode, the web's own modal) */
export default function TrackedEpisodeInfo(props: TrackedEpisodeInfoProps) {
	return <TrackedEpisode Modal={EpisodeDetailModal} {...props} />;
}
