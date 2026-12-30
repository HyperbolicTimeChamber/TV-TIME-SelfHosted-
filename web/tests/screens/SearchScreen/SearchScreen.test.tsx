import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders, testUser } from "../../render";

const trending = [
	{ id: 1, name: "Lost", media_type: "tv", poster_path: null, first_air_date: "2004-09-22" },
	{ id: 2, title: "Heat", media_type: "movie", poster_path: null, release_date: "1995-12-15" },
];

vi.mock("@app/hooks/useTrending", () => ({
	useTrending: () => ({ data: trending, isLoading: false }),
}));
// TMDB relevance order — the screen re-sorts it (default: newest first)
const results = [
	{ id: 11, title: "heat", media_type: "movie", poster_path: null, release_date: "1995-12-15" },
	{ id: 12, title: "Undated", media_type: "movie", poster_path: null, release_date: "" },
	{ id: 13, name: "Arrow", media_type: "tv", poster_path: null, first_air_date: "2012-10-10" },
];
vi.mock("@app/hooks/useSearch", () => ({
	useSearch: (query: string) => ({
		data: query ? { results } : undefined,
		isLoading: false,
		fetchNextPage: vi.fn(),
		hasNextPage: false,
	}),
}));

vi.mock("@app/hooks/useWatchProviders", async (importOriginal) => ({
	...(await importOriginal<object>()),
	useUserRegion: () => ({ data: "IN" }),
}));
/** First window only; later ones are empty */
const discoverUpcoming = vi.fn(
	async (_key: string, type: string, _region: string, start: string): Promise<object[]> => {
		if (start !== "2026-12-31") return [];
		return type === "movie"
			? [{ id: 21, title: "Night Shift", poster_path: "/n.jpg", release_date: "2027-01-08" }]
			: [{ id: 22, name: "Lowtide", poster_path: "/l.jpg", first_air_date: "2027-01-02" }];
	},
);
vi.mock("@app/services/tmdb", async (importOriginal) => ({
	...(await importOriginal<object>()),
	discoverUpcoming: (...args: Parameters<typeof discoverUpcoming>) => discoverUpcoming(...args),
}));

let signedIn = false;
vi.mock("@app/screens/SearchScreen/useSearchActions", () => ({
	useSearchActions: () => ({
		user: signedIn ? { uid: "u1" } : null,
		trackedIds: new Set([1]),
		addingIds: new Set(),
		handleAddToWatchlist: vi.fn(),
		handleRemoveFromWatchlist: vi.fn(),
	}),
}));

import SearchScreen from "../../../src/screens/SearchScreen";

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
const resultTitles = () => screen.getAllByText(/^(heat|Undated|Arrow)$/).map((el) => el.textContent);

describe("SearchScreen", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 30, 12));
		discoverUpcoming.mockClear();
	});
	afterEach(() => vi.useRealTimers());

	it("guests browse trending read-only with sign in / sign up", () => {
		signedIn = false;
		renderWithProviders(<SearchScreen />);
		expect(screen.getByText("Lost")).toBeInTheDocument();
		expect(screen.getByText("Heat")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Sign up" })).toBeInTheDocument();
		expect(screen.queryByLabelText(/watchlist/i)).not.toBeInTheDocument();
	});

	it("signed-in users get add / tracked badges", () => {
		signedIn = true;
		renderWithProviders(<SearchScreen />, { user: testUser });
		expect(screen.getByLabelText("Remove from watchlist")).toBeInTheDocument();
		expect(screen.getByLabelText("Add to watchlist")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
	});

	it("labels TV vs movie", () => {
		signedIn = false;
		renderWithProviders(<SearchScreen />);
		// "TV" also labels the filter tab
		expect(screen.getAllByText("TV")).toHaveLength(2);
		expect(screen.getByText("MOVIE")).toBeInTheDocument();
	});

	it("results render in the server's order", () => {
		signedIn = false;
		renderWithProviders(<SearchScreen />, { path: "/?q=x" });
		expect(resultTitles()).toEqual(["heat", "Undated", "Arrow"]);
		expect(screen.queryByLabelText("Sort results")).not.toBeInTheDocument();
	});

	it("switches between Trending and Upcoming", async () => {
		signedIn = false;
		renderWithProviders(<SearchScreen />);
		const tab = (name: string) => screen.getByRole("tab", { name });
		expect(tab("Trending")).toHaveAttribute("aria-selected", "true");
		expect(discoverUpcoming).not.toHaveBeenCalled();
		fireEvent.click(tab("Upcoming"));
		expect(tab("Upcoming")).toHaveAttribute("aria-selected", "true");
		expect(await screen.findByText("Night Shift")).toBeInTheDocument();
		expect(screen.queryByText("Lost")).not.toBeInTheDocument();
		fireEvent.click(tab("Trending"));
		expect(screen.getByText("Lost")).toBeInTheDocument();
	});

	it("guests see Upcoming under date headings, read-only", async () => {
		signedIn = false;
		renderWithProviders(<SearchScreen />, { path: "/?tab=upcoming" });
		expect(await screen.findByRole("heading", { name: "This Week" })).toBeInTheDocument();
		expect(screen.getByRole("heading", { name: "Next Week" })).toBeInTheDocument();
		expect(screen.getByText("30 Dec – 3 Jan")).toBeInTheDocument();
		expect(screen.getByText("4 – 10 Jan")).toBeInTheDocument();
		expect(screen.getByText("New show · in 3 days")).toBeInTheDocument();
		expect(screen.getByText("In cinemas · in 9 days")).toBeInTheDocument();
		expect(screen.queryByLabelText(/watchlist/i)).not.toBeInTheDocument();
	});

	it("the type filter applies to Upcoming, and says when there is nothing", async () => {
		signedIn = true;
		renderWithProviders(<SearchScreen />, { user: testUser, path: "/?tab=upcoming&type=movie" });
		expect(await screen.findByText("Night Shift")).toBeInTheDocument();
		expect(screen.queryByText("Lowtide")).not.toBeInTheDocument();
		expect(screen.getByLabelText("Add to watchlist")).toBeInTheDocument();
	});

	it("one of the two requests failing still shows the other; both failing offers a retry", async () => {
		signedIn = false;
		const answer = discoverUpcoming.getMockImplementation()!;
		discoverUpcoming.mockImplementation(async (...args) => {
			if (args[1] === "movie") throw new Error("boom");
			return answer(...args);
		});
		const one = renderWithProviders(<SearchScreen />, { path: "/?tab=upcoming" });
		expect(await screen.findByText("Lowtide")).toBeInTheDocument();
		one.unmount();
		discoverUpcoming.mockImplementation(async () => {
			throw new Error("boom");
		});
		renderWithProviders(<SearchScreen />, { path: "/?tab=upcoming" });
		expect(
			await screen.findByRole("button", { name: "Try Again" }, { timeout: 5000 }),
		).toBeInTheDocument();
		discoverUpcoming.mockImplementation(answer);
	});

	it("says so when no window has anything", async () => {
		signedIn = false;
		const answer = discoverUpcoming.getMockImplementation()!;
		discoverUpcoming.mockImplementation(async () => []);
		renderWithProviders(<SearchScreen />, { path: "/?tab=upcoming" });
		expect(
			await screen.findByText("Nothing upcoming to show.", {}, { timeout: 5000 }),
		).toBeInTheDocument();
		// A window of movies and one of shows, 12 times
		expect(discoverUpcoming).toHaveBeenCalledTimes(24);
		discoverUpcoming.mockImplementation(answer);
	});
});
