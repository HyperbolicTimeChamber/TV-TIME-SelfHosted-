import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { needsCatalogWrite } from "../src/hooks/syncCatalog/needsCatalogWrite";

const stored = {
  title: "Paper Lanterns",
  posterPath: null,
  voteAverage: 7.612,
  seasons: [{ seasonNumber: 1, episodes: [{ episodeNumber: 1, title: "One" }] }],
  trailers: [{ key: "k" }],
  trailersCheckedAt: 1,
};
const fresh = (over: object = {}) => ({
  ...stored,
  trailersCheckedAt: 2,
  lastSyncedAt: FieldValue.serverTimestamp(),
  ...over,
});

test("a title with only new check times isn't written", () => {
  assert.equal(needsCatalogWrite(stored, fresh()), false);
  // Firestore returns map keys in its own order
  const reordered = [{ episodes: [{ title: "One", episodeNumber: 1 }], seasonNumber: 1 }];
  assert.equal(needsCatalogWrite(stored, fresh({ seasons: reordered })), false);
});

test("anything the app shows still gets written", () => {
  for (const over of [
    { title: "Paper Lantern" },
    { posterPath: "/p.jpg" },
    { voteAverage: 7.7 },
    { seasons: [] },
    { trailers: [{ key: "other" }] },
    { airDates14: [] }, // never stored before
    { refreshedSinceSync: FieldValue.delete() },
    { watchProviders: { DE: {} } },
  ]) {
    assert.equal(needsCatalogWrite(stored, fresh(over)), true, JSON.stringify(over));
  }
  assert.equal(needsCatalogWrite(stored, fresh({ voteAverage: 7.609 })), false); // still shows 7.6
});

test("no trailer: its check time is kept, so it isn't looked up again", () => {
  assert.equal(needsCatalogWrite({ ...stored, trailers: [] }, fresh({ trailers: [] })), true);
});

const realPost = axios.post;
afterEach(() => {
  axios.post = realPost;
  delete process.env.MIXPANEL_TOKEN;
});

test("a stamped tracking write reports nothing to Mixpanel; an unstamped one is still handled", async () => {
  process.env.MIXPANEL_TOKEN = "test";
  let posts = 0;
  axios.post = (async () => {
    posts++;
    return { data: 1 };
  }) as typeof axios.post;
  const { trackingSyncStamp } = await import("../src/cloudFunctions/trackingSyncStamp");
  const updates: unknown[] = [];
  const snap = (data?: object) => ({
    exists: !!data,
    data: () => data,
    updateTime: Timestamp.now(),
    ref: { update: async (d: unknown) => void updates.push(d) },
  });
  const run = (before?: object, after?: object) =>
    trackingSyncStamp.run({ data: { before: snap(before), after: snap(after) }, params: { uid: "u", showId: "tv_1" } } as never);
  await run({ updatedAt: Timestamp.fromMillis(1) }, { updatedAt: Timestamp.fromMillis(2) });
  await run(undefined, { updatedAt: Timestamp.fromMillis(2) });
  assert.equal(posts, 0);
  assert.equal(updates.length, 0);
  await run({ updatedAt: Timestamp.fromMillis(1) }, { updatedAt: Timestamp.fromMillis(1), plays: 3 });
  assert.equal(updates.length, 1);
  assert.equal(posts, 1);
});
