import { useRef } from "react";
import { motion } from "motion/react";
import { NavLink, useLocation } from "react-router-dom";
import {
	IoCalendar,
	IoCalendarOutline,
	IoHome,
	IoHomeOutline,
	IoPerson,
	IoPersonOutline,
	IoSearch,
	IoSearchOutline,
} from "react-icons/io5";
import { usePillGlide } from "../hooks/usePillGlide";
import { useAppPrefsStore } from "@app/stores/appPrefsStore";
import { colors } from "../theme/index";
import { Paths } from "../routes/paths";
import styles from "./styles/TabBar.module.scss";

const TABS = [
	{ path: Paths.HOME, label: "Home", icon: IoHome, iconOutline: IoHomeOutline },
	{ path: Paths.CALENDAR, label: "Calendar", icon: IoCalendar, iconOutline: IoCalendarOutline },
	{ path: Paths.SEARCH, label: "Search", icon: IoSearch, iconOutline: IoSearchOutline },
	{ path: Paths.PROFILE, label: "Profile", icon: IoPerson, iconOutline: IoPersonOutline },
];

/** The side rail's indicator stops this short of its tab's ends */
const RAIL_INSET = 8;

/** Bottom tab bar (mobile) / side rail (desktop) — mirrors app CustomTabBar */
export default function TabBar({ hidden = false }: { hidden?: boolean }) {
	const { pathname } = useLocation();
	// Calendar is optional (Settings -> Calendar)
	const calendarEnabled = useAppPrefsStore((s) => s.prefs.calendarEnabled);
	const tabs = TABS.filter((t) => calendarEnabled || t.path !== Paths.CALENDAR);
	const activePath = tabs.find((t) => pathname.startsWith(t.path))?.path;
	const bar = useRef<HTMLElement>(null);
	const indicator = usePillGlide(bar, activePath, RAIL_INSET);

	return (
		<nav
			ref={bar}
			className={`${styles.bar} ${hidden ? styles.barHidden : ""}`}
			aria-label="Main"
			aria-hidden={hidden || undefined}
			inert={hidden || undefined}
		>
			{activePath && <motion.span className={styles.indicator} style={indicator} />}
			{tabs.map((tab) => {
				const active = tab.path === activePath;
				const Icon = active ? tab.icon : tab.iconOutline;
				return (
					<NavLink key={tab.path} to={tab.path} className={styles.tab} aria-label={tab.label}>
						<Icon size={28} color={active ? colors.primary : colors.textMuted} />
						<span className={styles.label}>{tab.label}</span>
					</NavLink>
				);
			})}
		</nav>
	);
}
