import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "antd";
import { useReducedMotion } from "motion/react";
import { useNavigate } from "react-router-dom";
import {
	upcomingRowKey,
	useUpcomingScreen,
	type ListItem,
} from "@app/screens/HomeScreen/UpcomingTab/useUpcomingScreen";
import {
	HomeList,
	MediaFilter,
	MediaType,
	UPCOMING_EMPTY_CARD_TEXT,
	UPCOMING_EMPTY_CARD_TITLE,
} from "@app/enums";
import { useMediaFilterStore } from "@app/stores/mediaFilterStore";
import type { UpcomingEpisode } from "@app/types";
import { todayStr } from "@app/utils/todayStr";
import { formatAirTime } from "@app/utils/airTime";
import PosterImage from "../../components/PosterImage";
import CardInfo from "../../components/CardInfo";
import { upcomingDirector, upcomingRuntime } from "@app/hooks/useUpcomingEpisodes";
import { formatRuntime } from "@app/utils/customLists";
import EpisodeDetailModal from "../../components/EpisodeDetailModal";
import ShowDrawer from "../../components/ShowDrawer";
import TrackedEpisodeInfo from "../CalendarScreen/TrackedEpisodeInfo";
import LoadingScreen from "../../components/LoadingScreen";
import JumpPill from "../../components/JumpPill";
import HomeEmpty, { UPCOMING_EMPTY_ART } from "./HomeEmpty";
import { showPath } from "../../routes/paths";
import { pressOnKey } from "../../utils/pressOnKey";
import card from "../../components/styles/ShowCard.module.scss";
import styles from "./styles/HomeScreen.module.scss";

function formatDate(dateStr: string) {
	const date = new Date(`${dateStr}T00:00:00`);
	const now = new Date();
	now.setHours(0, 0, 0, 0);
	const day = 86400000;
	const diff = Math.round((date.getTime() - now.getTime()) / day);
	if (diff === 0) return "Today";
	if (diff === 1) return "Tomorrow";
	if (diff === -1) return "Yesterday";
	return date.toLocaleDateString("en-US", {
		weekday: "long",
		month: "short",
		day: "numeric",
		...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
	});
}

type HeaderItem = Extract<ListItem, { type: "header" }>;
type EpisodeItem = Exclude<ListItem, HeaderItem>;

/** The list's rows under their day (every day starts with its header) */
function daysOf(list: readonly ListItem[]) {
	const days: { header: HeaderItem; rows: EpisodeItem[] }[] = [];
	for (const item of list) {
		if (item.type === "header") days.push({ header: item, rows: [] });
		else days[days.length - 1]?.rows.push(item);
	}
	return days;
}

const pad = (n: number) => String(n).padStart(2, "0");

function UpcomingRow({
	episode,
	onPress,
	onTitlePress,
}: {
	episode: UpcomingEpisode;
	onPress: (ep: UpcomingEpisode) => void;
	onTitlePress: (ep: UpcomingEpisode) => void;
}) {
	const isMovie = episode.mediaType === MediaType.MOVIE;
	// Right end of the middle line: local air time (TVMaze, only when the exact time is known),
	// or a movie's runtime
	const sideText = isMovie
		? formatRuntime(upcomingRuntime(episode))
		: formatAirTime(episode.airStamp);
	return (
		<div
			className={`${card.container} ${styles.upcomingRow}`}
			onClick={() => onPress(episode)}
			onKeyDown={(e) => pressOnKey(e, () => onPress(episode))}
			role="button"
			tabIndex={0}
		>
			<PosterImage
				posterPath={episode.posterPath}
				mediaType={episode.mediaType}
				className={card.poster}
			/>
			<CardInfo
				className="pr-4!"
				pill={
					<button
						className={card.titlePill}
						onClick={(e) => {
							e.stopPropagation();
							onTitlePress(episode);
						}}
					>
						<span className={card.titleText}>{episode.showTitle.toUpperCase()}</span>
						<span className={card.titleArrow}>›</span>
					</button>
				}
				subline={isMovie ? upcomingDirector(episode) : episode.episodeTitle}
				twoLineSubline={!isMovie}
			>
				{/* Time on the middle line → the episode name / director gets the card's full width */}
				<div className={styles.upcomingEpRow}>
					{isMovie ? (
						<span className={`${card.movieBadge} rounded-sm!`}>MOVIE</span>
					) : (
						<span className={card.episode}>
							S{pad(episode.season)} | E{pad(episode.episode)}
						</span>
					)}
					{sideText && <span className={styles.upcomingTime}>{sideText}</span>}
				</div>
			</CardInfo>
		</div>
	);
}

