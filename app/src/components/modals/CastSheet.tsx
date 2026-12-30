import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Animated, Linking, StyleSheet, Text, View } from "react-native";
// Gesture-handler Pressable: inside the sheet, React Native's lost taps to the sheet's gestures
import { Pressable } from "react-native-gesture-handler";
import { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { Image } from "expo-image";
import Icon from "../Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCastPages } from "../../hooks/useTitleExtras";
import { tmdbPosterUri } from "../../hooks/useTmdbImage";
import { useSharedShimmer } from "../SkeletonLine";
import { useResolveSubjectLink } from "../../hooks/useSubjectLink";
import { personSubject } from "../../utils/subjectLink";
import { CAST_SEARCH_DEBOUNCE_MS, CAST_SEARCH_MAX_LENGTH, MediaType, IconName } from "../../enums";
import type { CastMember } from "../../types";
import SearchSheet, { NothingFound, SheetSearchHeader, searchSheetStyles } from "./SearchSheet";
import { colors, spacing, typography, themedStyles } from "../../theme";

const AVATAR = 52;
const ROW_H = AVATAR + spacing.md * 2;
const SKELETON_ROWS = [0, 1, 2, 3, 4, 5, 6];
const PHOTO_FADE_MS = 200;
/** While a new search loads, the last results stay — dimmed, so it reads as "updating" */
const STALE_OPACITY = 0.45;

interface Props {
	visible: boolean;
	onClose: () => void;
	tmdbId: number;
	mediaType: MediaType;
	title: string;
	/** Everyone in the cast (the header's count, whatever the search shows) */
	castTotal: number;
}

/** A show cast member's episode count (movies show none) */
function castStat(m: CastMember, mediaType: MediaType): string | null {
	if (mediaType !== MediaType.TV) return null;
	const n = m.episodes ?? 0;
	return `${n} ${n === 1 ? "episode" : "episodes"}`;
}

/**
 * The info page's View All cast: everyone, in list view (photo, name, part, a show's episode
 * count), a page at a time from the titleCastPage CF as the list nears its end. A search (name or
 * character) runs on the whole cast server-side, a quarter second after typing stops
 */
export default function CastSheet({
	visible,
	onClose,
	tmdbId,
	mediaType,
	title,
	castTotal,
}: Readonly<Props>) {
	const insets = useSafeAreaInsets();
	const shimmer = useSharedShimmer();
	const resolveLink = useResolveSubjectLink();
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	useEffect(() => {
		const t = setTimeout(() => setQuery(input.trim()), CAST_SEARCH_DEBOUNCE_MS);
		return () => clearTimeout(t);
	}, [input]);
	const { data, isPending, isPlaceholderData, fetchNextPage, hasNextPage, isFetchingNextPage } =
		useCastPages(tmdbId, mediaType, visible, query);
	const members = useMemo(() => data?.pages.flatMap((p) => p.members) ?? [], [data]);
	const [headerH, setHeaderH] = useState(0);
	// Opening again starts from the whole cast
	const close = () => {
		setInput("");
		setQuery("");
		onClose();
	};

	return (
		<SearchSheet visible={visible} onClose={close}>
			{(keyboardH) => (
				<>
					<SheetSearchHeader
						title="Cast"
						subtitle={`${title} · ${castTotal} ${castTotal === 1 ? "person" : "people"}`}
						value={input}
						onChange={setInput}
						placeholder="Search by name or character"
						maxLength={CAST_SEARCH_MAX_LENGTH}
						label="Search the cast"
						onHeight={setHeaderH}
					/>
					{isPending ? (
						<View style={searchSheetStyles.list}>
							{SKELETON_ROWS.map((i) => (
								<View key={i} style={styles.row}>
									<Animated.View
										style={[styles.avatar, searchSheetStyles.skeleton, { opacity: shimmer }]}
									/>
									<View style={styles.rowText}>
										<Animated.View style={[styles.skeletonLine, { opacity: shimmer }]} />
										<Animated.View
											style={[styles.skeletonLine, styles.skeletonShort, { opacity: shimmer }]}
										/>
									</View>
								</View>
							))}
						</View>
					) : members.length === 0 ? (
						<NothingFound
							hint={`Searched the whole cast for "${query}", but nothing happened. Have you lost the way?`}
							headerH={headerH}
							keyboardH={keyboardH}
						/>
					) : (
						<BottomSheetFlatList
							key={query}
							style={isPlaceholderData && styles.stale}
							// A row tap while the keyboard is up lands the first time (not just closing it)
							keyboardShouldPersistTaps="handled"
							keyboardDismissMode="on-drag"
							data={members}
							keyExtractor={(m: CastMember) => String(m.id)}
							contentContainerStyle={[
								searchSheetStyles.list,
								{ paddingBottom: insets.bottom + spacing.lg },
							]}
							getItemLayout={(_: unknown, index: number) => ({
								length: ROW_H,
								offset: ROW_H * index,
								index,
							})}
							onEndReached={() => {
								if (hasNextPage && !isFetchingNextPage) fetchNextPage();
							}}
							onEndReachedThreshold={0.5}
							ListFooterComponent={
								isFetchingNextPage ? (
									<ActivityIndicator style={styles.more} color={colors.primary} />
								) : null
							}
							renderItem={({ item }: { item: CastMember }) => (
								<View
									style={styles.row}
									accessible
									accessibilityLabel={[
										item.name,
										item.character && `as ${item.character}`,
										castStat(item, mediaType),
									]
										.filter(Boolean)
										.join(", ")}
								>
									<View style={styles.avatar}>
										{item.profile ? (
											<Image
												source={{ uri: tmdbPosterUri(item.profile, AVATAR) }}
												style={styles.avatarPhoto}
												contentFit="cover"
												transition={PHOTO_FADE_MS}
												recyclingKey={String(item.id)}
											/>
										) : (
											<Icon name={IconName.PERSON} filled size={24} color={colors.textMuted} />
										)}
									</View>
									<View style={styles.rowText}>
										<Text style={styles.name} numberOfLines={1}>
											{item.name}
										</Text>
										{item.character ? (
											<Text style={styles.character} numberOfLines={1}>
												{item.character}
											</Text>
										) : null}
									</View>
									<View style={styles.rowEnd}>
										{castStat(item, mediaType) && (
											<Text style={styles.stat}>{castStat(item, mediaType)}</Text>
										)}
										<Pressable
											hitSlop={10}
											onPress={() => {
												resolveLink(personSubject(item, { tmdbId, mediaType }))
													.then((url) => Linking.openURL(url))
													.catch(() => {});
											}}
											accessibilityRole="link"
											accessibilityLabel={`${item.name}, view on IMDb`}
										>
											<Text style={styles.imdbLink}>IMDb</Text>
										</Pressable>
									</View>
								</View>
							)}
						/>
					)}
				</>
			)}
		</SearchSheet>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		stale: { opacity: STALE_OPACITY },
		row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: spacing.md },
		avatar: {
			width: AVATAR,
			height: AVATAR,
			borderRadius: AVATAR / 2,
			overflow: "hidden",
			backgroundColor: colors.surfaceLight,
			alignItems: "center",
			justifyContent: "center",
		},
		avatarPhoto: { width: AVATAR, height: AVATAR },
		rowText: { flex: 1, gap: 2 },
		name: { ...typography.body, fontWeight: "600", color: colors.text },
		character: { ...typography.caption, color: colors.textSecondary },
		rowEnd: { alignItems: "flex-end", gap: 2 },
		stat: { ...typography.caption, color: colors.textMuted, fontVariant: ["tabular-nums"] },
		imdbLink: { ...typography.caption, fontWeight: "600", color: colors.primary },
		skeletonLine: { height: 10, width: "60%", borderRadius: 4, backgroundColor: colors.border },
		skeletonShort: { width: "35%", marginTop: 6 },
		more: { marginVertical: spacing.lg },
	}),
);
