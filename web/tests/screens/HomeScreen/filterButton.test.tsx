/** The Home filter button and what follows it on both tabs */
import { act, fireEvent, screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MediaFilter } from "@app/enums";
import { useMediaFilterStore } from "@app/stores/mediaFilterStore";
import { upcomingRows } from "@app/utils/upcomingList";

const episodes = [
	{
		tmdbShowId: 1,
		mediaType: "tv",
		showTitle: "A Show",
		airDate: "2999-01-01",
		season: 1,
		episode: 1,
		episodeTitle: "",
	},
];
vi.mock("@app/screens/HomeScreen/WatchlistTab/useWatchlistScreen", () => ({
	useWatchlistScreen: () => ({
		isLoading: false,
		listData: [{ type: "sectionHeader", title: "What's Up Next" }],
		accountEmpty: false,
		listSettled: true,
		prevWatchedOffset: 0,
		updatingShows: new Map(),
		wasJustMarked: () => false,
		promotions: 0,
		onCardsVisible: () => {},
		loadMoreTracking: () => {},
	}),
}));
vi.mock("@app/screens/HomeScreen/UpcomingTab/useUpcomingScreen", async (original) => {
	const { useMediaFilterStore: store } = await import("@app/stores/mediaFilterStore");
	return {
		...(await original<object>()),
		useUpcomingScreen: () => ({
			isLoading: false,
			error: null,
			episodes,
			listData: upcomingRows(
				episodes as never,
				store((s) => s.filter),
			),
			epModalData: null,
			drawerShow: null,
		}),
	};
});

import Home from "../../../src/screens/HomeScreen";
import { renderWithProviders, testUser } from "../../render";

const open = (path: string) =>
	renderWithProviders(
		<Routes>
			<Route path="/home/*" element={<Home />} />
		</Routes>,
		{ user: testUser, path },
	);
const button = () => screen.getByRole("button", { name: /^Filter, showing/ });

describe("Home filter button (web)", () => {
	beforeEach(() => useMediaFilterStore.getState().reset());

	it("opens three choices; a pick names itself and words the Watch List's end for that type", () => {
		open("/home");
		expect(screen.queryByRole("button", { name: "Movies" })).not.toBeInTheDocument();
		fireEvent.click(button());
		expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
		fireEvent.click(screen.getByRole("button", { name: "Movies" }));
		expect(button()).toHaveAccessibleName("Filter, showing Movies");
		expect(screen.getByText("Showing Movies")).toBeInTheDocument();
		expect(screen.getByText("You're all caught up on movies.")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "+ Add Movies" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Show All" }));
		expect(useMediaFilterStore.getState().filter).toBe(MediaFilter.ALL);
		expect(screen.getByText("You're all caught up.")).toBeInTheDocument();
	});

	it("the choices come after the button in Tab order; the click catcher stays while they close", () => {
		const { container } = open("/home");
		const catcher = () => container.querySelector('[class*="backdrop"]');
		fireEvent.click(button());
		for (const name of ["All", "Movies"]) {
			const choice = screen.getByRole("button", { name });
			expect(button().compareDocumentPosition(choice)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		}
		fireEvent.keyDown(window, { key: "Escape" });
		// Still closing
		expect(screen.getByRole("button", { name: "All", hidden: true })).toBeInTheDocument();
		expect(catcher()).not.toBeNull();
	});

	it("Escape closes the choices", () => {
		open("/home");
		fireEvent.click(button());
		fireEvent.keyDown(window, { key: "Escape" });
		expect(button()).toHaveAttribute("aria-expanded", "false");
	});

	it("Upcoming with nothing of the type gets that type's card", () => {
		open("/home/upcoming");
		expect(screen.getByText("A SHOW")).toBeInTheDocument();
		act(() => useMediaFilterStore.getState().setFilter(MediaFilter.MOVIE));
		expect(screen.queryByText("A SHOW")).not.toBeInTheDocument();
		expect(screen.getByText("Aw. No movies on the horizon.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Show All" }));
		expect(screen.getByText("A SHOW")).toBeInTheDocument();
	});
});
