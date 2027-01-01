import React, { memo } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Image } from "expo-image";
import Icon from "../../../components/Icon";
import { colors, isLightTheme, mixHex, themedStyles } from "../../../theme";
import { HistoryPill, IconName } from "../../../enums";
import { tmdbBlurredBackdropUri, tmdbLogoUri } from "../../../hooks/useTmdbImage";
import type { HistoryCard } from "../../../utils";
import { BLUR_RADIUS } from "../styles";
import ProgressPill from "./ProgressPill";
import WatchCountPill from "../../../components/WatchCountPill";
import StatusPill from "../../../components/StatusPill";
import { CARD_ASPECT, styles } from "./styles";

/** The width a card's title logo is loaded for */
const LOGO_W = 260;

/** Status colours at 60% (hex alpha 99) — translucent over the backdrop */
export const PILL_COLOR = themedStyles<Record<HistoryPill, string>>(() => ({
	[HistoryPill.WATCHING]: `${colors.stopBlue}99`,
	[HistoryPill.REWATCHING]: `${colors.stopBlue}99`,
	[HistoryPill.COMPLETED]: `${colors.watchedGreen}99`,
	[HistoryPill.PAUSED]: `${colors.destructiveRed}99`,
}));

/** The card's own status pills: a light card puts them on cardPillBase, so white text stays readable */
const CARD_PILL_COLOR = themedStyles<Record<HistoryPill, string>>(() => {
	const base = colors.cardPillBase;
	const on = (color: `#${string}`) =>
		base === "transparent" ? `${color}99` : mixHex(base, color, 0.6);
	return {
		[HistoryPill.WATCHING]: on(colors.stopBlue),
		[HistoryPill.REWATCHING]: on(colors.stopBlue),
		[HistoryPill.COMPLETED]: on(colors.watchedGreen),
		[HistoryPill.PAUSED]: on(colors.destructiveRed),
	};
});

/** Watch History card (16:9): logo + title + status, time spent, progress, Ongoing/Ended */
function HistoryCardView({
	card,
	width,
	onPress,
	onAddToList,
}: {
	card: HistoryCard & { listCount?: number };
	/** Its column's width: the card is at least 16:9 */
	width: number;
	onPress: () => void;
	/** Opens the Add to List sheet for this title */
	onAddToList?: () => void;
}) {
	const listCount = card.listCount ?? 0;
	return (
		<TouchableOpacity
			style={[styles.card, { minHeight: width / CARD_ASPECT }]}
			onPress={onPress}
			activeOpacity={0.85}
		>
			{card.backdropPath && (
				<Image
					source={{ uri: tmdbBlurredBackdropUri(card.backdropPath) }}
					recyclingKey={card.id}
					style={StyleSheet.absoluteFill}
					contentFit="cover"
					// Show the top of the backdrop (faces / titles sit there), like calendar cards
					contentPosition="top"
					blurRadius={BLUR_RADIUS}
				/>
			)}
			<View style={[StyleSheet.absoluteFill, styles.cardOverlay]} />

			<View style={styles.topBlock}>
				<View style={styles.topRow}>
					{/* Logo when TMDB has one (name only as the fallback): 56px tall, width
					    from its shape, never wider than the space left of the corner pill */}
					{card.logoPath ? (
						// A white title logo vanishes on a light card: darkened, its own shapes and colours
						// still told apart
						<View style={[styles.logo, isLightTheme() && styles.logoOnLight]}>
							<Image
								source={{ uri: tmdbLogoUri(card.logoPath, LOGO_W) }}
								style={StyleSheet.absoluteFill}
								contentFit="contain"
								contentPosition="left center"
								accessibilityLabel={card.title}
							/>
						</View>
					) : (
						<Text style={styles.cardTitle} numberOfLines={2}>
							{card.title}
						</Text>
					)}
					{/* Where the Ongoing / Ended pill was: Add to List, bookmark filled when the title is
					    in a list */}
					{onAddToList && (
						<TouchableOpacity
							onPress={onAddToList}
							activeOpacity={0.7}
							hitSlop={8}
							style={[styles.listButton, listCount > 0 && styles.listButtonActive]}
							accessibilityRole="button"
							accessibilityLabel={
								listCount > 0
									? `Add to List, in ${listCount} ${listCount === 1 ? "list" : "lists"}`
									: "Add to List"
							}
						>
							<Icon
								name={IconName.BOOKMARK}
								filled={listCount > 0}
								size={20}
								color={colors.onImage}
							/>
						</TouchableOpacity>
					)}
				</View>
			</View>

			<View style={styles.bottomRow}>
				{/* Bottom-left: status pill above one slot — progress / up to date / paused,
				    else the watch count */}
				<View style={styles.leftBlock}>
					{/* Ongoing / Ended / year, over the status pill */}
					{card.tag && (
						<View style={styles.tagPill}>
							<Text style={styles.tag}>{card.tag}</Text>
						</View>
					)}
					{card.pill && card.pillLabel && (
						<StatusPill
							label={card.pillLabel}
							color={CARD_PILL_COLOR[card.pill]}
							count={card.pillCount}
						/>
					)}
					{card.progress ? (
						<ProgressPill kind={card.progress.kind} percent={card.progress.percent} />
					) : card.watchCount != null ? (
						<WatchCountPill count={card.watchCount} onCard />
					) : null}
				</View>
				{/* The big numbers stay unscaled: enlarged beside "Currently Watching" they ran off the card */}
				{(card.lastWatched || card.timeSpent) && (
					<View style={styles.timeBlock}>
						{card.lastWatched && (
							<>
								<Text style={styles.timeLabel}>Last Watched</Text>
								<Text maxFontSizeMultiplier={1} style={[styles.timeSpent, styles.statGap]}>
									{card.lastWatched}
								</Text>
							</>
						)}
						{card.timeSpent && (
							<>
								<Text style={styles.timeLabel}>Total Time Spent</Text>
								<Text maxFontSizeMultiplier={1} style={styles.timeSpent}>
									{card.timeSpent}
								</Text>
							</>
						)}
					</View>
				)}
			</View>
		</TouchableOpacity>
	);
}

export default memo(HistoryCardView);
