import { useEffect, useRef, useState } from "react";
import { IoLogoYoutube } from "react-icons/io5";
import Icon from "./Icon";
import { MediaType, TRAILER_GIVE_UP_MS, TRAILER_KEY, TrailerState, IconName } from "@app/enums";
import { useTitleExtras } from "@app/hooks/useTitleExtras";
import { useTrailer } from "@app/hooks/useTrailer";
import type { Trailer } from "@app/types";
import { MISSING_THUMB_WIDTH, trailerThumbs, trailerWatchUrl } from "@app/utils/trailer";
import { loadYouTubeApi } from "../utils/youtubePlayer";
import SkeletonBlock from "./SkeletonBlock";
import styles from "./styles/TrailerCard.module.scss";

/** The art says "Movie Trailer"; a show gets its "Trailer" cut */
const TAGS = { [MediaType.MOVIE]: "/trailer-tag-movie.webp", [MediaType.TV]: "/trailer-tag.webp" };

interface Props {
	tmdbId: number;
	mediaType: MediaType;
	title: string;
}

/** Info page trailer, under Where to Watch: its thumbnail, played in place by YouTube's player. None → nothing.
 *  App: components/TrailerCard */
export default function TrailerCard({ tmdbId, mediaType, title }: Props) {
	const { trailers, trailersPending } = useTitleExtras(tmdbId, mediaType);
	if (trailers?.length) {
		// Another title (same page) starts over on its thumbnail
		return <Card key={`${mediaType}${tmdbId}`} trailers={trailers} mediaType={mediaType} title={title} />;
	}
	return trailersPending ? <SkeletonBlock className={styles.card} /> : null;
}

function Card({ trailers, mediaType, title }: { trailers: Trailer[]; mediaType: MediaType; title: string }) {
	const { state, trailer, play, block, fail } = useTrailer(trailers);
	const thumbs = trailerThumbs(trailers[0].key);
	const [thumb, setThumb] = useState(0);
	const nextThumb = () => setThumb((t) => t + 1);

	if (state === TrailerState.PLAYING) {
		return (
			<div className={styles.card}>
				<Player key={trailer.key} videoKey={trailer.key} onFail={fail} onBlock={block} />
			</div>
		);
	}
	const face = (
		<>
			{thumb < thumbs.length && (
				<img
					className={styles.thumb}
					src={thumbs[thumb]}
					alt=""
					loading="lazy"
					onError={nextThumb}
					onLoad={(e) => {
						if (e.currentTarget.naturalWidth <= MISSING_THUMB_WIDTH) nextThumb();
					}}
				/>
			)}
			<span className={styles.shade} />
			{state === TrailerState.BLOCKED ? (
				<span className={styles.outside}>
					<IoLogoYoutube size={20} />
					Open in YouTube
				</span>
			) : (
				<span className={styles.ring}>
					<Icon name={IconName.PLAY} size={30} />
				</span>
			)}
			<img className={styles.tag} src={TAGS[mediaType]} alt="" />
		</>
	);
	return state === TrailerState.BLOCKED ? (
		<a
			className={styles.card}
			href={trailerWatchUrl(trailers[0].key)}
			target="_blank"
			rel="noopener noreferrer"
			aria-label={`Open ${title} trailer in YouTube`}
		>
			{face}
		</a>
	) : (
		<button type="button" className={styles.card} onClick={play} aria-label={`Play ${title} trailer`}>
			{face}
		</button>
	);
}

/** YouTube's own player. It replaces the element it's given, so it gets one React doesn't own */
function Player({ videoKey, onFail, onBlock }: { videoKey: string; onFail: () => void; onBlock: () => void }) {
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!TRAILER_KEY.test(videoKey)) return onFail();
		let gone = false;
		let player: { destroy: () => void } | null = null;
		const giveUp = window.setTimeout(onBlock, TRAILER_GIVE_UP_MS);
		loadYouTubeApi()
			.then((YT) => {
				if (gone || !box.current) return;
				const el = document.createElement("div");
				box.current.appendChild(el);
				player = new YT.Player(el, {
					videoId: videoKey,
					width: "100%",
					height: "100%",
					playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: window.location.origin },
					events: {
						onReady: (e) => {
							window.clearTimeout(giveUp);
							e.target.playVideo();
						},
						onError: () => {
							if (!gone) onFail();
						},
					},
				});
			})
			.catch(() => {
				if (!gone) onBlock();
			});
		return () => {
			gone = true;
			window.clearTimeout(giveUp);
			player?.destroy();
		};
	}, [videoKey, onFail, onBlock]);
	return <div ref={box} className={styles.player} />;
}
