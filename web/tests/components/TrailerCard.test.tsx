import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MediaType, TRAILER_GIVE_UP_MS } from "@app/enums";
import { renderWithProviders } from "../render";

let extras: { trailers?: { key: string; name: string }[]; trailersPending: boolean };
vi.mock("@app/hooks/useTitleExtras", () => ({ useTitleExtras: () => extras }));
let online = true;
vi.mock("@app/utils/requireOnline", () => ({ requireOnline: () => online }));

import TrailerCard from "../../src/components/TrailerCard";

const MAIN = { key: "mainmainmai", name: "Official Trailer" };
const SPARE = { key: "sparesparez", name: "Trailer 2" };
type Options = { videoId: string; events: { onReady: (e: unknown) => void; onError: () => void } };
let players: (Options & { destroyed: boolean })[];

const card = (mediaType = MediaType.MOVIE) =>
	renderWithProviders(<TrailerCard tmdbId={7} mediaType={mediaType} title="Paper Lanterns" />);
const play = () => fireEvent.click(screen.getByRole("button", { name: "Play Paper Lanterns trailer" }));

describe("TrailerCard", () => {
	beforeEach(() => {
		online = true;
		players = [];
		extras = { trailers: [MAIN, SPARE], trailersPending: false };
		window.YT = {
			Player: class {
				entry: Options & { destroyed: boolean };
				constructor(_el: HTMLElement, options: Options) {
					this.entry = { ...options, destroyed: false };
					players.push(this.entry);
				}
				destroy() {
					this.entry.destroyed = true;
				}
			} as never,
		};
	});

	it("nothing without a trailer; a placeholder while it's looked up", () => {
		extras = { trailers: [], trailersPending: false };
		expect(card().container.querySelector("button, a, [aria-hidden]")).toBeNull();
		extras = { trailersPending: true };
		expect(card().container.querySelector("[aria-hidden]")).not.toBeNull();
	});

	it("a movie wears the Movie Trailer tag, a show the Trailer one", () => {
		const { container, unmount } = card();
		expect(container.querySelector('img[src="/trailer-tag-movie.webp"]')).not.toBeNull();
		unmount();
		expect(card(MediaType.TV).container.querySelector('img[src="/trailer-tag.webp"]')).not.toBeNull();
	});

	it("no YouTube until tapped; then its player in place, nothing of ours over it", async () => {
		const { container, unmount } = card();
		expect(players).toHaveLength(0);
		play();
		await waitFor(() => expect(players).toHaveLength(1));
		expect(players[0].videoId).toBe(MAIN.key);
		expect(container.querySelector("img")).toBeNull();
		unmount();
		expect(players[0].destroyed).toBe(true);
	});

	it("a trailer that can't play here falls to the spare, then to a YouTube link", async () => {
		card();
		play();
		await waitFor(() => expect(players).toHaveLength(1));
		act(() => players[0].events.onError());
		await waitFor(() => expect(players).toHaveLength(2));
		expect(players[1].videoId).toBe(SPARE.key);
		act(() => players[1].events.onError());
		expect(screen.getByRole("link", { name: "Open Paper Lanterns trailer in YouTube" })).toHaveAttribute(
			"href",
			`https://www.youtube.com/watch?v=${MAIN.key}`,
		);
	});

	it("a player that never comes up gives way to the link; one that did stays", async () => {
		vi.useFakeTimers();
		try {
			const first = card();
			play();
			await act(async () => {
				await vi.advanceTimersByTimeAsync(TRAILER_GIVE_UP_MS + 1);
			});
			expect(screen.getByRole("link")).toBeInTheDocument();
			first.unmount();
			card();
			play();
			await act(async () => {
				await vi.advanceTimersByTimeAsync(1);
				players[1].events.onReady({ target: { playVideo: () => {} } });
				await vi.advanceTimersByTimeAsync(TRAILER_GIVE_UP_MS * 2);
			});
			expect(screen.queryByRole("link")).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it("offline: the tap doesn't start a player", () => {
		online = false;
		card();
		play();
		expect(players).toHaveLength(0);
		expect(screen.getByRole("button")).toBeInTheDocument();
	});

	it("no HD still (YouTube sends a tiny stand-in) → the normal one", () => {
		const { container } = card();
		const img = () => container.querySelector<HTMLImageElement>('img[src*="i.ytimg.com"]')!;
		expect(img().src).toContain("maxresdefault");
		Object.defineProperty(img(), "naturalWidth", { value: 120, configurable: true });
		fireEvent.load(img());
		expect(img().src).toContain("hqdefault");
	});
});
