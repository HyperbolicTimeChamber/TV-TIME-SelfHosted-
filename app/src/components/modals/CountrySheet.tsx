import { useMemo, useState } from "react";
import { Animated, Keyboard, StyleSheet, Text, View } from "react-native";
// Gesture-handler Pressable: inside the sheet, React Native's lost taps to the sheet's gestures
import { Pressable } from "react-native-gesture-handler";
import { BottomSheetFlatList, BottomSheetScrollView } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import Icon from "../Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRegionProviders, useStoredRegions } from "../../hooks/useRegionProviders";
import { tmdbPosterUri } from "../../hooks/useTmdbImage";
import { useSharedShimmer } from "../SkeletonLine";
import SearchSheet, { NothingFound, SheetSearchHeader, searchSheetStyles } from "./SearchSheet";
import { displayProviders, shortProviderName } from "../../utils/providerNames";
import { requireOnline } from "../../utils/requireOnline";
import {
	buildRegionList,
	regionFlag,
	regionName,
	type RegionEntry,
} from "../../utils/watchRegions";
import {
	COUNTRY_SEARCH_MAX_LENGTH,
	PROVIDER_OPEN_GUARD_MS,
	type MediaType,
	IconName,
} from "../../enums";
import { colors, spacing, typography, themedStyles } from "../../theme";

const HIGH_SEAS_ART = require("../../../assets/high-seas.webp");
const HIGH_SEAS_RATIO = 240 / 253;

const ROW_H = 52;
const LOGO = 36;
const SKELETON_ROWS = [0, 1, 2, 3, 4];
/** When a service was last opened here: a double tap opens one */
let lastOpenAt = 0;

interface Props {
	visible: boolean;
	onClose: () => void;
	tmdbId: number;
	mediaType: MediaType;
	/** The viewer's country: left out of the list (the footer row shows it) */
	currentRegion: string | undefined;
	/** Opens a service; `link` is TMDB's watch page for the picked country */
	onOpen: (name: string, link: string | null) => void;
}

/**
 * Where to Watch "Other Countries": a search + every country (the ones whose services are already
 * stored first); tapping one shows that country's services in the sheet (skeleton while they
 * load, "Not Available to Stream" when none), the back arrow returns to the list. Fixed snap
 * heights — results, the detail and the keyboard never resize it (docs/claude/ui-misc.md Sheet
 * checks). Web: components/CountrySheet
 */
export default function CountrySheet({
	visible,
	onClose,
	tmdbId,
	mediaType,
	currentRegion,
	onOpen,
}: Readonly<Props>) {
	const insets = useSafeAreaInsets();
	const [input, setInput] = useState("");
	const [selected, setSelected] = useState<string | null>(null);
	const stored = useStoredRegions(tmdbId, mediaType, visible, selected);
	const storedSet = useMemo(() => new Set(stored), [stored]);
	const list = useMemo(
		() => buildRegionList(stored, input, currentRegion),
		[stored, input, currentRegion],
	);
	const [headerH, setHeaderH] = useState(0);
	// Opening again starts from the whole list
	const close = () => {
		setInput("");
		setSelected(null);
		onClose();
	};
	const pick = (entry: RegionEntry) => {
		// A second tap before the detail shows does nothing
		if (selected) return;
		// Only a country not on the phone yet calls the server
		if (!storedSet.has(entry.code) && !requireOnline()) return;
		Haptics.selectionAsync().catch(() => {});
		Keyboard.dismiss();
		setSelected(entry.code);
	};

	return (
		<SearchSheet
			visible={visible}
			onClose={close}
			// The detail steps back to the list first, then the sheet closes
			onBackKey={() => {
				if (!selected) return false;
				setSelected(null);
				return true;
			}}
		>
			{(keyboardH) => (
				<>
					{selected ? (
						<RegionDetail
							region={selected}
							tmdbId={tmdbId}
							mediaType={mediaType}
							onBack={() => setSelected(null)}
							onOpen={onOpen}
							bottomInset={insets.bottom}
						/>
					) : (
						<>
							<SheetSearchHeader
								title="Other Countries"
								value={input}
								onChange={setInput}
								placeholder="Search countries"
								maxLength={COUNTRY_SEARCH_MAX_LENGTH}
								label="Search countries"
								onHeight={setHeaderH}
							/>
							{list.length === 0 ? (
								<NothingFound
									hint={`Looked through every country for "${input.trim()}", but found none. Have you lost the way?`}
									headerH={headerH}
									keyboardH={keyboardH}
								/>
							) : (
								<BottomSheetFlatList
									// A tap while the keyboard is up lands the first time (not just closing it)
									keyboardShouldPersistTaps="handled"
									keyboardDismissMode="on-drag"
									data={list}
									keyExtractor={(e: RegionEntry) => e.code}
									contentContainerStyle={[
										searchSheetStyles.list,
										{ paddingBottom: insets.bottom + spacing.lg },
									]}
									getItemLayout={(_: unknown, index: number) => ({
										length: ROW_H,
										offset: ROW_H * index,
										index,
									})}
									renderItem={({ item }: { item: RegionEntry }) => (
										<Pressable
											onPress={() => pick(item)}
											accessibilityRole="button"
											accessibilityLabel={`${item.name}, show where to watch`}
											style={styles.row}
										>
											<Text style={styles.flag}>{item.flag}</Text>
											<Text style={styles.name} numberOfLines={1}>
												{item.name}
											</Text>
											<Icon name={IconName.CHEVRON_FORWARD} size={16} color={colors.textMuted} />
										</Pressable>
									)}
								/>
							)}
						</>
					)}
				</>
			)}
		</SearchSheet>
	);
}

