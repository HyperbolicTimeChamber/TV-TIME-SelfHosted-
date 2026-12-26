import { test } from "node:test";
import assert from "node:assert/strict";
import { readHistory } from "../src/hooks/exportAccountData/readHistory";

/** watchedMovies as they are stored: the app names a doc by number, older imports "movie_{number}" */
const stored = [
  { id: "550", tmdbId: 550, watchCount: 2 },
  { id: "movie_550", tmdbId: 550, watchCount: 1 },
  { id: "movie_13", tmdbId: 13, watchCount: 1 },
  { id: "99", tmdbId: 99, watchCount: 1 },
];
const snap = (rows: typeof stored) => ({
  docs: rows.map((r) => ({ id: r.id, exists: true, data: () => r })),
});
const db = {
  collection: () => ({
    doc: (id: string) => ({ id }),
    where: (field: "tmdbId", _op: string, values: unknown[]) => ({
      get: async () => snap(stored.filter((r) => values.includes(r[field]))),
    }),
  }),
  getAll: async (...refs: { id: string }[]) =>
    refs.map(({ id }) => ({ id, exists: stored.some((r) => r.id === id), data: () => stored.find((r) => r.id === id) })),
} as unknown as FirebaseFirestore.Firestore;

test("a partial export carries movies marked in the app as well as imported ones", async () => {
  const { movies } = await readHistory(db, "u", false, [], [550, 13], async () => {});
  // Older-style docs first: a restore keeps the last per film, so the app's own record wins
  assert.deepEqual(
    movies.map((d) => d.id),
    ["movie_550", "movie_13", "550"],
  );
});
