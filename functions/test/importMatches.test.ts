import { test } from "node:test";
import assert from "node:assert/strict";
import { Timestamp } from "firebase-admin/firestore";
import { buildImportOps } from "../src/hooks/importMatches/buildImportOps";
import { ensureCatalog } from "../src/hooks/importMatches/ensureCatalog";
import { createdTotals } from "../src/hooks/importMatches/createdTotals";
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

test("a watch with a bad or missing date is stamped now instead of failing the import", () => {
  const before = Date.now();
  const bad = ["not a date", undefined, null, "", "+100000-01-01T00:00:00Z"];
  const matches = [
    {
      tmdbId: 1,
      mediaType: MediaType.TV,
      status: WatchStatus.WATCHING,
      watchedEpisodes: [
        { season: 1, episode: 1, watchedAt: "2025-01-02T00:00:00Z" },
        ...bad.map((watchedAt, i) => ({ season: 1, episode: i + 2, watchedAt })),
      ],
    },
    { tmdbId: 2, mediaType: MediaType.MOVIE, status: WatchStatus.COMPLETED, movieWatchedAt: "garbage" },
  ] as unknown as ImportMatch[];

  const { writes, history } = buildImportOps(fakeDb(), "u", matches, new Map(), new Set());

  const stamped = history.map((w) => (w.data.watchedAt as Timestamp).toMillis());
  assert.equal(stamped[0], Date.parse("2025-01-02T00:00:00Z"));
  for (const ms of stamped.slice(1)) assert.ok(ms >= before && ms <= Date.now(), String(ms));
  // The newest watch with a real date is still "last watched", not an undated one
  assert.deepEqual(writes[0].data.lastEpisode, { season: 1, episode: 1 });
  assert.ok((writes[1].data.lastWatchedAt as Timestamp).toMillis() >= before);
});

const movieMatch = (tmdbId: number): ImportMatch => ({
  tmdbId,
  mediaType: MediaType.MOVIE,
  status: WatchStatus.COMPLETED,
});

test("an imported movie is filed under the id the app reads and writes", () => {
  const { history } = buildImportOps(fakeDb(), "u", [movieMatch(550)], new Map(), new Set());
  assert.equal(history[0].ref.path, "users/u/watchedMovies/550");
});

test("a re-import doesn't count a movie again under its older doc id", () => {
  const { history } = buildImportOps(
    fakeDb(),
    "u",
    [movieMatch(550), movieMatch(13)],
    new Map(),
    new Set(["movie_550", "movie_13"]),
    new Set(["movie_550"]),
  );
  // create() on a doc that exists is a no-op, so the older one must be aimed at again
  assert.deepEqual(
    history.map((w) => w.ref.path),
    ["users/u/watchedMovies/movie_550", "users/u/watchedMovies/13"],
  );
});

test("a restored rewatch counts every watch in the totals", () => {
  const { writes } = buildImportOps(
    fakeDb(),
    "u",
    [
      {
        tmdbId: 1399,
        mediaType: MediaType.TV,
        status: WatchStatus.WATCHING,
        watchedEpisodes: [
          { season: 1, episode: 1, watchedAt: "2025-01-02", watchCount: 3 },
          { season: 1, episode: 2, watchedAt: "2025-01-03" },
        ],
      },
      { ...movieMatch(550), movieRuntime: 100, movieWatchCount: 2 },
    ],
    new Map([["tv_1399", catalog(MediaType.TV, 60, "Drama")]]),
    new Set(),
  );
  assert.deepEqual(
    writes.map((w) => [w.data.plays, w.data.minutesWatched]),
    [
      [4, 240],
      [2, 200],
    ],
  );
});

test("watch totals of history docs count rewatches", () => {
  const doc = (collection: string, watchCount: number, runtime: number) => ({
    ref: { parent: { id: collection } },
    data: { watchCount, runtime },
  });
  assert.deepEqual(
    createdTotals([doc("watchedEpisodes", 3, 60), doc("watchedEpisodes", 1, 45), doc("watchedMovies", 2, 100)] as never),
    { episodes: 2, movies: 1, episodesImported: 4, moviesImported: 2, minutesImported: 425 },
  );
});

test("a malformed episode entry is left out, not written to a path or failing the import", () => {
  const show = (tmdbId: number, watchedEpisodes: unknown) =>
    ({ tmdbId, mediaType: MediaType.TV, status: WatchStatus.WATCHING, watchedEpisodes }) as ImportMatch;
  const at = "2025-01-02";
  const { writes, history } = buildImportOps(
    fakeDb(),
    "u",
    [
      show(1, [
        null,
        { season: "1/a/b", episode: 1, watchedAt: at },
        { episode: 2, watchedAt: at },
        { season: 1, episode: -1, watchedAt: at },
        { season: 1, episode: 1, watchedAt: at },
      ]),
      show(2, { season: 1, episode: 1 }),
    ],
    new Map(),
    new Set(),
  );
  assert.deepEqual(
    history.map((w) => w.ref.path),
    ["users/u/watchedEpisodes/1_S01E01"],
  );
  assert.deepEqual(
    writes.map((w) => [w.data.plays, w.data.nextEpisode]),
    [
      [1, { season: 1, episode: 2 }],
      [undefined, null],
    ],
  );
});

test("a title matched twice in one import counts its tracker once", async () => {
  const written: unknown[] = [];
  const db = {
    doc: (path: string) => ({ path }),
    getAll: async (...refs: unknown[]) =>
      refs.map(() => ({ exists: true, data: () => ({ ...catalog(MediaType.TV, 60, "Drama"), trackedBy: [] }) })),
    batch: () => ({ set: (_ref: unknown, data: unknown) => written.push(data), commit: async () => {} }),
  } as unknown as FirebaseFirestore.Firestore;
  const match: ImportMatch = { tmdbId: 1399, mediaType: MediaType.TV, status: WatchStatus.WATCHING };

  await ensureCatalog(db, "u", "key", [match, { ...match }]);

  assert.equal(written.length, 1);
});
