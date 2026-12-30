import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { HomeList, Route as AppRoute } from "@app/enums";
import { useMediaFilterStore } from "@app/stores/mediaFilterStore";
import FilterButton from "../../components/FilterButton";
import { useAppPrefsStore } from "@app/stores/appPrefsStore";
import WatchlistTab from "./WatchlistTab";
import UpcomingTab from "./UpcomingTab";
import { usePillGlide } from "../../hooks/usePillGlide";
import { Paths } from "../../routes/paths";
import styles from "./styles/HomeScreen.module.scss";

/** Horizontal travel that switches tab (and it must clearly beat the vertical travel) */
const SWIPE_PX = 60;

const TABS = [
	{ to: Paths.HOME, label: "Watch List" },
	{ to: Paths.UPCOMING, label: "Upcoming" },
];

/** Reset by a reload: the start tab applies to a visit's first Home */
let homeOpened = false;

/** Home: Watch List / Upcoming top tabs (app material top tabs) */
export default function HomeScreen() {
	const { pathname } = useLocation();
	const active = pathname.startsWith(Paths.UPCOMING) ? Paths.UPCOMING : Paths.HOME;
	const navigate = useNavigate();
	const tabs = useRef<HTMLElement>(null);
	const indicator = usePillGlide(tabs, active);
	// Settings -> Home: the tab a visit opens on, and returns to after the page was left
	const startTab = useAppPrefsStore((s) => s.prefs.homeTab);
	const startPath = startTab === AppRoute.UPCOMING ? Paths.UPCOMING : Paths.HOME;
	useEffect(() => {
		homeOpened = true;
	}, []);
	// The filter button: once a list has loaded, unless neither has anything at all
	const hasTitles = useMediaFilterStore((s) => s.hasTitles);
	const showFilter =
		hasTitles[HomeList.WATCHLIST] !== null || hasTitles[HomeList.UPCOMING] !== null
			? !!(hasTitles[HomeList.WATCHLIST] || hasTitles[HomeList.UPCOMING])
			: false;
	// Its pills close on a tab change
	useEffect(() => useMediaFilterStore.getState().setMenuOpen(false), [active]);
	useEffect(() => {
		const onHide = () => {
			if (document.visibilityState !== "hidden" || active === startPath) return;
			navigate(startPath, { replace: true });
		};
		document.addEventListener("visibilitychange", onHide);
		return () => document.removeEventListener("visibilitychange", onHide);
	}, [active, startPath, navigate]);
	// Only from plain /home: a link straight to Upcoming stays where it points
	if (!homeOpened && pathname === Paths.HOME && startPath !== Paths.HOME) {
		return <Navigate to={startPath} replace />;
	}
	return (
		<div className={styles.container}>
			<nav className={styles.topTabs} ref={tabs}>
				{TABS.map((t) => (
					<NavLink
						key={t.to}
						to={t.to}
						end
						className={`${styles.topTab} ${active === t.to ? styles.topTabActive : ""}`}
					>
						{t.label}
					</NavLink>
				))}
				<motion.span className={styles.topTabIndicator} style={indicator} />
			</nav>
			{/* Swipe between the tabs (app parity). Watch List cards only drag right, so a left
			    swipe there is always the tab's; Upcoming rows don't drag */}
			<motion.div
				className="touch-pan-y"
				onPanEnd={(_, info) => {
					const { x, y } = info.offset;
					if (Math.abs(x) < SWIPE_PX || Math.abs(x) < Math.abs(y) * 1.5) return;
					if (active === Paths.HOME && x < 0) navigate(Paths.UPCOMING);
					else if (active === Paths.UPCOMING && x > 0) navigate(Paths.HOME);
				}}
			>
				<Routes>
					<Route index element={<WatchlistTab />} />
					<Route path="upcoming" element={<UpcomingTab />} />
				</Routes>
			</motion.div>
			{showFilter && <FilterButton />}
		</div>
	);
}
