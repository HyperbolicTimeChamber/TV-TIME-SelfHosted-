import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { MediaType, TrailerState, YOUTUBE_ANDROID_PACKAGE } from "../enums";
import { useTitleExtras } from "../hooks/useTitleExtras";
import { useTrailer } from "../hooks/useTrailer";
import { colors, spacing, themedStyles, typography } from "../theme";
import type { Trailer } from "../types";
import { openService } from "../utils/openService";
import { MISSING_THUMB_WIDTH, trailerThumbs, trailerWatchUrl } from "../utils/trailer";
import { useSharedShimmer } from "./SkeletonLine";
import TrailerPlayer from "./TrailerPlayer";

/** The art says "Movie Trailer"; a show gets its "Trailer" cut */
const TAGS = {
	[MediaType.MOVIE]: require("../../assets/trailer-tag-movie.webp"),
	[MediaType.TV]: require("../../assets/trailer-tag.webp"),
};
const TAG_RATIO = 400 / 248;
const FADE_MS = 200;

interface Props {
	tmdbId: number;
	mediaType: MediaType;
	title: string;
	/** The player opened / closed (the page's swipe back would take the seek bar's drags) */
	onPlayingChange?: (playing: boolean) => void;
}

/** Info page trailer, under Where to Watch: its thumbnail, played in place by YouTube's player. None → nothing */
export default function TrailerCard({ tmdbId, mediaType, title, onPlayingChange }: Readonly<Props>) {
	const { trailers, trailersPending } = useTitleExtras(tmdbId, mediaType);
	const shimmer = useSharedShimmer();
	if (trailers?.length) {
		return (
			<View style={styles.section}>
				<Card
					// Another title (a link reuses the page) starts over on its thumbnail
					key={`${mediaType}${tmdbId}`}
					trailers={trailers}
					mediaType={mediaType}
					title={title}
					onPlayingChange={onPlayingChange}
				/>
			</View>
		);
	}
	if (!trailersPending) return null;
	return (
		<View style={styles.section}>
			<Animated.View style={[styles.card, styles.skeleton, { opacity: shimmer }]} />
		</View>
	);
}

function Card({
	trailers,
	mediaType,
	title,
	onPlayingChange,
}: Readonly<Omit<Props, "tmdbId"> & { trailers: Trailer[] }>) {
	const { state, trailer, play, stop, block, fail } = useTrailer(trailers);
	const thumbs = trailerThumbs(trailers[0].key);
	const [thumb, setThumb] = useState(0);
	const nextThumb = () => setThumb((t) => t + 1);
	const playing = state === TrailerState.PLAYING;
	const blocked = state === TrailerState.BLOCKED;

	// Another screen on top: no sound from a page that can't be seen
	const focused = useIsFocused();
	useEffect(() => {
		if (!focused) stop();
	}, [focused, stop]);
	useEffect(() => {
		onPlayingChange?.(playing);
		return () => onPlayingChange?.(false);
	}, [playing, onPlayingChange]);

	if (playing) {
		return (
			<View style={styles.card}>
				<TrailerPlayer key={trailer.key} videoKey={trailer.key} onFail={fail} onBlock={block} />
			</View>
		);
	}
	return (
		<Pressable
			onPress={blocked ? () => openService(trailerWatchUrl(trailers[0].key), YOUTUBE_ANDROID_PACKAGE) : play}
			accessibilityRole={blocked ? "link" : "button"}
			accessibilityLabel={blocked ? `Open ${title} trailer in YouTube` : `Play ${title} trailer`}
			style={({ pressed }) => [styles.card, pressed && styles.pressed]}
		>
			{thumb < thumbs.length && (
				<Image
					source={{ uri: thumbs[thumb] }}
					style={StyleSheet.absoluteFill}
					contentFit="cover"
					transition={FADE_MS}
					onError={nextThumb}
					onLoad={(e) => {
						if (e.source.width <= MISSING_THUMB_WIDTH) nextThumb();
					}}
				/>
			)}
			<View style={styles.shade} />
			{blocked ? (
				<View style={styles.outside}>
					<Ionicons name="logo-youtube" size={20} color={colors.onImage} />
					<Text style={styles.outsideText}>Open in YouTube</Text>
				</View>
			) : (
				<View style={styles.ring}>
					<Ionicons name="play" size={30} color={colors.onImage} style={styles.play} />
				</View>
			)}
			<Image source={TAGS[mediaType]} style={styles.tag} contentFit="contain" />
		</Pressable>
	);
}

const RING = 60;

const styles = themedStyles(() =>
	StyleSheet.create({
		// In line with the description and Where to Watch. The margin stays off the card itself: there
		// it comes off the 16:9 height, and the card ends up narrower than the page
		section: { marginTop: spacing.xl, paddingHorizontal: spacing.sm },
		card: {
			width: "100%",
			aspectRatio: 16 / 9,
			borderRadius: 12,
			overflow: "hidden",
			backgroundColor: colors.surface,
			alignItems: "center",
			justifyContent: "center",
		},
		pressed: { transform: [{ scale: 0.98 }], opacity: 0.85 },
		skeleton: { backgroundColor: colors.border },
		// Over any thumbnail, bright ones too: the same in both themes
		shade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0, 0, 0, 0.42)" },
		ring: {
			width: RING,
			height: RING,
			borderRadius: RING / 2,
			borderWidth: 2,
			borderColor: colors.onImage,
			backgroundColor: "rgba(0, 0, 0, 0.5)",
			alignItems: "center",
			justifyContent: "center",
		},
		// The triangle's weight sits left of its box
		play: { marginLeft: 4 },
		outside: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
			minHeight: 44,
			paddingHorizontal: spacing.lg,
			borderRadius: 22,
			backgroundColor: "rgba(0, 0, 0, 0.65)",
		},
		outsideText: { ...typography.subtitle, fontSize: 14, color: colors.onImage },
		tag: { position: "absolute", right: 8, bottom: 8, width: "26%", aspectRatio: TAG_RATIO },
	}),
);
