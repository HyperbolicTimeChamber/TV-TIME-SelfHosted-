import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { fetchCatalogUpdates } from "../src/hooks/syncCatalog/fetchCatalogUpdates";
import { isFullWeek, weeklySeasons } from "../src/hooks/syncCatalog/weeklySeasons";
import { creditUpdates } from "../src/hooks/titleExtras/creditUpdates";
import { fetchShowFromTMDB } from "../src/hooks/tmdb";
import { regionUpdates } from "../src/hooks/watchProviders/regionUpdates";
import { MediaType, SYNC_FULL_EVERY_WEEKS } from "../src/shared/enums";
import type { CatalogSeason } from "../src/shared/types";

/** TMDB, counted: a title answers with only the parts it was asked for */
const real = axios.get;
let calls: { path: string; append: string[] }[] = [];
let title: Record<string, unknown> = {};
let seasonTitle = "Episode";
beforeEach(() => {
  calls = [];
  title = {};
  seasonTitle = "Episode";
  axios.get = (async (url: string, config?: { params?: Record<string, string> }) => {
    const path = new URL(url).pathname.replace("/3", "");
    const append = (config?.params?.append_to_response ?? "").split(",").filter(Boolean);
    calls.push({ path, append });
    const season = /season\/(\d+)$/.exec(path);
    if (season) {
      const n = Number(season[1]);
      return { data: { season_number: n, air_date: null, episodes: [tmdbEpisode(n)] } };
    }
    const parts: Record<string, unknown> = {
      "watch/providers": { results: { DE: { flatrate: [{ provider_id: 1, provider_name: "New", logo_path: "/n.png", display_priority: 1 }] } } },
      aggregate_credits: { cast: [{ id: 1, name: "New Lead", profile_path: null, total_episode_count: 9, roles: [] }] },
      videos: { results: [{ key: "trailertrai", name: "Trailer", site: "YouTube", type: "Trailer", iso_639_1: "en" }] },
      keywords: { results: [{ id: 1, name: "space" }] },
    };
    return {
      data: { ...title, ...Object.fromEntries(append.filter((a) => parts[a]).map((a) => [a, parts[a]])) },
    };
  }) as typeof axios.get;
});
afterEach(() => {
  axios.get = real;
});

const old = "2010-01-01";
const tmdbEpisode = (n: number) => ({ episode_number: 1, name: `${seasonTitle} ${n}`, overview: "", air_date: old, runtime: 30, still_path: null });
const stored = (n: number, airDate = old): CatalogSeason => ({
  seasonNumber: n,
  episodeCount: 1,
  airDate: null,
  posterPath: null,
  episodes: [{ episodeNumber: 1, title: `Episode ${n}`, overview: "", airDate, runtime: 30, stillPath: null, isSeasonFinale: false }],
}) as CatalogSeason;

/** An id whose full read isn't this week / is */
const quietId = [1, 2, 3, 4].find((id) => !isFullWeek(id))!;
const fullId = [1, 2, 3, 4].find((id) => isFullWeek(id))!;

const show = (tmdbId: number, status: string, extra: object = {}) => ({
  tmdbId, mediaType: "tv", title: "Paper Lanterns", posterPath: null, backdropPath: null, overview: "", status,
  totalSeasons: 5, totalEpisodes: 5, runtime: 30, voteAverage: 0, firstAirDate: old, releaseDate: null, genres: [],
  keywords: [], countries: [], studios: [], logoPath: null, seasons: [1, 2, 3, 4, 5].map((n) => stored(n)),
  trackedBy: [], trackedByCount: 0,
  cast: [], castTotal: 0, studioLogos: [], trailers: [{ key: "k", name: "n" }], trailersCheckedAt: Date.now(),
  watchRegions: ["DE"], watchProviders: { DE: { providers: [], link: null, updatedAt: 1 } },
  ...extra,
});
const sync = async (data: Record<string, unknown>) => {
  const credits: Record<string, unknown>[] = [];
  title = {
    name: data.title, status: data.status, poster_path: null, backdrop_path: null, overview: "", vote_average: 0,
    first_air_date: old, genres: [],
    seasons: [1, 2, 3, 4, 5].map((n) => ({ season_number: n, episode_count: 1, air_date: old, poster_path: null })),
  };
  const firestore = { collection: () => ({ doc: () => ({ set: async (d: Record<string, unknown>) => void credits.push(d) }) }) };
  const doc = { id: `tv_${data.tmdbId}`, data: () => data, ref: { firestore } };
  const out = await fetchCatalogUpdates("key", { docs: [doc] } as never);
  return { ...out, credits, write: Object.assign({}, ...out.pendingWrites.map((w) => w.data)) as Record<string, unknown> };
};

