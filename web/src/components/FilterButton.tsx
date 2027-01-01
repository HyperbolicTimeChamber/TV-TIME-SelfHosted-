import { useEffect, useRef, useState } from "react";
import {
	animate,
	motion,
	useMotionValue,
	useReducedMotion,
	useTransform,
	type MotionValue,
} from "motion/react";
import Icon from "./Icon";
import { FILTER_ANIM_MS, FILTER_CHOICES, MediaFilter } from "@app/enums";
import { useMediaFilterStore } from "@app/stores/mediaFilterStore";
import { isLightTheme } from "@app/theme";
import { funnelMorphPath, growXPath, pillMotion, typeIconMotion } from "@app/utils/filterMorph";
import styles from "./styles/FilterButton.module.scss";

/** One choice: the button stands still where the pill ends up, only the drawing in it moves (app) */
function Pill({
	index,
	choice,
	selected,
	progress,
	onPick,
}: Readonly<{
	index: number;
	choice: (typeof FILTER_CHOICES)[number];
	selected: boolean;
	progress: MotionValue<number>;
	onPick: (filter: MediaFilter) => void;
}>) {
	const opacity = useTransform(progress, (p) => pillMotion(p, index).opacity);
	const y = useTransform(progress, (p) => pillMotion(p, index).translateY);
	const scale = useTransform(progress, (p) => pillMotion(p, index).scale);
	return (
		<button
			type="button"
			className={styles.pillTap}
			onClick={() => onPick(choice.key)}
			aria-pressed={selected}
		>
			<motion.span
				className={`${styles.pill} ${selected ? styles.selected : ""}`}
				style={{ opacity, y, scale }}
			>
				<Icon name={choice.icon} size={20} />
				{choice.label}
			</motion.span>
		</button>
	);
}

/** The All / TV / Movies filter over Home's lists (app FilterButton) */
export default function FilterButton() {
	const filter = useMediaFilterStore((s) => s.filter);
	const open = useMediaFilterStore((s) => s.menuOpen);
	const setOpen = useMediaFilterStore((s) => s.setMenuOpen);
	const setFilter = useMediaFilterStore((s) => s.setFilter);
	const reducedMotion = useReducedMotion();
	const progress = useMotionValue(open ? 1 : 0);
	// The pills stay mounted until they're back in the button
	const [mounted, setMounted] = useState(open);
	if (open && !mounted) setMounted(true);
	const [announced, setAnnounced] = useState("");
	const button = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		const to = open ? 1 : 0;
		const controls = animate(progress, to, {
			duration: reducedMotion ? 0 : FILTER_ANIM_MS / 1000,
			ease: [0.5, 1, 0.89, 1],
			onComplete: () => {
				if (to === 0) setMounted(false);
			},
		});
		return () => controls.stop();
	}, [open, reducedMotion, progress]);

	useEffect(() => {
		if (!open) return;
		const close = () => setOpen(false);
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			close();
			button.current?.focus();
		};
		window.addEventListener("scroll", close, { passive: true });
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("scroll", close);
			window.removeEventListener("keydown", onKey);
		};
	}, [open, setOpen]);
	// Gone with its pills out (tab change, another page): closed for the next time
	useEffect(() => () => setOpen(false), [setOpen]);

	const current = FILTER_CHOICES.find((c) => c.key === filter) ?? FILTER_CHOICES[0];
	const picked = filter !== MediaFilter.ALL;
	const path = useTransform(progress, (p) => (picked ? growXPath(p) : funnelMorphPath(p)));
	// The red face and the type's icon leave together
	const faceOpacity = useTransform(progress, (p) => typeIconMotion(p).opacity);
	const iconScale = useTransform(progress, (p) => typeIconMotion(p).scale);

	const pick = (key: MediaFilter) => {
		setFilter(key);
		setOpen(false);
		setAnnounced(`Showing ${FILTER_CHOICES.find((c) => c.key === key)?.label}`);
		button.current?.focus();
	};

	return (
		<>
			{/* Until the pills are gone: a click during their close doesn't open the card under it */}
			{mounted && <div className={styles.backdrop} onClick={() => setOpen(false)} />}
			<div className={`${styles.anchor} ${isLightTheme() ? styles.light : ""}`}>
				<button
					ref={button}
					type="button"
					className={styles.button}
					onClick={() => setOpen(!open)}
					aria-label={`Filter, showing ${current.label}`}
					aria-expanded={open}
				>
					{picked && <motion.span className={styles.face} style={{ opacity: faceOpacity }} />}
					<svg
						className={styles.glyph}
						width={24}
						height={24}
						viewBox="0 0 24 24"
						aria-hidden
						focusable="false"
					>
						<motion.path
							d={path}
							fill="none"
							stroke="currentColor"
							strokeWidth={2}
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</svg>
					{picked && (
						<motion.span
							className={styles.typeIcon}
							style={{ opacity: faceOpacity, scale: iconScale }}
						>
							<Icon name={current.icon} />
						</motion.span>
					)}
				</button>
				{mounted && (
					// After the button in the page (Tab goes on into them), drawn above it
					// Closing: nothing to click or tab to
					<div className={styles.pills} inert={!open}>
						{FILTER_CHOICES.map((choice, i) => (
							<Pill
								key={choice.key}
								index={i}
								choice={choice}
								selected={choice.key === filter}
								progress={progress}
								onPick={pick}
							/>
						))}
					</div>
				)}
				<span className={styles.announce} aria-live="polite">
					{announced}
				</span>
			</div>
		</>
	);
}
