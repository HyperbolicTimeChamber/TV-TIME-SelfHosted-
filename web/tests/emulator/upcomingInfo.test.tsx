/**
 * Upcoming's episode info card and the watchlist's already-watched mark, against the Firebase emulators with the
 * real firestore.rules (see alertMark.test.ts): npm run test:alert-mark (repo root). Skipped otherwise
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, Timestamp } from "firebase/firestore";
import "../../src/firebase";
import { MediaType } from "@app/enums";
import { loadAppConfig, userChanged } from "../../src/store/authSlice";
import { store } from "../../src/store";
import { renderWithProviders, testUser } from "../render";

const FS = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const SHOW = 910001;
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const AIR = [day(-9), day(-8), day(-7), day(-2), day(5)];

const row = (n: number) => ({
	tmdbShowId: SHOW, showTitle: "Paper Lanterns", posterPath: null, season: 1, episode: n,
	episodeTitle: `Chapter ${n}`, airDate: AIR[n - 1], runtime: 40, mediaType: MediaType.TV,
});
const pastData = [row(3), row(4)];
const upcoming = [row(5)];
vi.mock("@app/hooks/useUpcomingEpisodes", async (original) => ({
	...(await original<typeof import("@app/hooks/useUpcomingEpisodes")>()),
	useUpcomingEpisodes: () => ({ data: upcoming, pastData, isLoading: false, error: null, retry: () => {} }),
}));

import UpcomingTab from "../../src/screens/HomeScreen/UpcomingTab";

/** The show's catalog doc: clients can't write it, the emulator's owner token can */
const field = (v: unknown): object =>
	v === null ? { nullValue: null }
		: typeof v === "number" ? { integerValue: String(v) }
			: Array.isArray(v) ? { arrayValue: { values: v.map(field) } }
				: typeof v === "object" ? { mapValue: { fields: Object.fromEntries(Object.entries(v!).map(([k, x]) => [k, field(x)])) } }
					: { stringValue: String(v) };

describe.skipIf(!FS || !AUTH)("Upcoming's info card (Firebase emulators)", { timeout: 20_000 }, () => {
	let uid = "";
	const at = Timestamp.fromMillis(Date.now() - 3 * 86_400_000);
	const watchedRef = (n: number) => doc(getFirestore(), "users", uid, "watchedEpisodes", `${SHOW}_S01E0${n}`);

	beforeAll(() => {
		Element.prototype.scrollIntoView = () => {}; // not in jsdom
		connectAuthEmulator(getAuth(), `http://${AUTH}`, { disableWarnings: true });
		const [host, port] = FS!.split(":");
		connectFirestoreEmulator(getFirestore(), host, Number(port));
	});
	afterAll(() => signOut(getAuth()));

	beforeEach(async () => {
		uid = (await createUserWithEmailAndPassword(getAuth(), `u${Date.now()}@example.com`, "emulator-only")).user.uid;
		store.dispatch(userChanged({ ...testUser, uid })); // the shared hooks read the app's own store
		// Signed in: a key of its own, so the show comes from the catalog doc (a guest's goes to TMDB)
		store.dispatch({ type: loadAppConfig.fulfilled.type, payload: { appTmdbApiKey: "emulator" } });
		const catalog = {
			tmdbId: SHOW, mediaType: "tv", title: "Paper Lanterns", totalSeasons: 1, totalEpisodes: 5, genres: [], overview: "",
			seasons: [{ seasonNumber: 1, episodeCount: 5, episodes: AIR.map((airDate, i) => ({ episodeNumber: i + 1, title: `Chapter ${i + 1}`, airDate, runtime: 40 })) }],
		};
		const saved = await fetch(`http://${FS}/v1/projects/test-project/databases/(default)/documents/shows/tv_${SHOW}`, {
			method: "PATCH", headers: owner, body: JSON.stringify({ fields: (field(catalog) as { mapValue: { fields: object } }).mapValue.fields }),
		});
		expect(saved.ok).toBe(true);
		await setDoc(doc(getFirestore(), "users", uid, "tracking", `tv_${SHOW}`), {
			tmdbId: SHOW, mediaType: "tv", status: "watching", nextEpisode: { season: 1, episode: 4 },
		});
		for (const n of [1, 2, 3])
			await setDoc(watchedRef(n), { tmdbShowId: SHOW, season: 1, episode: n, episodeTitle: `Chapter ${n}`, runtime: 40, watchCount: 1, watchedAt: at, lastWatchedAt: at });
	});

	const open = async (n: number) => {
		renderWithProviders(<UpcomingTab />, { user: { ...testUser, uid }, path: "/home/upcoming" });
		fireEvent.click(await screen.findByText(`Chapter ${n}`));
	};

	// The card swipes through the whole season: E01–E03 watched, E04 aired and not, E05 to come
	const buttons = (name: RegExp) => screen.queryAllByRole("button", { name }).length;

	it("watched episodes read as watched, only the unwatched one offers Mark as Watched", async () => {
		await open(3);
		await waitFor(() => expect(buttons(/Unwatch/)).toBe(3), { timeout: 8000 });
		expect(buttons(/Mark as Watched/)).toBe(1);
	});

	it("an aired, unwatched one is marked from the card for real", async () => {
		await open(4);
		fireEvent.click(await screen.findByRole("button", { name: /Mark as Watched/ }, { timeout: 8000 }));
		await waitFor(async () => expect((await getDoc(watchedRef(4))).data()?.watchCount).toBe(1), { timeout: 8000 });
		await waitFor(() => expect(buttons(/Unwatch/)).toBe(4), { timeout: 8000 });
		expect(buttons(/Mark as Watched/)).toBe(0);
	});

	it("one that hasn't aired has no watch buttons", async () => {
		await open(5);
		await waitFor(() => expect(screen.getAllByText("Chapter 5").length).toBeGreaterThan(1), { timeout: 8000 });
		expect(screen.queryByRole("button", { name: /Mark as Watched|Unwatch/ })).not.toBeInTheDocument();
	});

	it("a stale card's mark gives back the watch the episode has, uncounted", async () => {
		const { markEpisodeWatched } = await import("@app/services/firestore");
		const onAlreadyWatched = vi.fn();
		const go = (n: number) =>
			markEpisodeWatched(uid, SHOW, 1, n, `Chapter ${n}`, 40, { season: 1, episode: n + 1 }, false, false, null, null, { firstWatchOnly: true, onAlreadyWatched });
		expect(await go(3)).toBe(false);
		expect(onAlreadyWatched).toHaveBeenCalledTimes(1);
		const record = onAlreadyWatched.mock.calls[0][0];
		expect(record).toMatchObject({ id: `${SHOW}_S01E03`, season: 1, episode: 3, watchCount: 1 });
		expect(record.lastWatchedAt.toMillis()).toBe(at.toMillis());
		expect(await go(4)).toBe(true);
		expect(onAlreadyWatched).toHaveBeenCalledTimes(1);
	});
});
