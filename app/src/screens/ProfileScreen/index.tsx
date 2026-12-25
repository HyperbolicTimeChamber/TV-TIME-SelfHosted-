import React, { useLayoutEffect, useCallback, useState, useEffect, useRef } from "react";
import {
	View,
	Text,
	TouchableOpacity,
	ScrollView,
	PixelRatio,
	useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useNavigation, useFocusEffect, useIsFocused } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../stores";
import {
	useUserStats,
	useWatchlist,
	useWeeklyActivity,
	useProfileCardImages,
	useCompletedShows,
	useWatchingCount,
} from "../../hooks";
import { useWide } from "../../hooks/useLayout";
import { colors } from "../../theme";
import { ProfileStackParamList, Route, MediaType } from "../../types";
import WeeklyChart from "../../components/WeeklyChart";
import StatCard from "./StatCard";
import WeeklyRate from "./WeeklyRate";
import CircleButton from "../../components/CircleButton";
import WatchHistoryButton from "./WatchHistoryButton";
import { CircleButtonTone } from "../../enums";

/** Same height as the Hall of Shame pill; gear fills ~55% of it */
const ACTION_HEIGHT = 56;
const SETTINGS_ICON = Math.round(ACTION_HEIGHT * 0.55);
import CollageCard from "./CollageCard";
import CompletedSections from "./CompletedSections";
import CustomLists from "./CustomLists";
import { styles } from "./styles";
import { formatCount, formatTime, scaledPhotoURL } from "../../utils";
import ProfilePhotoViewer, { type ThumbRect } from "./ProfilePhotoViewer";
import { useLocalProfile } from "../../stores/localProfileStore";
import { profilePhotoUri } from "../../services/profilePhoto";
import { displayNameOf } from "../../utils/localProfile";

const AVATAR_SIZE = 100;

// Reset when the app process restarts, so the intro plays once per launch
let introPlayed = false;

