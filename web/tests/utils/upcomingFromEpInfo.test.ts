import { MediaType, type CatalogShow, type TMDBShow } from "@app/types";
import { upcomingFromEpInfo, type EpInfo } from "@app/screens/SearchScreen/helpers";

const SHOW = { id: 5, name: "Harbor Lights", poster_path: "/p.jpg" } as TMDBShow;
const TODAY = "2026-12-30";
const NOTHING: EpInfo = {
	name: null,
	airDate: null,
	runtime: null,
	catalog: null,
	tmdbEpisodes: [],
};

const catalogEp = (episodeNumber: number, airDate: string | null, title = "Pilot") => ({
	episodeNumber,
	airDate,
	title,
	overview: "",
	runtime: 45,
	stillPath: null,
});
const season = (seasonNumber: number, episodes: ReturnType<typeof catalogEp>[]) => ({
	seasonNumber,
	episodeCount: episodes.length,
	airDate: null,
	episodes,
});

test("a catalog's episodes from today on, specials and undated ones left out", () => {
	const catalog = {
		seasons: [
			season(0, [catalogEp(1, "2027-01-01")]),
			season(1, [catalogEp(1, "2026-12-29"), catalogEp(2, TODAY), catalogEp(3, null)]),
			season(2, [catalogEp(1, "2027-02-01", "")]),
		],
	} as unknown as CatalogShow;
	expect(upcomingFromEpInfo(SHOW, { ...NOTHING, catalog }, TODAY)).toEqual([
		{
			tmdbShowId: 5,
			showTitle: "Harbor Lights",
			posterPath: "/p.jpg",
			season: 1,
			episode: 2,
			episodeTitle: "Pilot",
			airDate: TODAY,
			runtime: 45,
			mediaType: MediaType.TV,
		},
		expect.objectContaining({ season: 2, episode: 1, episodeTitle: "", airDate: "2027-02-01" }),
	]);
});

test("no catalog: TMDB's first season, a nameless episode under the show's title", () => {
	const tmdbEpisodes = [
		{ season: 1, episode: 1, name: "", airDate: "2027-01-02", runtime: null },
		{ season: 1, episode: 2, name: "Two", airDate: "2020-01-02", runtime: null },
	];
	const eps = upcomingFromEpInfo(SHOW, { ...NOTHING, tmdbEpisodes }, TODAY);
	expect(eps).toHaveLength(1);
	expect(eps[0]).toMatchObject({ episode: 1, episodeTitle: "Harbor Lights" });
	expect(upcomingFromEpInfo(SHOW, NOTHING, TODAY)).toEqual([]);
});
