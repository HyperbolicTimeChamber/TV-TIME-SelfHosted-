/** api.themoviedb.org, answered from the made-up catalog */
import { MediaType } from "../../src/enums";
import { catalogIds, catalogShow } from "./data";
import type { Data } from "./store";

const COPY = 10_000_000;

/** A title as TMDB lists it; `copy`: another one like it, under its own id */
export function listRow(docId: string, copy = 0): Data {
	const show = catalogShow(docId)!;
	const tv = show.mediaType === MediaType.TV;
	// Far past the ids on the watch list
	const id = copy ? show.tmdbId + (500 + copy) * COPY : show.tmdbId;
	return {
		id, media_type: show.mediaType, [tv ? "name" : "title"]: copy ? `${show.title} ${copy + 1}` : show.title,
		poster_path: show.posterPath, backdrop_path: show.backdropPath, overview: show.overview ?? "",
		vote_average: show.voteAverage ?? 0, genre_ids: [], [tv ? "first_air_date" : "release_date"]: (tv ? show.firstAirDate : show.releaseDate) ?? "",
	};
}

const DAY_MS = 86_400_000;
const listOf = (type: string) => catalogIds().filter((id) => type === "all" || id.startsWith(`${type}_`));

function details(type: string, id: string): Data | null {
	const show = catalogShow(`${type}_${id}`);
	if (!show) return null;
	return {
		...listRow(`${type}_${id}`), status: show.status, runtime: show.runtime, number_of_seasons: show.totalSeasons,
		number_of_episodes: show.totalEpisodes, genres: (show.genres ?? []).map((name: string, i: number) => ({ id: i, name })),
		seasons: show.seasons.map((s: Data) => ({
			id: s.seasonNumber, season_number: s.seasonNumber, name: `Season ${s.seasonNumber}`, episode_count: s.episodes.length,
			air_date: s.airDate ?? null, poster_path: s.posterPath ?? null,
		})),
		credits: { cast: [], crew: [] },
		similar: { results: listOf(type).slice(0, 12).map((x) => listRow(x)) },
		images: { logos: show.logoPath ? [{ file_path: show.logoPath, iso_639_1: "en" }] : [] },
	};
}

function season(id: string, n: number): Data | null {
	const found = catalogShow(`tv_${id}`)?.seasons.find((s: Data) => s.seasonNumber === n);
	return found && {
		name: `Season ${n}`, season_number: n,
		episodes: found.episodes.map((e: Data) => ({
			id: n * 1000 + e.episodeNumber, episode_number: e.episodeNumber, season_number: n, name: e.title, overview: e.overview ?? "",
			air_date: e.airDate ?? null, runtime: e.runtime ?? null, still_path: e.stillPath ?? null, episode_type: e.episodeType,
		})),
	};
}

/** The answer to a TMDB path; null = 404 */
export function tmdbAnswer(path: string, params: Data = {}): unknown {
	const [, first, second, third, fourth] = path.split("?")[0].split("/");
	const page = (rows: Data[]) => ({ results: rows, page: 1, total_pages: 1, total_results: rows.length });
	if (first === "trending") return page(listOf(second).slice(0, 20).map((id) => listRow(id, 7)));
	if (first === "discover") {
		const start = Date.parse(params["release_date.gte"] ?? params["first_air_date.gte"] ?? params["primary_release_date.gte"] ?? "") || Date.now();
		const field = second === MediaType.TV ? "first_air_date" : "release_date";
		return page(listOf(second).slice(0, 20).map((id, i) => ({ ...listRow(id, 8), [field]: new Date(start + i * DAY_MS).toISOString().slice(0, 10) })));
	}
	if (first === "search") return page(catalogIds().slice(0, 20).map((id) => listRow(id)));
	if (first === "configuration") return [{ iso_3166_1: "DE", english_name: "Germany" }, { iso_3166_1: "US", english_name: "United States of America" }];
	if (first !== MediaType.TV && first !== MediaType.MOVIE) return null;
	if (third === "season") return season(second, Number(fourth));
	const title = details(first, second);
	return third === "images" ? title && title.images : title;
}
