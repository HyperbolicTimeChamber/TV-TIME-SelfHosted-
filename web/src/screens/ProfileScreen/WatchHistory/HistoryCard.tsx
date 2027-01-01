import { memo } from "react";
import Icon from "../../../components/Icon";
import { HistoryPill, IconName } from "@app/enums";
import type { HistoryCard as Card } from "@app/utils";
import { tmdbBackdropUri, tmdbLogoUri } from "@app/hooks/useTmdbImage";
import WatchCountPill from "../../../components/WatchCountPill";
import StatusPill from "../../../components/StatusPill";
import ProgressPill from "./ProgressPill";
import styles from "./styles/WatchHistory.module.scss";

/** Status colours at 60% over the backdrop (a light card: over --pill-base, white text stays readable) */
/** Widest a card gets (1-col phone ≈ 380, grid columns ≈ 350) — × devicePixelRatio picks the TMDB size */
const CARD_MAX_WIDTH = 400;

const PILL_BG: Record<HistoryPill, string> = {
	[HistoryPill.WATCHING]:
		"bg-[color-mix(in_srgb,var(--color-stop)_60%,var(--pill-base,transparent))]",
	[HistoryPill.REWATCHING]:
		"bg-[color-mix(in_srgb,var(--color-stop)_60%,var(--pill-base,transparent))]",
	[HistoryPill.COMPLETED]:
		"bg-[color-mix(in_srgb,var(--color-watched)_60%,var(--pill-base,transparent))]",
	[HistoryPill.PAUSED]:
		"bg-[color-mix(in_srgb,var(--color-danger)_60%,var(--pill-base,transparent))]",
};
/** Icons match the progress ring's 20px so all three pills line up */

/** Watch History card (app HistoryCardView) */
function HistoryCard({
	card,
	onClick,
	onAddToList,
}: {
	card: Card & { listCount?: number };
	onClick: () => void;
	/** Opens the Add to List sheet for this title */
	onAddToList?: () => void;
}) {
	const listCount = card.listCount ?? 0;
	return (
		<button className={styles.card} onClick={onClick} aria-label={card.title}>
			{card.backdropPath && (
				<img
					src={tmdbBackdropUri(card.backdropPath, CARD_MAX_WIDTH)}
					alt=""
					className={styles.cardBg}
					loading="lazy"
				/>
			)}
			<span className={styles.cardOverlay} />

			<span className={styles.topBlock}>
				<span className={styles.topRow}>
					<span className={styles.logoSlot}>
						{card.logoPath ? (
							<img
								src={tmdbLogoUri(card.logoPath, CARD_MAX_WIDTH * 0.7)}
								alt={card.title}
								className={styles.logo}
								loading="lazy"
							/>
						) : (
							<span className={styles.cardTitle}>{card.title}</span>
						)}
					</span>
					{/* Where the Ongoing / Ended pill was: Add to List, bookmark filled when the title is
					    in a list */}
					{onAddToList && (
						// A span, not a button: the card itself is one
						<span
							role="button"
							tabIndex={0}
							className={`${styles.listButton} ${listCount > 0 ? styles.listButtonActive : ""}`}
							aria-label={
								listCount > 0
									? `Add to List, in ${listCount} ${listCount === 1 ? "list" : "lists"}`
									: "Add to List"
							}
							onClick={(e) => {
								e.stopPropagation();
								onAddToList();
							}}
							onKeyDown={(e) => {
								if (e.key !== "Enter" && e.key !== " ") return;
								e.preventDefault();
								e.stopPropagation();
								onAddToList();
							}}
						>
							<Icon name={IconName.BOOKMARK} filled={listCount > 0} size={20} />
						</span>
					)}
				</span>
			</span>

			<span className={styles.bottomRow}>
				{/* Bottom-left: status pill above one slot — progress / up to date / paused,
				    else the watch count */}
				<span className={styles.leftBlock}>
					{/* Ongoing / Ended / year, over the status pill */}
					{card.tag && <span className={styles.tagPill}>{card.tag}</span>}
					{card.pill && card.pillLabel && (
						<StatusPill
							label={card.pillLabel}
							bgClass={PILL_BG[card.pill]}
							count={card.pillCount}
						/>
					)}
					{card.progress ? (
						<ProgressPill kind={card.progress.kind} percent={card.progress.percent} />
					) : card.watchCount != null ? (
						<WatchCountPill count={card.watchCount} />
					) : null}
				</span>
				{(card.lastWatched || card.timeSpent) && (
					<span className={styles.timeBlock}>
						{card.lastWatched && (
							<>
								<span className={styles.timeLabel}>Last Watched</span>
								<span className={`${styles.timeSpent} ${styles.statGap}`}>{card.lastWatched}</span>
							</>
						)}
						{card.timeSpent && (
							<>
								<span className={styles.timeLabel}>Total Time Spent</span>
								<span className={styles.timeSpent}>{card.timeSpent}</span>
							</>
						)}
					</span>
				)}
			</span>
		</button>
	);
}

export default memo(HistoryCard);
