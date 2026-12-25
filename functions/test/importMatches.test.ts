import { test } from "node:test";
import assert from "node:assert/strict";
import { buildImportOps } from "../src/hooks/importMatches/buildImportOps";
import { ensureCatalog } from "../src/hooks/importMatches/ensureCatalog";
import type { CatalogShow, ImportMatch } from "../src/shared/types";
import { MediaType, WatchStatus } from "../src/shared/enums";
import { fakeDb } from "./helpers";

const catalog = (mediaType: MediaType, runtime: number, genre: string): CatalogShow =>
  ({
    tmdbId: 1399,
    mediaType,
    runtime,
    genres: [genre],
    seasons:
      mediaType === MediaType.TV
        ? [
            {
              seasonNumber: 1,
              episodeCount: 2,
              airDate: null,
              episodes: [1, 2].map((n) => ({ episodeNumber: n, title: `E${n}`, airDate: "2011-04-17", runtime })),
            },
          ]
        : [],
  }) as unknown as CatalogShow;

/** Catalog docs that already exist and list this user */
function catalogDb(docs: Record<string, CatalogShow>) {
  return {
    doc: (path: string) => ({ path }),
    getAll: async (...refs: { path: string }[]) =>
      refs.map(({ path }) => ({
        exists: path in docs,
        data: () => ({ ...docs[path], trackedBy: ["u"] }),
      })),
  } as unknown as FirebaseFirestore.Firestore;
}

test("a show and a film with the same TMDB number keep their own catalog", async () => {
  const matches: ImportMatch[] = [
    {
      tmdbId: 1399,
      mediaType: MediaType.TV,
      status: WatchStatus.WATCHING,
      watchedEpisodes: [{ season: 1, episode: 1, watchedAt: "2025-01-02" }],
    },
    { tmdbId: 1399, mediaType: MediaType.MOVIE, status: WatchStatus.COMPLETED },
  ];
  const catalogMap = await ensureCatalog(
    catalogDb({
      "shows/tv_1399": catalog(MediaType.TV, 60, "Drama"),
      "shows/movie_1399": catalog(MediaType.MOVIE, 95, "Comedy"),
    }),
    "u",
    "key",
    matches,
  );
  const { writes, history } = buildImportOps(fakeDb(), "u", matches, catalogMap, new Set());

  const [tv, movie] = writes.map((w) => w.data);
  assert.deepEqual(tv.genres, ["Drama"]);
  assert.equal(tv.nextEpisodeName, "E2");
  assert.equal(tv.minutesWatched, 60);
  assert.deepEqual(movie.genres, ["Comedy"]);
  assert.equal(movie.minutesWatched, 95);
  assert.deepEqual(
    history.map((w) => [w.data.runtime, w.data.episodeTitle]),
    [
      [60, "E1"],
      [95, undefined],
    ],
  );
});
