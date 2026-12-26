import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { ACCORDION_SPRING, accordionBox } from "@app/utils/accordionSpring";

/**
 * A part of a page that opens and closes with a bounce at the end (app Collapse, utils/accordionSpring), pushing what
 * is below it. A function as the content is only called while it shows
 */
export default function Collapse({
	open,
	onProgress,
	children,
}: {
	open: boolean;
	/** Every step of the spring, 0 = shut, 1 = open (for the corners of a card above it) */
	onProgress?: (progress: number) => void;
	children: ReactNode | (() => ReactNode);
}) {
	const still = useReducedMotion();
	const content = useRef<HTMLDivElement>(null);
	const [mounted, setMounted] = useState(open);
	if (open && !mounted) setMounted(true);
	const progress = useMotionValue(open ? 1 : 0);
	const full = useMotionValue(0);
	// Not measured yet: as tall as it is
	const height = useTransform(() =>
		progress.get() === 1 && !full.get() ? "auto" : accordionBox(progress.get(), full.get()).height,
	);
	const marginBottom = useTransform(() => accordionBox(progress.get(), full.get()).pull);
	const opacity = useTransform(() => accordionBox(progress.get(), full.get()).opacity);
	// Open and at rest it clips nothing: a slider's bubble sticks out over the top
	const overflow = useTransform(() => (progress.get() === 1 ? "visible" : "hidden"));
	const scaleY = useTransform(() => accordionBox(progress.get(), full.get()).stretch);

	useMotionValueEvent(progress, "change", (at) => onProgress?.(at));

	useLayoutEffect(() => {
		const el = content.current;
		if (!mounted || !el) return;
		const measure = () => full.set(el.offsetHeight);
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const resized = new ResizeObserver(measure);
		resized.observe(el);
		return () => resized.disconnect();
	}, [mounted, full]);

	const drawn = useRef(open);
	useEffect(() => {
		if (drawn.current === open) return;
		drawn.current = open;
		const done = () => {
			if (drawn.current) return;
			setMounted(false);
		};
		const run = animate(progress, open ? 1 : 0, still ? { duration: 0 } : { type: "spring", ...ACCORDION_SPRING });
		void run.then(done);
	}, [open, still, progress]);

	if (!mounted) return null;
	return (
		<motion.div style={{ height, marginBottom, opacity, overflow }}>
			<motion.div ref={content} style={{ scaleY, transformOrigin: "top" }}>
				{typeof children === "function" ? children() : children}
			</motion.div>
		</motion.div>
	);
}
