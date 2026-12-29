import { test } from "node:test";
import assert from "node:assert/strict";
import * as firestore from "firebase-admin/firestore";
import { removeShow } from "../src/cloudFunctions/removeShow";

test("removing a film leaves the upcoming episodes of the show with the same TMDB number", async (t) => {
  const deleted: string[] = [];
  const upcoming = [{ ref: { path: "users/u/upcoming/tv_1399_S01E01" } }];
  const db = {
    collection: () => ({ where: () => ({ get: async () => ({ size: upcoming.length, docs: upcoming }) }) }),
    doc: (path: string) => ({ path, get: async () => ({ data: () => undefined }) }),
    batch: () => ({ delete: (ref: { path: string }) => deleted.push(ref.path), commit: async () => {} }),
    // trackedBy: someone else still tracks the film
    runTransaction: async () => 1,
  };
  t.mock.method(firestore, "getFirestore", () => db);
  const remove = (mediaType: string) =>
    removeShow.run({ auth: { uid: "u" }, data: { tmdbId: 1399, mediaType } } as never);

  await remove("movie");
  assert.deepEqual(deleted, []);
  await remove("tv");
  assert.deepEqual(deleted, ["users/u/upcoming/tv_1399_S01E01"]);
});
