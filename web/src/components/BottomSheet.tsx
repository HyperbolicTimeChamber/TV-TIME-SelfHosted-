import {
	Children,
	Fragment,
	cloneElement,
	createContext,
	isValidElement,
	useContext,
	useEffect,
	useState,
	type ReactElement,
	type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import Icon from "./Icon";
import { tmdbBackdropUri, tmdbLogoUri, tmdbPosterUri, tmdbStillUri } from "@app/hooks/useTmdbImage";
import { getCachedCatalogShow } from "@app/hooks/useWatchlist";
import { useTitleInfo } from "@app/hooks/useTitleInfo";
import { useTitleLogo } from "@app/hooks/useTitleLogo";
import { MediaType, IconName } from "@app/enums";
import styles from "./styles/BottomSheet.module.scss";
import { cssVars, px } from "../utils/cssVars";
import { useKeyboardInset } from "../hooks/useKeyboardInset";
import { isTopDialog, useDialogFocus } from "../hooks/useDialogFocus";

/** Slide-in: critically damped (damping ≥ 2·√stiffness), never past its resting place — an
 *  overshoot lifted the sheet off the bottom edge and showed the page under it (app SHEET_SPRING) */
const SHEET_SPRING = { type: "spring", damping: 32, stiffness: 220 } as const;
/** Exit: faster than the entry, iOS drawer curve */
const SHEET_EXIT = { duration: 0.22, ease: [0.32, 0.72, 0, 1] } as const;

/** Bottom sheet with drag-down-to-dismiss (app BottomSheet) */
/** Which title a sheet's art comes from — backdrop looked up when not given (app SheetArtSource) */
export interface SheetArtSource {
	tmdbId?: number;
	mediaType?: MediaType;
	backdropPath?: string | null;
	posterPath?: string | null;
	/** An episode sheet: that episode's still is the art (show backdrop when it has none) */
	episode?: { season: number; episode: number } | null;
}

/** An episode's still from the cached catalog (no read); null when unknown (app cachedStill) */
function cachedStill(
	tmdbId: number | undefined,
	ep: { season: number; episode: number } | null | undefined,
): string | null {
	if (!tmdbId || !ep) return null;
	const season = getCachedCatalogShow(tmdbId, MediaType.TV)?.seasons?.find(
		(s) => s.seasonNumber === ep.season,
	);
	return season?.episodes?.find((e) => e.episodeNumber === ep.episode)?.stillPath ?? null;
}

/** Cards inside a sheet with art default to translucent, so every such sheet matches */
const SheetArtContext = createContext(false);

/** A title's art for a sheet's background (app SheetArt): backdrop, else poster wash, under a
 *  gradient into the sheet colour. Nothing known → nothing */
export function SheetArt({ tmdbId, mediaType, backdropPath, posterPath, episode }: SheetArtSource) {
	const still = cachedStill(tmdbId, episode);
	const lookup = !still && backdropPath === undefined && !!tmdbId;
	const { data: info } = useTitleInfo(tmdbId ?? 0, mediaType ?? MediaType.TV, lookup);
	const backdrop = backdropPath ?? info?.backdropPath ?? null;
	if (!still && !backdrop && !posterPath) return null;
	return (
		<>
			{still ? (
				<img src={tmdbStillUri(still, 300)} alt="" className={styles.art} />
			) : backdrop ? (
				<img src={tmdbBackdropUri(backdrop, 440)} alt="" className={styles.art} />
			) : (
				posterPath && (
					<img
						src={tmdbPosterUri(posterPath, 185)}
						alt=""
						className={`${styles.art} ${styles.artPoster}`}
					/>
				)
			)}
			<span className={styles.artFade} />
		</>
	);
}

export default function BottomSheet({
	visible,
	label,
	onClose,
	children,
	background,
	art,
	locked = false,
	trapFocus = false,
}: {
	visible: boolean;
	/** Takes the keyboard focus while open, and gives it back (useDialogFocus) */
	trapFocus?: boolean;
	/** Dialog's accessible name */
	label: string;
	onClose: () => void;
	children: ReactNode;
	/** Drawn behind the content, filling the sheet (app BottomSheet background) — e.g. art */
	background?: ReactNode;
	/** The title the sheet is about: its art behind the content, cards go translucent (app art) */
	art?: SheetArtSource | null;
	/** Can't be dismissed (drag, outside click) — e.g. while its action runs (app locked) */
	locked?: boolean;
}) {
	const behind = background ?? (art ? <SheetArt {...art} /> : null);
	// A field in the sheet raised the keyboard: the sheet sits on top of it (the page is laid out
	// under it), and --sheet-room tells the content how much height is left above it
	const keyboard = useKeyboardInset(visible);
	const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
	useDialogFocus(trapFocus ? sheet : null, visible);
	// Opened over a dialog with keys of its own: Escape is the sheet's (preventDefault tells the one below)
	useEffect(() => {
		if (!visible || !trapFocus) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented || !isTopDialog(sheet)) return;
			e.preventDefault();
			if (!locked) onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [visible, trapFocus, sheet, locked, onClose]);
	return createPortal(
		<AnimatePresence>
			{visible && (
				// Backdrop and sheet are siblings: the backdrop fades, the sheet only slides (as a
				// child of the fading backdrop it faded out too and read as a blink)
				// motion.div (no animation of its own) so AnimatePresence waits for both exits
				<motion.div
					key="sheet"
					className={styles.overlay}
					style={
						keyboard.inset
							? { bottom: keyboard.inset, ...cssVars({ "--sheet-room": px(keyboard.room) }) }
							: undefined
					}
				>
					<motion.div
						className={styles.backdrop}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0, transition: SHEET_EXIT }}
						onClick={locked ? undefined : onClose}
					/>
					<motion.div
						ref={setSheet}
						className={`${styles.sheet} outline-none`}
						tabIndex={trapFocus ? -1 : undefined}
						aria-modal={trapFocus || undefined}
						role="dialog"
						aria-label={label}
						initial={{ y: "100%" }}
						animate={{ y: 0, transition: SHEET_SPRING }}
						exit={{ y: "100%", transition: SHEET_EXIT }}
						drag={locked ? false : "y"}
						dragConstraints={{ top: 0, bottom: 0 }}
						dragElastic={{ top: 0.05, bottom: 1 }}
						onDragEnd={(_, info) => {
							if (info.offset.y > 80 || info.velocity.y > 500) onClose();
						}}
					>
						{behind && <div className={styles.sheetBackground}>{behind}</div>}
						<div className={styles.handle} />
						<SheetArtContext.Provider value={!!behind}>{children}</SheetArtContext.Provider>
					</motion.div>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}

/** Wait this long for the logo before falling back to the name — the name flashing in and
 *  then swapping for the logo read as a glitch (app NAME_DELAY_MS) */
const NAME_DELAY_MS = 2000;

/** Calendar-style square: a small label over a rule over a big value — the right side of a
 *  sheet header, as tall as the logo + line beside it (app HeaderSquare) */
function HeaderSquare({
	label,
	value,
	prefix,
	ariaLabel,
}: {
	label: string;
	value: string;
	/** Smaller leading unit (the x of x2) so the number reads first */
	prefix?: string;
	ariaLabel: string;
}) {
	// Over sheet art: the cards' 80% ground, so the square matches them (app HeaderSquare)
	const overArt = useContext(SheetArtContext);
	return (
		<span
			className={`${styles.epSquare} ${overArt ? styles.groupTranslucent : ""}`}
			aria-label={ariaLabel}
		>
			<span className={styles.epSquareTitle}>{label}</span>
			<span className={styles.epSquareRule} />
			<span className={styles.epSquareValue}>
				{prefix && <span className={styles.epSquarePrefix}>{prefix}</span>}
				{value}
			</span>
		</span>
	);
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** SEASON xx over a big Exx (watchlist episode sheet) */
export function EpisodeSquare({ season, episode }: { season: number; episode: number }) {
	return (
		<HeaderSquare
			label={`SEASON ${pad2(season)}`}
			value={`E${pad2(episode)}`}
			ariaLabel={`Season ${season}, episode ${episode}`}
		/>
	);
}

/** `label` (default WATCHED; info page: SEASON 01 / S01 · E05) over a big xN */
export function WatchCountSquare({ count, label = "WATCHED" }: { count: number; label?: string }) {
	return (
		<HeaderSquare
			label={label}
			value={String(count)}
			prefix="x"
			ariaLabel={`Watched ${count} ${count === 1 ? "time" : "times"}`}
		/>
	);
}

/**
 * Logo (name fallback) + what the sheet is about on the left; on the right an optional `aside`
 * (EpisodeSquare / WatchCountSquare). `centered`: the logo alone, centred.
 * The logo sits in a fixed-height slot so the sheet never resizes while it loads (app SheetHeader)
 */
export function SheetHeader({
	title,
	heading,
	subtitle,
	tmdbId,
	mediaType,
	logoPath: givenLogo,
	aside,
	centered = false,
	nameNow = false,
}: {
	title: string;
	/** A sheet title above the logo (Add to List) */
	heading?: string;
	subtitle?: string;
	tmdbId?: number;
	mediaType?: MediaType;
	logoPath?: string | null;
	aside?: ReactNode;
	centered?: boolean;
	/** Show the title text at once while the logo loads (replaced by the logo when it arrives) */
	nameNow?: boolean;
}) {
	const logoPath = useTitleLogo(givenLogo, tmdbId, mediaType);
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const [waited, setWaited] = useState(false);
	useEffect(() => {
		const t = window.setTimeout(() => setWaited(true), NAME_DELAY_MS);
		return () => window.clearTimeout(t);
	}, []);
	const showLogo = !!logoPath && !failed;
	// Known to have no logo (or it failed): the name at once; still loading: after the delay
	const showName = logoPath === null || failed || (!loaded && (waited || nameNow));
	const right = aside ?? null;
	return (
		// With an aside the row stretches: the square takes the logo + name column's height
		<div className={`${styles.header} ${aside ? styles.headerStretch : ""}`}>
			{/* Logo + line: fixed height (no resize while the logo loads), the block centred in it
			    and the logo box fitted to the logo — lines up with the square's middle */}
			<div
				className={`${styles.headerText} ${centered ? styles.centered : ""} ${aside && !centered ? styles.headerTextFixed : ""}`}
			>
				{heading && <h2 className={styles.heading}>{heading}</h2>}
				<div className={`${styles.logoSlot} ${subtitle && !centered ? styles.logoSlotFit : ""}`}>
					{showName && <span className={styles.name}>{title}</span>}
					{showLogo && (
						<img
							className={`${styles.logo} ${loaded ? "" : styles.logoLoading}`}
							src={tmdbLogoUri(logoPath, 360)}
							alt={title}
							onLoad={() => setLoaded(true)}
							onError={() => setFailed(true)}
						/>
					)}
				</div>
				{subtitle && <span className={styles.subtitle}>{subtitle}</span>}
			</div>
			{!centered && right}
		</div>
	);
}

/** Rows grouped in one rounded card, hairlines between them */
export function SheetGroup({
	children,
	translucent,
}: {
	children: ReactNode;
	/** Over sheet art (BottomSheet `background` / `art`): lets it show through faintly. Default: on
	 *  inside a sheet with art (app translucent) */
	translucent?: boolean;
}) {
	const overArt = useContext(SheetArtContext);
	const rows = Children.toArray(children).filter(Boolean);
	return (
		<div className={`${styles.group} ${(translucent ?? overArt) ? styles.groupTranslucent : ""}`}>
			{rows.map((row, i) => {
				// A collapsing row carries its own hairline, so the line folds away with it
				if (isValidElement(row) && row.type === SheetCollapse) {
					return cloneElement(row as ReactElement<SheetCollapseProps>, {
						key: i,
						separator: i > 0,
					});
				}
				return (
					<Fragment key={i}>
						{i > 0 && <div className={styles.separator} />}
						{row}
					</Fragment>
				);
			})}
		</div>
	);
}

/** Row folding in / out: a morph on screen → ease-in-out (an ease-out front-loads ~80% of the
 *  travel into the first frames and read as a snap) — app COLLAPSE */
const COLLAPSE = { duration: 0.28, ease: [0.65, 0, 0.35, 1] } as const;

interface SheetCollapseProps {
	open: boolean;
	children: ReactNode;
	/** Set by SheetGroup: draw the row's top hairline inside the collapsing part */
	separator?: boolean;
}

/** A SheetGroup row that comes and goes: height + fade instead of snapping (app SheetCollapse) */
export function SheetCollapse({ open, children, separator = false }: SheetCollapseProps) {
	return (
		<AnimatePresence initial={false}>
			{open && (
				<motion.div
					className={styles.collapse}
					initial={{ height: 0, opacity: 0 }}
					animate={{ height: "auto", opacity: 1, transition: COLLAPSE }}
					exit={{ height: 0, opacity: 0, transition: COLLAPSE }}
				>
					{separator && <div className={styles.separator} />}
					{children}
				</motion.div>
			)}
		</AnimatePresence>
	);
}

export function SheetIcon({ icon, color }: { icon: IconName; color: string }) {
	return (
		<span className={styles.iconTile} style={cssVars({ "--tint": color })}>
			<Icon name={icon} size={20} />
		</span>
	);
}

/** Icon tile (tinted), title + hint; scales a touch on press */
export function SheetOption({
	icon,
	color,
	title,
	hint,
	destructive = false,
	onClick,
}: {
	icon: IconName;
	color: string;
	title: string;
	hint?: string;
	destructive?: boolean;
	onClick: () => void;
}) {
	return (
		<button type="button" className={`${styles.row} ${styles.option}`} onClick={onClick}>
			<SheetIcon icon={icon} color={color} />
			<span className={styles.rowContent}>
				<span className={destructive ? styles.rowTextDanger : styles.rowText}>{title}</span>
				{hint && <span className={styles.rowHint}>{hint}</span>}
			</span>
		</button>
	);
}

export { styles as sheetStyles };
