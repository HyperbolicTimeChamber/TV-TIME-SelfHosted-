import { useEffect, useRef, useState } from "react";
import { App as AntApp } from "antd";
import Icon from "../../components/Icon";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useShowDetailActions } from "@app/screens/DetailScreens/useShowDetailActions";
import { tmdbBackdropUri, tmdbPosterUri } from "@app/hooks/useTmdbImage";
import { personSubject } from "@app/utils/subjectLink";
import { CircleButtonTone, CREDITS_GIVE_UP_MS, MediaType, WatchStatus, IconName } from "@app/enums";
import { showShareUrl } from "@app/utils/shareUrl";
import { useCustomLists } from "@app/hooks/useCustomLists";
import { titleListCount } from "@app/utils/customLists";
import AddToListSheet from "../../components/AddToListSheet";
import LoadingScreen from "../../components/LoadingScreen";
import CircleButton, { CircleBackButton } from "../../components/CircleButton";
import ErrorState from "../../components/ErrorState";
import { describeLoadError } from "@app/utils/loadError";
import ConfirmModal from "../../components/ConfirmModal";
import AddFailedModal from "../../components/AddFailedModal";
import { colors } from "../../theme/index";
import { ModalBackdrop, ModalLogo } from "../../components/ModalArt";
import { getCachedCatalogShow } from "@app/hooks/useWatchlist";
import { pickTitleLogo } from "@app/services/tmdb";
import UnreleasedMovieModal from "../../components/UnreleasedMovieModal";
import WatchCountSheet from "../../components/WatchCountSheet";
import WatchCountPill from "../../components/WatchCountPill";
import SeasonDropdown from "../../components/SeasonDropdown";
import ActionPills from "./ActionPills";
import { Paths } from "../../routes/paths";
import { appIntentLink, isAndroidBrowser, useLatestApkUrl } from "../../utils/deepLink";
import styles from "./styles/ShowDetailScreen.module.scss";
import { cssVars, px } from "../../utils/cssVars";
import WhereToWatch from "../../components/WhereToWatch";
import TrailerCard from "../../components/TrailerCard";
import CastRow from "../../components/CastRow";
import LocalReleaseLine from "../../components/LocalReleaseLine";
import PhotoTrigger from "../../components/PhotoViewer";
import { releaseStatLabel } from "@app/utils/localRelease";
import { useTitleExtras } from "@app/hooks/useTitleExtras";
import { useSlowPending } from "@app/hooks/useSlowPending";
import { requireOnline } from "@app/utils/requireOnline";
import StudiosRow from "../../components/StudiosRow";
import SlowLoadNote from "../../components/SlowLoadNote";
import SkeletonBlock from "../../components/SkeletonBlock";

const CREDIT_AVATAR_PX = 44;

/** Space kept between the sticky back button and the pills pushing it off */
const BACK_PUSH_GAP = 8;

/** Show / movie page — public (read-only for guests) and the target of share links */
/** "S03E04 – My Lucky Night" for the rewatch gate (app) */
function rewatchBlockedLabel(b: { season: number; episode: number; name: string | null }) {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `S${pad(b.season)}E${pad(b.episode)}${b.name ? ` – ${b.name}` : ""}`;
}

