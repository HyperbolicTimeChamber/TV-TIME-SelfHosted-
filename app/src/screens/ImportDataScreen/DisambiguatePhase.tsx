import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { LegendList } from "@legendapp/list/react-native";
import { AnimatedModal } from "../../components";
import CandidateCard from "./CandidateCard";
import { TMDBMatch, AmbiguousMatch } from "../../services/tvtimeImport";
import { useWide } from "../../hooks/useLayout";
import { tmdbPosterUri } from "../../hooks/useTmdbImage";
import { colors, spacing } from "../../theme";
import { importStyles as styles } from "./styles";

interface Props {
	insetTop: number;
	current: AmbiguousMatch;
	disambigIndex: number;
	totalAmbiguous: number;
	candidates: TMDBMatch[];
	loadingMore: boolean;
	apiKey: string;
	onSelect: (match: TMDBMatch) => void;
	onSkip: () => void;
	onBack: () => void;
	onLoadMore: () => void;
}

export default function DisambiguatePhase({
	insetTop,
	current,
	disambigIndex,
	totalAmbiguous,
	candidates,
	loadingMore,
	apiKey,
	onSelect,
	onSkip,
	onBack,
	onLoadMore,
}: Readonly<Props>) {
	const [showInfo, setShowInfo] = useState(disambigIndex === 0);
	const listRef = useRef<any>(null);
	// Side by side pages: a tap shows the title on the right, where it's confirmed
	const wide = useWide();
	const [previewId, setPreviewId] = useState<number | null>(null);
	const preview = candidates.find((c) => c.tmdbId === previewId) ?? candidates[0] ?? null;

	useEffect(() => {
		listRef.current?.scrollToOffset({ offset: 0, animated: false });
	}, [disambigIndex]);

	// The picked mark travels in the rows: LegendList doesn't re-render on an outside change
	const pickedId = wide ? preview?.tmdbId : undefined;
	const rows = useMemo(
		() => candidates.map((c) => ({ ...c, _picked: c.tmdbId === pickedId })),
		[candidates, pickedId],
	);

	return (
		<View style={[styles.container, { paddingTop: insetTop + spacing.lg }]}>
			<View style={styles.pages}>
				<View style={styles.page}>
					{/* Info modal */}
					<AnimatedModal visible={showInfo} onClose={() => setShowInfo(false)}>
						<View style={styles.modalContent}>
							<Text style={styles.modalTitle}>Duplicate Results</Text>
							<Text style={styles.modalBody}>
								Some shows or movies from your TV Time export matched multiple results on TMDB. This
								can happen when names are shared across different shows, movies, remakes, or
								regional versions.
							</Text>
							<Text style={styles.modalBody}>
								Pick the correct match for each one so your watch history imports accurately. You
								can also skip any you don't want to import.
							</Text>
							<TouchableOpacity style={styles.modalButton} onPress={() => setShowInfo(false)}>
								<Text style={styles.modalButtonText}>Resolve</Text>
							</TouchableOpacity>
						</View>
					</AnimatedModal>

					{/* Header */}
					<View style={styles.disambigHeader}>
						<Text style={[styles.sectionTitle, { marginBottom: 0, flexShrink: 1 }]}>
							Resolve {disambigIndex + 1}/{totalAmbiguous}: "{current.tvTimeName}"
						</Text>
						<TouchableOpacity onPress={() => setShowInfo(true)} style={{ flexShrink: 0 }}>
							<Text style={styles.infoButton}>?</Text>
						</TouchableOpacity>
					</View>
					<View style={styles.expectedRow}>
						<Text style={styles.expectedLabel}>Type: </Text>
						<View
							style={[styles.typeBadge, current.mediaType === "movie" && styles.typeBadgeMovie]}
						>
							<Text style={styles.typeBadgeText}>
								{current.mediaType === "tv" ? "TV" : "MOVIE"}
							</Text>
						</View>
						<Text style={styles.expectedHint}>
							{" "}
							· {wide ? "Tap to compare" : "Tap to select"}, long press for details
						</Text>
					</View>

					{/* List */}
					<LegendList
						ref={listRef}
						data={rows}
						keyExtractor={(item) => String(item.tmdbId)}
						renderItem={({ item }) => (
							<CandidateCard
								item={item}
								apiKey={apiKey}
								picked={wide && item._picked}
								onPress={() => (wide ? setPreviewId(item.tmdbId) : onSelect(item))}
							/>
						)}
						onEndReached={onLoadMore}
						onEndReachedThreshold={0.5}
						contentContainerStyle={{ paddingBottom: 80 }}
						ListFooterComponent={
							loadingMore ? (
								<ActivityIndicator
									size="small"
									color={colors.primary}
									style={{ marginVertical: spacing.md }}
								/>
							) : null
						}
					/>

					{/* Fixed footer */}
					<View style={styles.disambigFooter}>
						<TouchableOpacity style={styles.disambigBackBtn} onPress={onBack}>
							<Text style={styles.disambigBackText}>&lt; Back</Text>
						</TouchableOpacity>
						<TouchableOpacity style={styles.disambigSkipBtn} onPress={onSkip}>
							<Text style={styles.disambigSkipText}>Skip &gt;</Text>
						</TouchableOpacity>
					</View>
				</View>
				{wide && preview && (
					<View style={styles.page}>
						<ScrollView style={styles.page} showsVerticalScrollIndicator={false}>
							{preview.posterPath ? (
								<Image
									source={{ uri: tmdbPosterUri(preview.posterPath, 140) }}
									style={styles.previewPoster}
									contentFit="cover"
								/>
							) : (
								<View style={[styles.previewPoster, styles.noPoster]}>
									<Text style={styles.noPosterText}>?</Text>
								</View>
							)}
							<Text style={styles.previewTitle}>{preview.tmdbName}</Text>
							<Text style={styles.previewYear}>{preview.year || "N/A"}</Text>
							<Text style={styles.previewText}>
								{preview.overview || "No description available"}
							</Text>
						</ScrollView>
						<View style={styles.reviewFooter}>
							<TouchableOpacity style={styles.primaryButton} onPress={() => onSelect(preview)}>
								<Text style={styles.buttonText}>This One</Text>
							</TouchableOpacity>
						</View>
					</View>
				)}
			</View>
		</View>
	);
}
