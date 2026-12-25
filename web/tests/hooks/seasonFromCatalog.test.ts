import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { MediaType, QueryKey } from "@app/enums";

const tmdb = vi.fn();
vi.mock("@app/services", async (original) => ({
	...(await original<typeof import("@app/services")>()),
	getSeasonDetails: (...a: unknown[]) => tmdb(...a),
}));

import { loadSeasonEpisodes } from "@app/hooks/useEpisodeInfoLoader";
import { loadAppConfig } from "../../src/store/authSlice";
import { store } from "../../src/store";

const ep = { episodeNumber: 1, title: "The Harbour", airDate: "2020-01-01", overview: "They meet.", runtime: 40, stillPath: "/s.jpg" };
const open = (status: string, episode: object) => {
	const client = new QueryClient();
	client.setQueryData([QueryKey.SHOW, 5, MediaType.TV], {
		catalog: { tmdbId: 5, mediaType: "tv", title: "Paper Lanterns", status, seasons: [{ seasonNumber: 1, episodes: [episode] }] },
	});
	return loadSeasonEpisodes(client, 5, 1);
};

beforeEach(() => {
	store.dispatch({ type: loadAppConfig.fulfilled.type, payload: { appTmdbApiKey: "key" } });
	tmdb.mockReset().mockResolvedValue({ episodes: [{ episode_number: 1, name: "From TMDB" }] });
});

it("an ended show's stored season answers itself", async () => {
	expect(await open("Ended", ep)).toEqual([
		{ season: 1, episode: 1, title: "The Harbour", airDate: "2020-01-01", runtime: 40, stillPath: "/s.jpg", overview: "They meet." },
	]);
	expect(tmdb).not.toHaveBeenCalled();
});

it("a running show, or anything missing, still asks TMDB", async () => {
	await open("Returning Series", ep);
	for (const gap of [{ stillPath: null }, { overview: "" }, { runtime: null }, { title: "Episode 1" }]) {
		expect((await open("Canceled", { ...ep, ...gap }))?.[0].title).toBe("From TMDB");
	}
	expect(tmdb).toHaveBeenCalledTimes(5);
});
