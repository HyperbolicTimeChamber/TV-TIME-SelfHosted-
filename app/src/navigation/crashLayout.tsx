import React from "react";
import CrashScreen from "../components/CrashScreen";
import ErrorBoundary from "../components/ErrorBoundary";
import { Route } from "../types";
import { CRASH_COPY, tabCrashCopy } from "../utils/crashCopy";

/** A tab's first screen → the tab's name */
const TAB_SCREENS: Partial<Record<string, string>> = {
	[Route.HOME_TABS]: "Home",
	[Route.CALENDAR_MAIN]: "Calendar",
	[Route.SEARCH_MAIN]: "Search",
	[Route.PROFILE_MAIN]: "Profile",
};

interface LayoutArgs {
	route: { name: string };
	navigation: {
		popToTop: () => void;
		navigate: (name: any, params?: any) => void;
	};
	children: React.ReactElement;
}

/**
 * `screenLayout` of every stack: a crash stays inside its screen. A tab's first screen keeps the tab
 * bar as the way out; a page on top offers the watchlist (its own tab goes back to its first screen,
 * so returning there doesn't open the broken page again)
 */
export function crashLayout({ route, navigation, children }: LayoutArgs) {
	const tab = TAB_SCREENS[route.name];
	const goHome = () => {
		navigation.popToTop();
		navigation.navigate(Route.SWIPE_TABS, {
			screen: Route.HOME,
			params: { screen: Route.HOME_TABS, params: { screen: Route.WATCHLIST } },
		});
	};
	return (
		<ErrorBoundary
			area={route.name}
			fallback={({ retry, reported }) => (
				<CrashScreen
					copy={tab ? tabCrashCopy(tab) : CRASH_COPY}
					onRetry={retry}
					onHome={tab ? undefined : goHome}
					reported={reported}
					compact={!!tab}
				/>
			)}
		>
			{children}
		</ErrorBoundary>
	);
}
