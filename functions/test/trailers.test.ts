import { test } from "node:test";
import assert from "node:assert/strict";
import { pickTrailers, trailersMissing } from "../src/hooks/titleExtras/trailers";
import { extrasFromBundle, missingExtras, toTitleExtras } from "../src/hooks/titleExtras/resolve";
import { MediaType, TRAILERS_EMPTY_RECHECK_MS } from "../src/shared/enums";
import type { TmdbVideo } from "../src/shared/types";

const video = (key: string, extra: Partial<TmdbVideo> = {}): TmdbVideo => ({
  key: `key_${key}`,
  name: key,
  site: "YouTube",
  type: "Trailer",
  iso_639_1: "en",
  official: true,
  published_at: "2026-01-01T00:00:00.000Z",
  ...extra,
});
const keys = (videos: TmdbVideo[], type = MediaType.MOVIE, lang?: string) =>
  pickTrailers(videos, type, lang).map((t) => t.key.slice(4));

test("official trailer, then any trailer, then a teaser; one spare kept", () => {
  const teaser = video("teaser", { type: "Teaser" });
  const fan = video("fan", { official: false });
  assert.deepEqual(keys([teaser, fan, video("official")]), ["official", "fan"]);
  assert.deepEqual(keys([teaser, fan]), ["fan", "teaser"]);
  assert.deepEqual(keys([teaser]), ["teaser"]);
});

test("clips, other sites and malformed ids are never used", () => {
  assert.deepEqual(
    pickTrailers(
      [
        video("clip", { type: "Clip" }),
        video("vimeo", { site: "Vimeo" }),
        video("x", { key: '"><script>' }),
      ],
      MediaType.MOVIE,
    ),
    [],
  );
  assert.deepEqual(pickTrailers(undefined, MediaType.TV), []);
});

test("English first, then the title's own language; the plain cut before an accessible one", () => {
  const ja = video("ja", { iso_639_1: "ja" });
  const fr = video("fr", { iso_639_1: "fr" });
  assert.deepEqual(keys([fr, ja], MediaType.TV, "ja"), ["ja", "fr"]);
  assert.deepEqual(keys([ja, video("en", { official: false })], MediaType.TV, "ja"), ["en", "ja"]);
  const described = video("described", { name: "Trailer (Audio Described)" });
  assert.deepEqual(keys([described, video("plain", { official: false })]), ["plain", "described"]);
});

test("a movie's newest cut, a show's first season (later ones spoil it); same video once", () => {
  const early = video("early", { published_at: "2020-01-01T00:00:00.000Z" });
  const late = video("late");
  assert.deepEqual(keys([early, late]), ["late", "early"]);
  assert.deepEqual(keys([late, early], MediaType.TV), ["early", "late"]);
  assert.deepEqual(keys([late, late]), ["late"]);
});

test("asked once: stored trailers never again, a stored none only after a while", () => {
  const now = Date.now();
  assert.equal(trailersMissing({}, now), true);
  assert.equal(trailersMissing({ trailers: [{ key: "k", name: "n" }], trailersCheckedAt: 0 }, now), false);
  assert.equal(trailersMissing({ trailers: [], trailersCheckedAt: now }, now), false);
  assert.equal(
    trailersMissing({ trailers: [], trailersCheckedAt: now - TRAILERS_EMPTY_RECHECK_MS - 1 }, now),
    true,
  );
});

test("a bundle with videos fills the trailers, one without leaves them asked for", () => {
  const withVideos = extrasFromBundle({ videos: { results: [video("trailer")] } }, MediaType.TV, null).fields;
  assert.equal(missingExtras(withVideos, MediaType.TV, "DE").trailers, false);
  assert.deepEqual(toTitleExtras(withVideos, "DE").trailers, [{ key: "key_trailer", name: "trailer" }]);
  const none = extrasFromBundle({ videos: { results: [] } }, MediaType.TV, null).fields;
  assert.deepEqual(none.trailers, []);
  assert.equal(missingExtras(none, MediaType.TV, "DE").trailers, false);
  assert.equal(missingExtras(extrasFromBundle({}, MediaType.TV, null).fields, MediaType.TV, "DE").trailers, true);
});

test("TMDB is asked once for everything missing, then only for the trailer, then not at all", async () => {
  const axios = (await import("axios")).default;
  const { fillExtras } = await import("../src/hooks/titleExtras/resolve");
  const calls: { append_to_response?: string }[] = [];
  const real = axios.get;
  axios.get = (async (_url: string, config: { params: { append_to_response?: string } }) => {
    calls.push(config.params);
    const asked = (config.params.append_to_response ?? "").split(",");
    return {
      data: {
        ...(asked.includes("credits") ? { credits: { cast: [], crew: [] } } : {}),
        ...(asked.includes("watch/providers") ? { "watch/providers": { results: {} } } : {}),
        ...(asked.includes("release_dates") ? { release_dates: { results: [] } } : {}),
        ...(asked.includes("videos") ? { videos: { results: [video("trailer")] } } : {}),
      },
    };
  }) as typeof axios.get;
  const writes: Record<string, unknown>[] = [];
  const db = {
    collection: () => ({ doc: () => ({}) }),
    batch: () => ({
      set: (_ref: unknown, fields: Record<string, unknown>) => void writes.push(fields),
      commit: async () => {},
    }),
  } as never;
  try {
    const fill = (data: object) =>
      fillExtras(db, "key", { id: "movie_1" } as never, data, 1, MediaType.MOVIE, "DE");
    const filled = await fill({});
    assert.equal(calls.length, 1);
    assert.equal(calls[0].append_to_response, "credits,watch/providers,release_dates,videos");
    assert.deepEqual(Object.values(missingExtras(filled, MediaType.MOVIE, "DE")).filter(Boolean), []);

    // Stored before trailers were: only the videos are fetched, only the trailer is written
    const { trailers: _t, trailersCheckedAt: _c, ...before } = filled;
    writes.length = 0;
    const later = await fill(before);
    assert.equal(calls[1].append_to_response, "videos");
    assert.deepEqual(Object.keys(writes[0]).sort(), ["trailers", "trailersCheckedAt"]);
    assert.deepEqual(later.trailers, [{ key: "key_trailer", name: "trailer" }]);
  } finally {
    axios.get = real;
  }
});
