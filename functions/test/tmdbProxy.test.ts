import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveProxyRequest } from "../src/hooks/tmdbProxy";

const ok = (path: string, query: Record<string, unknown> = {}) => {
  const r = resolveProxyRequest("GET", path, query);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r as Extract<typeof r, { ok: true }>;
};
const fail = (
  path: string,
  query: Record<string, unknown> = {},
  method = "GET",
) => {
  const r = resolveProxyRequest(method, path, query);
  assert.equal(r.ok, false);
  return r as Extract<typeof r, { ok: false }>;
};

test("allows search, trending, details and season endpoints", () => {
  assert.equal(
    ok("/api/tmdb/search/multi", { query: "lost", page: "2" }).tmdbPath,
    "/search/multi",
  );
  ok("/api/tmdb/search/tv", { query: "x" });
  ok("/api/tmdb/trending/all/week");
  ok("/api/tmdb/tv/1399", { append_to_response: "credits,similar" });
  ok("/api/tmdb/movie/550");
  ok("/api/tmdb/tv/1399/season/3");
});

test("allows country names (Where to Watch); its services go through the callable", () => {
  ok("/api/tmdb/configuration/countries");
  assert.equal(fail("/api/tmdb/movie/120/watch/providers").status, 404);
  assert.equal(fail("/api/tmdb/configuration/languages").status, 404);
});

test("rejects anything else", () => {
  assert.equal(fail("/api/tmdb/account/1").status, 404);
  assert.equal(fail("/api/tmdb/discover/person").status, 404);
  assert.equal(fail("/api/tmdb/tv/abc").status, 404);
  assert.equal(fail("/api/tmdb/tv/1/season/1/episode/1").status, 404);
  assert.equal(
    fail("/api/tmdb/search/multi", { query: "x" }, "POST").status,
    405,
  );
});

test("rejects unknown and repeated params (cache-busting), never forwards a caller api_key", () => {
  assert.equal(fail("/api/tmdb/tv/1", { api_key: "stolen" }).status, 400);
  assert.equal(fail("/api/tmdb/tv/1", { foo: "bar" }).status, 400);
  assert.equal(fail("/api/tmdb/tv/1", { language: ["en-US", "fr-FR"] }).status, 400);
  assert.deepEqual(ok("/api/tmdb/tv/1", { language: "en-US" }).params, {
    language: "en-US",
  });
});

test("validates params", () => {
  assert.equal(
    fail("/api/tmdb/search/multi").status,
    400,
    "search needs query",
  );
  fail("/api/tmdb/search/multi", { query: "x".repeat(101) });
  fail("/api/tmdb/search/multi", { query: "x", page: "0" });
  fail("/api/tmdb/search/multi", { query: "x", page: "abc" });
  fail("/api/tmdb/tv/1", { append_to_response: "videos" });
});

test("CDN cache lifetimes: search short, details long", () => {
  assert.equal(ok("/api/tmdb/search/multi", { query: "x" }).sMaxAge, 3600);
  assert.equal(ok("/api/tmdb/tv/1").sMaxAge, 86400);
});

const DATES = { gte: "2027-01-01", lte: "2027-01-30" };
const FIXED = { sort_by: "popularity.desc", include_adult: "false" };
const MOVIES = {
  ...FIXED,
  region: "IN",
  "release_date.gte": DATES.gte,
  "release_date.lte": DATES.lte,
  with_release_type: "2|3",
};
const SHOWS = {
  ...FIXED,
  "first_air_date.gte": DATES.gte,
  "first_air_date.lte": DATES.lte,
};

test("Upcoming's two discover requests pass as sent, cached 6 hours", () => {
  const movies = ok("/api/tmdb/discover/movie", MOVIES);
  assert.deepEqual(movies.params, MOVIES);
  assert.equal(movies.sMaxAge, 6 * 3600);
  const shows = ok("/api/tmdb/discover/tv", SHOWS);
  assert.deepEqual(shows.params, SHOWS);
  assert.equal(shows.sMaxAge, 6 * 3600);
});

test("discover takes exactly its own params, strictly", () => {
  const movie = "/api/tmdb/discover/movie";
  for (const bad of [
    { region: "in" },
    { region: "IND" },
    { "release_date.gte": "2027-1-1" },
    { "release_date.lte": "soon" },
    { with_release_type: "4" },
    { sort_by: "vote_average.desc" },
    { include_adult: "true" },
    { page: "2" },
    { with_genres: "27" },
    { "first_air_date.gte": DATES.gte },
    { region: ["IN", "US"] },
  ])
    assert.equal(fail(movie, { ...MOVIES, ...bad }).status, 400, JSON.stringify(bad));
  assert.equal(fail("/api/tmdb/discover/tv", { ...SHOWS, region: "IN" }).status, 400);
  assert.equal(fail(movie, FIXED).status, 400, "no open-ended discover");
  assert.equal(fail("/api/tmdb/discover/tv", FIXED).status, 400);
});

test("discover params are rejected on other paths", () => {
  assert.equal(fail("/api/tmdb/trending/all/week", { region: "IN" }).status, 400);
  assert.equal(fail("/api/tmdb/tv/1", { sort_by: "popularity.desc" }).status, 400);
  assert.equal(fail("/api/tmdb/tv/1", { constructor: "x" }).status, 400);
});