export default function ShowDetailScreen() {
	const params = useParams();
	const tmdbId = Number(params.tmdbId);
	const mediaType = params.mediaType === "movie" ? MediaType.MOVIE : MediaType.TV;
	const navigate = useNavigate();
	const location = useLocation();
	const { message } = AntApp.useApp();
	const d = useShowDetailActions(tmdbId, mediaType);
	// The directors' / writers' photos for the credits (every extras section reads the same query)
	const { data: extras, isPending: extrasPending } = useTitleExtras(tmdbId, mediaType);
	const extrasSlow = useSlowPending(extrasPending && tmdbId > 0);
	// A just-added movie's credits arrive in the background; placeholders until then, given up after a while
	const creditsPending = mediaType === MediaType.MOVIE && !!d.show && !d.show.credits;
	const [creditsGaveUp, setCreditsGaveUp] = useState(false);
	useEffect(() => {
		if (!creditsPending) return;
		const t = window.setTimeout(() => setCreditsGaveUp(true), CREDITS_GIVE_UP_MS);
		return () => window.clearTimeout(t);
	}, [creditsPending]);
	// Catalog's logo, else the one that came with the details (same request as the page data)
	const logoPath =
		getCachedCatalogShow(tmdbId, mediaType)?.logoPath ??
		(d.show?.images ? pickTitleLogo(d.show.images.logos) : undefined);
	const signedIn = !!d.user;
	// Signed-out Android visitors: "Open in app" opens the app, or downloads the latest APK
	const latestApk = useLatestApkUrl(!signedIn && isAndroidBrowser());
	// "Add to List" button (next to Share): signed-in only (lists belong to an account), blue once listed
	const { lists } = useCustomLists(d.user?.uid);
	const [listSheetOpen, setListSheetOpen] = useState(false);
	const listCount = titleListCount(lists, tmdbId, mediaType);

	// Opened directly (share link / new tab): no in-app history, so go to the watchlist
	// (or search for guests) instead of leaving the site
	const handleBack = () => {
		if (location.key !== "default") navigate(-1);
		else navigate(signedIn ? Paths.HOME : Paths.SEARCH, { replace: true });
	};

	// Parallax backdrop (app: translateY = min(y * 0.4, 175))
	const [parallax, setParallax] = useState(0);
	// Back button stays pinned to the top while the page scrolls, until the action pills come up
	// under it — then they push it up and off with them (app: same, sticky header handing over)
	const containerRef = useRef<HTMLDivElement>(null);
	const backRef = useRef<HTMLDivElement>(null);
	const pillsRef = useRef<HTMLDivElement>(null);
	const [backShift, setBackShift] = useState(0);
	useEffect(() => {
		const onScroll = () => {
			setParallax(Math.min(window.scrollY * 0.4, 175));
			const page = containerRef.current?.getBoundingClientRect().top;
			const back = backRef.current;
			const pills = pillsRef.current?.getBoundingClientRect().top;
			if (page === undefined || !back || pills === undefined) return;
			// Furthest it can follow the scroll before its bottom would meet the pills
			const maxShift = pills - page - BACK_PUSH_GAP - back.offsetHeight - back.offsetTop;
			setBackShift(Math.max(0, Math.min(-page, maxShift)));
		};
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	useEffect(() => {
		if (d.title) document.title = `${d.title} · Watchloom`;
		return () => {
			document.title = "Watchloom";
		};
	}, [d.title]);

	if (d.isLoading || d.trackingLoading) return <LoadingScreen />;
	if (d.isError || !d.show) {
		const info = describeLoadError(d.isError ? d.error : null, mediaType);
		return (
			<>
				<CircleBackButton
					tone={CircleButtonTone.OVERLAY}
					className={`${styles.floatButton} ${styles.backButton}`}
					onClick={handleBack}
				/>
				<ErrorState
					info={info}
					mediaType={mediaType}
					primary={
						info.canRetry
							? { label: "Try Again", onPress: () => d.refetch() }
							: { label: "Search Shows & Movies", onPress: () => navigate(Paths.SEARCH) }
					}
					secondary={
						signedIn ? { label: "Go to Watchlist", onPress: () => navigate(Paths.HOME) } : undefined
					}
				/>
			</>
		);
	}
	const show = d.show;

	const share = async () => {
		const url = showShareUrl(mediaType, tmdbId);
		try {
			if (navigator.share)
				await navigator.share({ title: d.title, text: `Check out ${d.title}`, url });
			else {
				await navigator.clipboard.writeText(url);
				message.success("Link copied");
			}
		} catch {
			/* share sheet dismissed */
		}
	};

	const backdropSrc = show.backdrop_path
		? tmdbBackdropUri(show.backdrop_path, 1280)
		: show.poster_path
			? tmdbPosterUri(show.poster_path, 780)
			: null;

	const whereToWatch = <WhereToWatch tmdbId={tmdbId} mediaType={mediaType} title={d.title ?? ""} />;

	return (
		<div ref={containerRef} className={styles.container}>
			<div
				ref={backRef}
				className={`${styles.floatButton} ${styles.backButton} translate-y-(--back-shift)`}
				style={cssVars({ "--back-shift": px(backShift) })}
			>
				<CircleBackButton tone={CircleButtonTone.OVERLAY} onClick={handleBack} />
			</div>
			{signedIn && d.watchCount > 0 && (
				// Top edge level with back / share (not centred on them)
				<div className={`${styles.floatButton} ${styles.watchCount}`}>
					<WatchCountPill count={d.watchCount} overlay />
				</div>
			)}
			{signedIn && (
				<>
					<AddToListSheet
						entry={
							listSheetOpen
								? {
										tmdbId,
										mediaType,
										title: d.title ?? "",
										posterPath: d.show?.poster_path ?? null,
									}
								: null
						}
						onClose={() => setListSheetOpen(false)}
						hideCounts
					/>
				</>
			)}
			<CircleButton
				tone={CircleButtonTone.OVERLAY}
				className={`${styles.floatButton} ${styles.shareButton}`}
				onClick={share}
				ariaLabel="Share"
			>
				<Icon name={IconName.SHARE_SOCIAL} size={24} />
			</CircleButton>

			<div className={styles.backdrop}>
				{backdropSrc && (
					<img
						src={backdropSrc}
						alt=""
						className={`${styles.backdropImg} translate-y-(--parallax)`}
						style={cssVars({ "--parallax": px(parallax) })}
					/>
				)}
			</div>
			<div className={styles.gradientIsland}>
				<div className={styles.island}>
					{/* Title logo (name as the fallback), centred */}
					<h1 className={styles.islandLogo} aria-label={d.title}>
						<ModalLogo
							logoPath={logoPath}
							tmdbId={tmdbId}
							mediaType={mediaType}
							title={d.title}
							nameDelay={2000}
						/>
					</h1>
					<div ref={pillsRef}>
						{signedIn ? (
							<ActionPills
								mediaType={mediaType}
								watchlistItem={d.watchlistItem}
								adding={d.adding}
								removing={d.removing}
								movieWatchCount={d.movieWatchCount}
								hasWatchedEpisodes={d.showWatchedEps.length > 0}
								hasStarted={d.hasStarted}
								onAddToWatchlist={d.handleAddToWatchlist}
								onMarkMovieWatched={d.handleMarkMovieWatched}
								onResumeOrRewatch={d.handleResumeOrRewatch}
								onPause={() => requireOnline() && d.setPauseModalVisible(true)}
								onRemove={d.handleRemove}
								onWatchSheetOpen={() => d.setMovieSheetVisible(true)}
								listCount={listCount}
								onAddToList={() => setListSheetOpen(true)}
							/>
						) : (
							<div className={styles.pillRow}>
								<button
									className={`${styles.pill} ${styles.pillPrimary}`}
									onClick={() =>
										navigate(`${Paths.LOGIN}?next=${encodeURIComponent(location.pathname)}`)
									}
								>
									Sign in to track
								</button>
								{isAndroidBrowser() && (
									<a
										className={`${styles.pill} ${styles.pillAccent}`}
										href={appIntentLink(mediaType, tmdbId, latestApk)}
									>
										Open in app
									</a>
								)}
							</div>
						)}
					</div>
				</div>
			</div>

			<div className={styles.content}>
				<div className={styles.statsBar}>
					{mediaType === MediaType.MOVIE && show.runtime ? (
						<Stat
							value={`${Math.floor(show.runtime / 60)}h ${show.runtime % 60}m`}
							label="RUNTIME"
						/>
					) : null}
					<Stat
						value={d.year || "—"}
						label={mediaType === MediaType.MOVIE ? releaseStatLabel(show.release_date) : "YEAR"}
					/>
					{mediaType === MediaType.TV && show.number_of_seasons ? (
						<Stat
							value={show.number_of_seasons}
							label={show.number_of_seasons > 1 ? "SEASONS" : "SEASON"}
						/>
					) : null}
					{mediaType === MediaType.TV && show.number_of_episodes ? (
						<Stat value={show.number_of_episodes} label="EPISODES" />
					) : null}
					{show.vote_average ? <Stat value={show.vote_average.toFixed(1)} label="RATING" /> : null}
				</div>
				<p className={styles.overview}>{show.overview}</p>
				{/* Under the description: above a movie's local release, a show's seasons */}
				{whereToWatch}
				{/* One note for every extras section (they share one query), under the first: Where to Watch */}
				{extrasSlow && <SlowLoadNote />}
				{mediaType === MediaType.TV && show.seasons && (
					<section className={styles.seasonsSection}>
						<h2 className={styles.sectionTitle}>Seasons</h2>
						{show.seasons
							.filter((s) => s.season_number > 0)
							.map((season, i, list) => (
								<SeasonDropdown
									key={season.season_number}
									isFirst={i === 0}
									isLast={i === list.length - 1}
									tmdbId={tmdbId}
									season={season}
									showTitle={d.title}
									showPosterPath={show.poster_path}
									showBackdropPath={show.backdrop_path || null}
									isTracked={!!d.watchlistItem}
									trackingItem={d.watchlistItem}
									seasonLayout={d.seasonLayout}
									episodesBySeason={d.episodesBySeason}
									preloadedEpisodes={d.episodesBySeason.get(season.season_number)}
									readOnly={!signedIn}
								/>
							))}
					</section>
				)}

				<TrailerCard tmdbId={tmdbId} mediaType={mediaType} title={d.title ?? ""} />

				{mediaType === MediaType.MOVIE && (
					<LocalReleaseLine
						tmdbId={tmdbId}
						globalRelease={show.release_date}
						className={styles.localRelease}
					/>
				)}

				{mediaType === MediaType.MOVIE && (
					<div className={styles.creditsSection}>
							{(
								[
									[d.directors.length === 1 ? "Director" : "Directors", d.directors, extras?.directors],
									["Screenplay", d.writers, extras?.writers],
								] as const
							).map(([label, names, withPhotos]) => {
								// With photos once the extras are here; the names (person icon) until then
								const people =
									withPhotos && withPhotos.length > 0
										? withPhotos.map((p) => ({ ...p, key: String(p.id) }))
										: names.map((name) => ({ id: 0, key: name, name, profile: null as string | null, imdbId: undefined }));
								return people.length > 0 ? (
									<div key={label} className={styles.creditBlock}>
										<span className={styles.creditLabel}>{label}</span>
										<div className={styles.creditGrid}>
											{people.map((m) => (
												<div key={m.key} className={styles.creditPerson}>
													<PhotoTrigger
														subject={m.profile ? personSubject(m, { tmdbId, mediaType }) : null}
														radius={CREDIT_AVATAR_PX / 2}
														thumbWidth={CREDIT_AVATAR_PX}
														className={styles.creditAvatarTrigger}
													>
														<CreditAvatar profile={m.profile} pending={extrasPending} />
													</PhotoTrigger>
													<span className={styles.creditNames}>{m.name}</span>
												</div>
											))}
										</div>
									</div>
								) : null;
							})}
						{creditsPending && !creditsGaveUp && d.directors.length === 0 && d.writers.length === 0 && (
							<div className={styles.creditBlock} role="status" aria-label="Loading credits">
								<span className={styles.creditLabel}>Director</span>
								<div className={styles.creditGrid}>
									<div className={styles.creditPerson}>
										<span className={styles.creditAvatar}>
											<SkeletonBlock className={styles.creditAvatarShimmer} />
										</span>
										<SkeletonBlock className={styles.creditNameSkeleton} />
									</div>
								</div>
							</div>
						)}
					</div>
				)}

				<CastRow tmdbId={tmdbId} mediaType={mediaType} title={d.title ?? ""} />
				<StudiosRow tmdbId={tmdbId} mediaType={mediaType} />
			</div>

			{signedIn && (
				<>
					<ConfirmModal
						visible={d.removeModalVisible}
						title={mediaType === MediaType.MOVIE ? "Remove Movie?" : "Remove Show?"}
						image={
							<ModalLogo
								logoPath={logoPath}
								tmdbId={tmdbId}
								mediaType={mediaType}
								title={d.title}
							/>
						}
						hint="This will remove it from your watchlist. Your watch history will be kept."
						error={d.removeError}
						confirmLabel="Remove"
						loading={d.removing}
						onConfirm={d.handleConfirmRemove}
						onClose={() => {
							d.setRemoveModalVisible(false);
							d.setRemoveError(null);
						}}
					/>
					<ConfirmModal
						visible={d.pauseModalVisible}
						drawer
						title={
							d.watchlistItem?.status === WatchStatus.REWATCHING ? "Pause Rewatch?" : "Pause Show?"
						}
						question={
							d.watchlistItem?.status === WatchStatus.REWATCHING
								? "Do You Want to Pause This Rewatch?"
								: "Do You Want to Pause This Show?"
						}
						slideLabel="Slide to Pause"
						imageAtTop={!!show.backdrop_path}
						hideTitle
						image={
							show.backdrop_path ? (
								<ModalBackdrop
									backdropPath={show.backdrop_path}
									logoPath={logoPath}
									tmdbId={tmdbId}
									mediaType={mediaType}
									title={d.title}
									paused
									nameDelay={2000}
								/>
							) : (
								<ModalLogo
									logoPath={logoPath}
									tmdbId={tmdbId}
									mediaType={mediaType}
									title={d.title}
									paused
									nameDelay={2000}
								/>
							)
						}
						hint={
							d.watchlistItem?.status === WatchStatus.REWATCHING
								? "Pausing this rewatch will take it off your watchlist. You can resume it any time from here."
								: "Pausing this show will take it off your watchlist. You can resume it any time from here."
						}
						confirmLabel="Pause"
						confirmColor={colors.stopBlue}
						loading={d.pausing}
						onConfirm={d.handleConfirmPause}
						onClose={() => d.setPauseModalVisible(false)}
					/>
					{/* A failed add reports here, as it does in the app */}
					<AddFailedModal
						failure={d.addFailure}
						retrying={d.adding}
						onRetry={d.retryAdd}
						onClose={() => d.setAddFailure(null)}
					/>
					{/* Next rewatch only once every aired episode is at the current run (app) */}
					<ConfirmModal
						visible={!!d.rewatchBlocked}
						title="Finish Watching First"
						image={
							<ModalLogo
								logoPath={logoPath}
								tmdbId={tmdbId}
								mediaType={mediaType}
								title={d.title}
							/>
						}
						hint={
							d.rewatchBlocked
								? `${rewatchBlockedLabel(d.rewatchBlocked)} isn't at x${d.rewatchBlocked.count} yet. Every aired episode needs x${d.rewatchBlocked.count} before rewatch ${d.rewatchBlocked.count} can start.`
								: undefined
						}
						confirmLabel="OK"
						confirmColor={colors.primary}
						hideCancel
						onConfirm={() => d.setRewatchBlocked(null)}
						onClose={() => d.setRewatchBlocked(null)}
					/>
					<UnreleasedMovieModal
						visible={!!d.unreleasedModal}
						onClose={() => d.setUnreleasedModal(null)}
						movieTitle={d.unreleasedModal?.title ?? ""}
					/>
					<WatchCountSheet
						visible={d.movieSheetVisible}
						title={d.title || "Movie"}
						tmdbId={tmdbId}
						mediaType={mediaType}
						logoPath={logoPath}
						watchCount={d.movieWatchCount}
						onCommit={d.handleMovieWatchCountChange}
						onClose={() => d.setMovieSheetVisible(false)}
					/>
				</>
			)}
		</div>
	);
}

/** Shimmers until there's something to show; a person icon only when they really have no photo */
function CreditAvatar({ profile, pending }: { profile: string | null; pending: boolean }) {
	const [loaded, setLoaded] = useState(false);
	const shimmering = pending || (!!profile && !loaded);
	return (
		<span className={styles.creditAvatar}>
			{shimmering && <SkeletonBlock className={styles.creditAvatarShimmer} />}
			{profile ? (
				<img
					src={tmdbPosterUri(profile, CREDIT_AVATAR_PX)}
					alt=""
					// Already in the browser's cache: onLoad may have fired before React attached it
					ref={(img) => {
						if (img?.complete) setLoaded(true);
					}}
					onLoad={() => setLoaded(true)}
					onError={() => setLoaded(true)}
				/>
			) : shimmering ? null : (
				<Icon name={IconName.PERSON} filled size={22} />
			)}
		</span>
	);
}

function Stat({ value, label }: { value: string | number; label: string }) {
	return (
		<>
			<div className={styles.statItem}>
				<span className={styles.statValue}>{value}</span>
				<span className={styles.statLabel}>{label}</span>
			</div>
			<span className={styles.statDivider} />
		</>
	);
}