test("an ended show: one request a week, Where to Watch with it", async () => {
  const { write, skippedEnded } = await sync(show(quietId, "Ended"));
  assert.deepEqual(calls, [{ path: `/tv/${quietId}`, append: ["watch/providers"] }]);
  assert.equal(skippedEnded, 1);
  assert.deepEqual(Object.keys(write), ["watchProviders"]);
});

test("an ended show missing trailers and facets gets both in that same request", async () => {
  const { trailers: _t, keywords: _k, ...data } = show(quietId, "Ended");
  const { write } = await sync(data);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].append, ["watch/providers", "keywords", "videos"]);
  assert.deepEqual(write.trailers, [{ key: "trailertrai", name: "Trailer" }]);
  assert.deepEqual(write.keywords, ["space"]);
});

test("a running show: one request + its two newest seasons; everything on its full week", async () => {
  await sync(show(quietId, "Returning Series"));
  assert.deepEqual(calls.map((c) => c.path), [`/tv/${quietId}`, `/tv/${quietId}/season/4`, `/tv/${quietId}/season/5`]);
  assert.ok(["watch/providers", "aggregate_credits", "videos"].every((a) => calls[0].append.includes(a)));
  calls = [];
  await sync(show(fullId, "Returning Series"));
  assert.equal(calls.length, 6);
});

test("a changed show: its cast is updated from the request already made; an unchanged one's isn't touched", async () => {
  const same = await sync(show(quietId, "Returning Series"));
  assert.deepEqual(same.changedShowIds, []);
  assert.equal("cast" in same.write, false);
  assert.equal(same.credits.length, 0);
  calls = [];
  seasonTitle = "Renamed";
  const changed = await sync(show(quietId, "Returning Series"));
  assert.deepEqual(changed.changedShowIds, [`tv_${quietId}`]);
  assert.equal((changed.write.cast as { name: string }[])[0].name, "New Lead");
  assert.equal(changed.credits.length, 1);
  assert.equal(calls.length, 3);
  // Old seasons kept as stored, the newest as TMDB has them now
  const titles = (changed.write.seasons as CatalogSeason[]).map((s) => s.episodes[0].title);
  assert.deepEqual(titles, ["Episode 1", "Episode 2", "Episode 3", "Renamed 4", "Renamed 5"]);
});

test("TMDB down: the show keeps what it has, nothing is written, the failure is logged", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  axios.get = (async () => {
    throw new Error("down");
  }) as typeof axios.get;
  for (const status of ["Ended", "Returning Series"]) {
    const out = await sync(show(quietId, status));
    assert.deepEqual(out.pendingWrites, []);
    assert.deepEqual(out.changedShowIds, []);
    assert.equal(out.freshCatalogMap.size, 1);
  }
  assert.ok(logged.mock.callCount() > 0);
});

test("a reused season is a copy: air times written into it don't touch the stored one", async () => {
  title = { status: "Ended", seasons: [{ season_number: 1, episode_count: 1 }] };
  const season = stored(1);
  const fresh = await fetchShowFromTMDB("key", 1, MediaType.TV, { reuseSeasons: [season] });
  assert.deepEqual(fresh.seasons[0].episodes, season.episodes);
  assert.notEqual(fresh.seasons[0].episodes[0], season.episodes[0]);
});

test("a movie: details, Where to Watch, local release and trailer in one request", async () => {
  title = { title: "M", release_date: old };
  await fetchShowFromTMDB("key", 9, MediaType.MOVIE, { append: ["watch/providers", "release_dates"] });
  assert.equal(calls.length, 1);
  assert.deepEqual([...calls[0].append].sort(), ["credits", "images", "keywords", "release_dates", "videos", "watch/providers"]);
});

test("weeklySeasons: newest two + any airing lately; every show gets a full week in turn", () => {
  const now = Date.now();
  const soon = new Date(now + 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual(weeklySeasons([stored(1), stored(2, soon), stored(3), stored(4)], now), [2, 3, 4]);
  assert.deepEqual(weeklySeasons(undefined, now), []);
  const week = 7 * 86_400_000;
  for (const id of [1, 2, 3, 4, 77]) {
    const full = Array.from({ length: SYNC_FULL_EVERY_WEEKS }, (_, i) => isFullWeek(id, now + i * week));
    assert.equal(full.filter(Boolean).length, 1);
  }
});

test("regionUpdates / creditUpdates: only countries stored, nothing from an answer without them", () => {
  const data = { watchRegions: ["DE"], watchProviders: {}, localReleases: { DE: null } };
  const out = regionUpdates(data, { "watch/providers": { results: { FR: {} } }, release_dates: { results: [] } } as never);
  assert.deepEqual(Object.keys(out.watchProviders ?? {}), ["DE"]);
  assert.equal(out.localReleases, undefined);
  assert.deepEqual(regionUpdates(data, {}), {});
  assert.deepEqual(creditUpdates({ castTotal: 3 }, {}, MediaType.TV), { fields: {} });
});