/** One country's services in the sheet: back arrow, its name, then skeleton / services / none */
function RegionDetail({
	region,
	tmdbId,
	mediaType,
	onBack,
	onOpen,
	bottomInset,
}: Readonly<{
	region: string;
	tmdbId: number;
	mediaType: MediaType;
	onBack: () => void;
	onOpen: (name: string, link: string | null) => void;
	bottomInset: number;
}>) {
	const { data, isPending, isError } = useRegionProviders(tmdbId, mediaType, region);
	const shimmer = useSharedShimmer();
	const shown = data ? displayProviders(data.providers) : [];
	const name = regionName(region);

	return (
		<>
			<View style={searchSheetStyles.header}>
				<View style={styles.detailHead}>
					<Pressable
						onPress={onBack}
						hitSlop={12}
						accessibilityRole="button"
						accessibilityLabel="Back to countries"
						style={styles.back}
					>
						<Icon name={IconName.CHEVRON_BACK} size={22} color={colors.text} />
					</Pressable>
					<Text style={[searchSheetStyles.title, styles.detailTitle]} numberOfLines={1}>
						{`${regionFlag(region)} ${name}`}
					</Text>
					{shown.length > 0 && <Text style={styles.credit}>via JustWatch</Text>}
				</View>
			</View>
			<BottomSheetScrollView
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={[
					searchSheetStyles.list,
					{ paddingBottom: bottomInset + spacing.lg },
				]}
			>
				{isPending ? (
					<View accessibilityLabel="Loading where to watch">
						{SKELETON_ROWS.map((i) => (
							<View key={i} style={styles.row}>
								<Animated.View
									style={[styles.logo, searchSheetStyles.skeleton, { opacity: shimmer }]}
								/>
								<Animated.View style={[styles.skeletonLine, { opacity: shimmer }]} />
							</View>
						))}
					</View>
				) : isError || !data ? (
					<View style={styles.note}>
						<Text style={styles.noteTitle}>Couldn't Load Streaming Services</Text>
						<Text style={styles.noteHint}>Go back and pick the country again to retry.</Text>
					</View>
				) : shown.length === 0 ? (
					<View style={styles.empty}>
						<Image
							source={HIGH_SEAS_ART}
							style={styles.emptyArt}
							contentFit="contain"
							accessibilityIgnoresInvertColors
						/>
						<View style={styles.emptyText}>
							<Text style={styles.noteTitle}>Not Available to Stream</Text>
						</View>
					</View>
				) : (
					shown.map((p) => (
						<Pressable
							key={p.id}
							onPress={() => {
								const now = Date.now();
								if (now - lastOpenAt < PROVIDER_OPEN_GUARD_MS) return;
								lastOpenAt = now;
								Haptics.selectionAsync().catch(() => {});
								onOpen(p.name, data.link);
							}}
							accessibilityRole="link"
							accessibilityLabel={`Watch on ${p.name}`}
							style={styles.row}
						>
							<Image
								source={{ uri: tmdbPosterUri(p.logo, 40) }}
								style={styles.logo}
								contentFit="cover"
							/>
							<Text style={styles.name} numberOfLines={1}>
								{shortProviderName(p.name)}
							</Text>
						</Pressable>
					))
				)}
			</BottomSheetScrollView>
		</>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: spacing.md },
		flag: { fontSize: 22, width: 32, textAlign: "center" },
		name: { ...typography.body, fontSize: 15, flex: 1, color: colors.text },
		detailHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		back: { marginLeft: -spacing.xs },
		detailTitle: { flex: 1 },
		credit: { ...typography.caption, fontSize: 11, color: colors.textMuted },
		logo: { width: LOGO, height: LOGO, borderRadius: LOGO / 2 },
		skeletonLine: { height: 10, width: "40%", borderRadius: 4, backgroundColor: colors.border },
		note: { paddingVertical: spacing.lg, gap: 2 },
		noteTitle: { ...typography.body, fontWeight: "600", color: colors.text },
		noteHint: { ...typography.caption, color: colors.textMuted },
		empty: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			marginTop: spacing.lg,
			backgroundColor: colors.surfaceLight,
			borderRadius: 14,
			paddingVertical: spacing.md,
			paddingHorizontal: spacing.lg,
		},
		emptyArt: { width: 44, height: 44 / HIGH_SEAS_RATIO },
		emptyText: { flex: 1, gap: 2 },
	}),
);