export default function ProfileScreen() {
	// Keyed off the first *focus*, not the first mount: Home preloads this tab a few seconds
	// after launch, so the screen mounts offscreen and the intro would play where nobody sees it
	const focused = useIsFocused();
	const [intro, setIntro] = useState(false);
	useEffect(() => {
		if (!focused || introPlayed) return;
		introPlayed = true;
		setIntro(true);
	}, [focused]);
	const { top } = useSafeAreaInsets();
	const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParamList>>();
	const user = useAuthStore((s) => s.user);
	const profilePrefs = useAuthStore((s) => s.profilePrefs);
	// This device's own name / photo win over the account's
	const local = useLocalProfile(user?.uid);
	const name = displayNameOf(local, user?.displayName);
	const accountPhoto = (size: number) =>
		user?.photoURL ? scaledPhotoURL(user.photoURL, size, PixelRatio.get()) : null;
	const localPhoto = local.photo ? profilePhotoUri(local.photo) : null;
	const avatarUri = localPhoto ?? accountPhoto(AVATAR_SIZE);
	const { width: windowWidth } = useWindowDimensions();
	const wide = useWide();
	const avatarRef = useRef<View>(null);
	// Set while the full-screen photo is open: where the avatar sits, for it to grow from
	const [photoOrigin, setPhotoOrigin] = useState<ThumbRect | null>(null);
	const openPhoto = () =>
		avatarRef.current?.measureInWindow((x, y, width, height) =>
			setPhotoOrigin({ x, y, width, height }),
		);
	const { stats, loading: statsLoading } = useUserStats(user?.uid);
	const { items: watchlist } = useWatchlist(user?.uid);
	// Lifetime watched count, already live from useUserStats' snapshot — the chart uses it to
	// tell whether anything was watched elsewhere, so it only queries when something was
	const watchedTotal = statsLoading ? null : stats.episodesWatched + stats.moviesWatched;
	const {
		chartData,
		loading: chartLoading,
		refresh: refreshChart,
	} = useWeeklyActivity(user?.uid, watchedTotal);
	const weekTotals = chartData.reduce(
		(sum, day) => ({ episodes: sum.episodes + day.episodes, movies: sum.movies + day.movies }),
		{ episodes: 0, movies: 0 },
	);
	const weekEmpty = weekTotals.episodes + weekTotals.movies === 0;
	const cardImages = useProfileCardImages(watchlist);
	const { sections: completedSections, loading: completedLoading } = useCompletedShows(user?.uid);
	const watchingCount = useWatchingCount(user?.uid);

	useFocusEffect(
		useCallback(() => {
			refreshChart();
		}, [refreshChart]),
	);

	const handleCompletedItemPress = useCallback(
		(tmdbId: number, mediaType: MediaType) => {
			navigation.navigate(Route.SHOW_DETAIL, { tmdbId, mediaType });
		},
		[navigation],
	);

	useLayoutEffect(() => {
		navigation.setOptions({
			headerRight: () => (
				<TouchableOpacity
					onPress={() => navigation.navigate(Route.SETTINGS)}
					hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
				>
					<Ionicons name="settings-outline" size={22} color={colors.text} />
				</TouchableOpacity>
			),
		});
	}, [navigation]);

	const card = (
		<>
			<View style={styles.profileSection}>
				<View style={styles.statsGrid}>
					<View style={styles.statsRow}>
						<StatCard
							value={stats.episodesWatched}
							format={formatCount}
							countUp={intro}
							label="Episodes"
							flex={3}
							backdrop={cardImages.episodeBackdrop}
							align="left"
							loading={statsLoading}
						/>
						<StatCard
							value={stats.moviesWatched}
							format={formatCount}
							countUp={intro}
							label="Movies"
							flex={2}
							backdrop={cardImages.movieBackdrop}
							align="right"
							loading={statsLoading}
						/>
					</View>
					<View style={[styles.statsRow, { minHeight: 150 }]}>
						<CollageCard
							value={watchingCount ?? 0}
							format={formatCount}
							countUp={intro}
							label="Watching"
							flex={2}
							posters={cardImages.trackingPosters}
							align="left"
							loading={statsLoading || watchingCount === null}
							seed={17}
						/>
						<CollageCard
							value={stats.totalMinutes}
							format={formatTime}
							countUp={intro}
							label="Watch Time"
							flex={3}
							posters={cardImages.watchTimePosters}
							align="right"
							loading={statsLoading}
							seed={53}
						/>
					</View>
					<View style={styles.avatarOverlay}>
						<View ref={avatarRef} collapsable={false}>
							<TouchableOpacity
								activeOpacity={0.85}
								onPress={openPhoto}
								accessibilityRole="imagebutton"
								accessibilityLabel="View profile photo"
							>
								<View style={[styles.avatar, styles.avatarPlaceholder]}>
									<Ionicons name="person" size={40} color={colors.textMuted} />
								</View>
								{avatarUri && (
									<Image
										source={{ uri: avatarUri }}
										style={[styles.avatar, { position: "absolute" }]}
										contentFit="cover"
									/>
								)}
							</TouchableOpacity>
						</View>
					</View>
				</View>
				<View style={styles.header}>
					<Text style={styles.name} numberOfLines={1}>
						{name}
					</Text>
					<Text style={styles.email} numberOfLines={1}>
						{user?.email}
					</Text>
				</View>
			</View>

			{/* Hall of Shame (Watch History) + Settings gear on one row */}
			<View style={styles.actionRow}>
				<WatchHistoryButton onPress={() => navigation.navigate(Route.WATCH_HISTORY)} />
				<CircleButton
					tone={CircleButtonTone.RAISED}
					style={styles.settingsCircle}
					onPress={() => navigation.navigate(Route.SETTINGS)}
					accessibilityLabel="Settings"
				>
					<Ionicons name="settings-sharp" size={SETTINGS_ICON} color={colors.text} />
				</CircleButton>
			</View>
		</>
	);
	const week = (
		<>
			{weekEmpty ? (
				// One chart, not two rows of zeros over an empty one; the message waits for the week to load
				<WeeklyChart
					data={chartData}
					title="Weekly Watch Rate"
					emptyMessage={chartLoading ? undefined : "Nothing watched in the last 7 days"}
				/>
			) : (
				<>
					<WeeklyRate episodes={weekTotals.episodes} movies={weekTotals.movies} animate={intro} />
					<WeeklyChart data={chartData} animate={intro} />
				</>
			)}

			{profilePrefs.showCompleted && (
				<CompletedSections
					sections={completedSections}
					loading={completedLoading}
					onItemPress={handleCompletedItemPress}
				/>
			)}
		</>
	);
	const lists = (
		<CustomLists
			userId={user?.uid}
			onOpenLists={() => navigation.navigate(Route.LISTS)}
			onOpenList={(listId) =>
				// Side by side pages: the Lists page shows the list beside the others
				wide
					? navigation.navigate(Route.LISTS, { listId })
					: navigation.navigate(Route.LIST_DETAIL, { listId })
			}
			onOpenTitle={handleCompletedItemPress}
			standalone={
				wide || !profilePrefs.showCompleted || (!completedLoading && completedSections.length === 0)
			}
		/>
	);
	const photoViewer = (
		<>
			{user && photoOrigin && (
				<ProfilePhotoViewer
					uid={user.uid}
					name={name}
					uri={localPhoto ?? accountPhoto(windowWidth)}
					canRemove={!!local.photo}
					origin={photoOrigin}
					onClose={() => setPhotoOrigin(null)}
				/>
			)}
		</>
	);

	// Side by side pages: who you are and your lists | the week and what's completed
	if (wide) {
		return (
			<View style={[styles.container, styles.pages, { paddingTop: top }]}>
				<ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
					{card}
					{lists}
				</ScrollView>
				<ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
					{week}
				</ScrollView>
				{photoViewer}
			</View>
		);
	}
	return (
		<ScrollView
			style={[styles.container, { paddingTop: top }]}
			// Room under the last row so the tab bar doesn't cover it
			contentContainerStyle={styles.scrollContent}
		>
			{card}
			{week}
			{lists}
			{photoViewer}
		</ScrollView>
	);
}