/** Upcoming tab: last 20 aired days (local queue) above today + future, same as the app */
export default function UpcomingTab() {
	const navigate = useNavigate();
	const goToShow = useCallback(
		(tmdbShowId: number, mediaType: MediaType = MediaType.TV) =>
			navigate(showPath(mediaType, tmdbShowId)),
		[navigate],
	);
	const u = useUpcomingScreen(goToShow);
	const filter = useMediaFilterStore((s) => s.filter);
	const todayRef = useRef<HTMLDivElement>(null);
	const scrolled = useRef(false);
	const today = todayStr();
	const [farUp, setFarUp] = useState(false);

	// Open scrolled to today (past days sit above), and again when another type is picked
	const openedFor = useRef(filter);
	useEffect(() => {
		if (openedFor.current !== filter) {
			openedFor.current = filter;
			scrolled.current = false;
			setFarUp(false);
			// Nothing left of this type: its card starts at the top
			window.scrollTo?.({ top: 0 });
		}
		if (scrolled.current || u.isLoading || !u.listData.length) return;
		scrolled.current = true;
		requestAnimationFrame(() => {
			// Nothing from today on: the empty card under the past days is the top of what's new
			if (todayRef.current) todayRef.current.scrollIntoView({ block: "start" });
			else window.scrollTo?.({ top: 0 });
		});
	}, [u.isLoading, u.listData.length, filter]);
	const hasTitles = u.isLoading ? null : !!u.episodes?.length;
	useEffect(() => {
		useMediaFilterStore.getState().setHasTitles(HomeList.UPCOMING, hasTitles);
	}, [hasTitles]);

	// Scrolled more than a screen up into past days: a button back to where the list opens (app)
	const reduceMotion = useReducedMotion();
	useEffect(() => {
		const onScroll = () => {
			const top = todayRef.current?.getBoundingClientRect().top;
			setFarUp(scrolled.current && top !== undefined && top > window.innerHeight);
		};
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	if (u.isLoading)
		return <LoadingScreen label="Predicting Your Future..." hint="This may take a moment" />;
	if (u.error) {
		return (
			<div className={styles.center}>
				<p className={styles.error}>{u.error}</p>
				<Button type="primary" onClick={u.retry}>
					Retry
				</Button>
			</div>
		);
	}
	// Nothing from today on: the empty state — alone, or under the already-aired days still unwatched
	const nothingUpcoming = !u.listData.some((i: ListItem) => i.type === "header" && i.date >= today);
	const emptyState = (
		<HomeEmpty
			art={UPCOMING_EMPTY_ART}
			framed
			title={UPCOMING_EMPTY_CARD_TITLE}
			subtitle={UPCOMING_EMPTY_CARD_TEXT[filter].subtitle}
			tagline={UPCOMING_EMPTY_CARD_TEXT[filter].tagline}
			buttonLabel={UPCOMING_EMPTY_CARD_TEXT[filter].button}
			searchType={filter}
			onShowAll={
				filter === MediaFilter.ALL
					? undefined
					: () => useMediaFilterStore.getState().setFilter(MediaFilter.ALL)
			}
		/>
	);
	if (u.listData.length === 0) return emptyState;

	const firstUpcomingDate = u.listData.find(
		(i: ListItem) => i.type === "header" && i.date >= today,
	) as { date: string } | undefined;
	return (
		<>
			<div className={styles.list}>
				{/* Each day is a box of its own: its pinned date leaves with it instead of the next
				    day's date landing on top */}
				{daysOf(u.listData).map(({ header, rows }) => (
					<div
						key={upcomingRowKey(header)}
						className={styles.daySection}
						ref={header.date === firstUpcomingDate?.date ? todayRef : undefined}
					>
						<div className={styles.sectionHeader}>
							<span
								className={`${styles.sectionPill} ${header.date < today ? styles.sectionPillPast : ""}`}
							>
								{formatDate(header.date)}
							</span>
						</div>
						{rows.map((item) => (
							<UpcomingRow
								key={upcomingRowKey(item)}
								episode={item.episode}
								onPress={u.handleEpisodePress}
								onTitlePress={u.handleTitlePress}
							/>
						))}
					</div>
				))}
			</div>
			{nothingUpcoming ? emptyState : <div className="min-h-[60dvh]" />}
			<JumpPill
				visible={farUp}
				label={firstUpcomingDate?.date === today ? "Today" : "Upcoming"}
				onClick={() =>
					todayRef.current?.scrollIntoView({
						block: "start",
						behavior: reduceMotion ? "auto" : "smooth",
					})
				}
			/>

			{u.trackedInfo && (
				<TrackedEpisodeInfo
					episode={u.trackedInfo}
					onUnavailable={u.handleTrackedUnavailable}
					onShowPress={u.handleEpModalShowPress}
					onClose={u.closeEpModal}
				/>
			)}
			{u.epModalData && !u.trackedInfo && (
				<EpisodeDetailModal
					visible={u.epModalVisible}
					tmdbId={u.epModalData.tmdbId}
					showTitle={u.epModalData.showTitle}
					showPosterPath={u.epModalData.showPosterPath}
					showBackdropPath={u.epModalData.showBackdropPath}
					episodes={u.epModalData.episodes}
					initialIndex={u.epModalData.initialIndex}
					watchedKeys={u.epModalData.watchedKeys}
					currentNextEpisode={u.epModalData.currentNextEpisode}
					readOnly
					onMarkWatched={async () => {}}
					onMarkWatchedThrough={async () => {}}
					onUnmarkWatched={async () => {}}
					onLoadEpisodeDetails={u.handleLoadEpisodeDetails}
					onShowPress={u.handleEpModalShowPress}
					onClose={u.closeEpModal}
				/>
			)}
			<ShowDrawer
				visible={u.drawerVisible}
				show={u.drawerShow}
				onGoToShow={
					u.drawerShow?.tmdbId
						? () => {
								const id = u.drawerShow!.tmdbId!;
								const mediaType = u.drawerShow!.mediaType;
								u.setDrawerVisible(false);
								u.setDrawerShow(null);
								goToShow(id, mediaType);
							}
						: undefined
				}
				onClose={() => {
					u.setDrawerVisible(false);
					u.setDrawerShow(null);
				}}
			/>
		</>
	);
}
