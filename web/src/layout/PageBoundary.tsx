import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import ErrorBoundary, { type CrashInfo } from "@app/components/ErrorBoundary";
import {
	CRASH_COPY,
	OFFLINE_PAGE_COPY,
	isPageLoadError,
	tabCrashCopy,
} from "@app/utils/crashCopy";
import CrashScreen from "../components/CrashScreen";
import { useHideTabBar } from "../hooks/useHideTabBar";
import { Paths } from "../routes/paths";
import { useAppSelector } from "../store";

/** A tab's first page → the tab's name (the tab bar stays; other pages cover it) */
const TAB_PAGES: Partial<Record<string, string>> = {
	[Paths.HOME]: "Home",
	[Paths.UPCOMING]: "Home",
	[Paths.CALENDAR]: "Calendar",
	[Paths.SEARCH]: "Search",
	[Paths.PROFILE]: "Profile",
};

function PageCrash({ error, retry, reported }: CrashInfo) {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const signedIn = useAppSelector((s) => !!s.auth.user);
	// Guests have no tab bar
	const tab = signedIn ? TAB_PAGES[pathname] : undefined;
	useHideTabBar(!tab);
	const pageLoad = isPageLoadError(error);
	const home = signedIn
		? { label: "Go to Watch List", path: Paths.HOME }
		: { label: "Go to Search", path: Paths.SEARCH };
	const copy = tab ? tabCrashCopy(tab) : CRASH_COPY;
	return (
		<CrashScreen
			copy={pageLoad && !navigator.onLine ? OFFLINE_PAGE_COPY : copy}
			onRetry={pageLoad ? () => window.location.reload() : retry}
			secondary={
				tab || pathname === home.path
					? undefined
					: { label: home.label, onPress: () => navigate(home.path) }
			}
			reported={reported}
			compact={!!tab}
		/>
	);
}

/** A crash stays inside its page (app crashLayout); going to another page clears it */
export default function PageBoundary({ children }: { children: ReactNode }) {
	const { pathname } = useLocation();
	return (
		<ErrorBoundary
			area={pathname.replace(/\/[^/]*\d[^/]*/g, "/:id")}
			resetKey={pathname}
			fallback={(info) => <PageCrash {...info} />}
		>
			{children}
		</ErrorBoundary>
	);
}
