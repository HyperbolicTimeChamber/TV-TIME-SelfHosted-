import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders, testUser } from "../render";
import AppShell from "../../src/layout/AppShell";
import RootBoundary from "../../src/layout/RootBoundary";
import { Paths } from "../../src/routes/paths";

let broken: Error | null;
function Fragile({ name }: { name: string }) {
	if (broken) throw broken;
	return <p>{name} page</p>;
}

const pages = (
	<Routes>
		<Route element={<AppShell />}>
			<Route path={Paths.HOME} element={<p>Watch List page</p>} />
			<Route path={Paths.SEARCH} element={<p>Search page</p>} />
			<Route path={Paths.CALENDAR} element={<Fragile name="Calendar" />} />
			<Route path={Paths.SHOW} element={<Fragile name="Show" />} />
		</Route>
	</Routes>
);
const tabBar = () => screen.queryByRole("navigation", { name: "Main" });

describe("error boundaries", () => {
	beforeEach(() => {
		broken = new Error("boom");
		vi.spyOn(console, "error").mockImplementation(() => {});
	});
	afterEach(() => vi.restoreAllMocks());

	it("a crashed tab keeps the tab bar, and Try Again draws it again", () => {
		renderWithProviders(pages, { user: testUser, path: Paths.CALENDAR });
		expect(screen.getByRole("heading", { name: "Calendar needs a minute" })).toBeInTheDocument();
		expect(tabBar()).toBeInTheDocument();
		expect(screen.queryByText("Go to Watch List")).not.toBeInTheDocument();
		fireEvent.click(screen.getByText("Try Again"));
		expect(screen.getByRole("alert")).toBeInTheDocument();
		broken = null;
		fireEvent.click(screen.getByText("Try Again"));
		expect(screen.getByText("Calendar page")).toBeInTheDocument();
	});

	it("another tab works, and leaving clears the error", () => {
		renderWithProviders(pages, { user: testUser, path: Paths.CALENDAR });
		fireEvent.click(screen.getByRole("link", { name: "Home" }));
		expect(screen.getByText("Watch List page")).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("a crashed page offers the watchlist", () => {
		renderWithProviders(pages, { user: testUser, path: "/show/tv/1" });
		expect(screen.getByRole("heading", { name: "That one knocked us out" })).toBeInTheDocument();
		expect(tabBar()).not.toBeInTheDocument();
		// No Mixpanel token in tests: nothing was reported, so it doesn't say so
		expect(screen.queryByText("Error report sent")).not.toBeInTheDocument();
		fireEvent.click(screen.getByText("Go to Watch List"));
		expect(screen.getByText("Watch List page")).toBeInTheDocument();
		expect(tabBar()).toBeInTheDocument();
	});

	it("guests go to search", () => {
		renderWithProviders(pages, { path: "/show/tv/1" });
		fireEvent.click(screen.getByText("Go to Search"));
		expect(screen.getByText("Search page")).toBeInTheDocument();
	});

	it("a page whose code can't load offline says so", () => {
		broken = new TypeError("Failed to fetch dynamically imported module: /assets/x.js");
		vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		renderWithProviders(pages, { user: testUser, path: Paths.CALENDAR });
		expect(screen.getByRole("heading", { name: "You're offline" })).toBeInTheDocument();
	});

	it("the last resort shows when the app itself breaks", () => {
		renderWithProviders(
			<RootBoundary>
				<Fragile name="App" />
			</RootBoundary>,
		);
		expect(screen.getByRole("heading", { name: "That one knocked us out" })).toBeInTheDocument();
	});
});
