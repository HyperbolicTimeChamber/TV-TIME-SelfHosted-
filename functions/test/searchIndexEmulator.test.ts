/**
 * Title search with its index on the Firestore emulator, TMDB faked and counted (see tmdbCallsEmulator.test.ts).
 * Skipped without the emulator. Made-up titles and people only
 */
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { SEARCH_INDEX_COLLECTION, SearchScope } from "../src/shared/enums";

const skip = !process.env.FIRESTORE_EMULATOR_HOST;
const real = axios.get;
let calls: string[] = [];
const film = (id: number, title: string, popularity = 1) => ({ id, title, media_type: "movie", release_date: "2020-01-01", popularity, adult: false });
const LANTERNS = film(1, "Paper Lanterns", 9);
const RIVER = film(2, "River Glass", 5);
const TAGGED = film(3, "Clockwork Tide", 4);
const STUDIO = film(4, "Moon Kitchen", 8);
const pageOf = (results: object[]) => ({ page: 1, results, total_pages: 1, total_results: results.length });

function answer(path: string, params: Record<string, string>): unknown {
  const q = String(params.query ?? "").toLowerCase();
  if (path.startsWith("/search/multi")) {
    return pageOf([LANTERNS, RIVER].filter((t) => q && q.split(/\s+/).every((w) => t.title.toLowerCase().includes(w))));
  }
  if (path === "/search/person") return { results: q.includes("quill") ? [{ id: 77, name: "Mara Quill" }] : [] };
  if (path === "/person/77/combined_credits") {
    return { cast: [{ ...RIVER, character: "Mo", credit_id: "c", order: 1 }], crew: [{ ...LANTERNS, job: "Director", department: "Directing" }] };
  }
  if (path === "/search/keyword") return { results: q === "tidepunk" ? [{ id: 5, name: "tidepunk" }] : [] };
  if (path.startsWith("/discover/")) return pageOf(path.endsWith("movie") ? [params.with_keywords ? TAGGED : STUDIO] : []);
  if (path.startsWith("/search/")) return pageOf([]);
  if (path.startsWith("/movie/")) return {};
  throw new Error(`unexpected ${path}`);
}

beforeEach(async () => {
  calls = [];
  axios.get = (async (url: string, config?: { params?: Record<string, string> }) => {
    const path = new URL(url).pathname.replace(/^\/3/, "");
    calls.push(path);
    return { data: answer(path, config?.params ?? {}) };
  }) as typeof axios.get;
  if (skip) return;
  if (getApps().length === 0) initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? "test-project" });
  await getFirestore().doc("config/app").set({ tmdbApiKey: "fake" }, { merge: true });
  for (const d of (await getFirestore().collection(SEARCH_INDEX_COLLECTION).get()).docs) await d.ref.delete();
});
afterEach(() => {
  axios.get = real;
});

const search = async (query: string, scope = SearchScope.ALL) => {
  calls = [];
  const { fetchSearchBatch } = await import("../src/hooks/searchTitles");
  const res = await fetchSearchBatch(scope, query, 1);
  return res.results.map((r) => r.id);
};
const personCalls = () => calls.filter((c) => c.includes("person"));

test("a title + person answer is found again in any word order, without TMDB", { skip }, async () => {
  assert.deepEqual(await search("lanterns mara quill"), [1]);
  assert.ok(personCalls().length > 1);
  assert.deepEqual(await search("quill mara lanterns"), [1]);
  assert.deepEqual(calls, []);
});

test("someone found once is known to every later search naming them", { skip }, async () => {
  await search("paper quill");
  // Another title, their full name this time: who they are and what they made is filed
  assert.deepEqual(await search("river mara quill"), [2]);
  assert.deepEqual(personCalls(), []);
  const filed = (await getFirestore().doc(`${SEARCH_INDEX_COLLECTION}/person_mara_quill`).get()).get("response");
  assert.deepEqual(filed.titles.map((t: { id: number }) => t.id), [1, 2]);
  assert.equal("job" in filed.titles[0] || "character" in filed.titles[1], false);
});

test("a filed person who made no such title doesn't hide the usual lookup", { skip }, async () => {
  await search("glass quill");
  assert.deepEqual(await search("nothing quill"), []);
});

test("keyword titles are filed, the title matches stay fresh", { skip }, async () => {
  assert.deepEqual(await search("tidepunk"), [3]);
  const first = calls.length;
  assert.deepEqual(await search("tidepunk!"), [3]);
  assert.deepEqual(calls, ["/search/multi"]);
  assert.ok(first > 1);
});

test("a studio's catalogue is filed for a day", { skip }, async () => {
  assert.deepEqual(await search("pixar"), [4]);
  assert.deepEqual(await search("pixar!"), [4]);
  assert.deepEqual(calls, []);
  const doc = await getFirestore().doc(`${SEARCH_INDEX_COLLECTION}/all_pixar`).get();
  const hours = ((doc.get("expireAt") as Timestamp).toMillis() - Date.now()) / 3_600_000;
  assert.ok(hours > 23 && hours <= 24);
  // Out of date: looked up again
  await doc.ref.update({ expireAt: Timestamp.fromMillis(Date.now() - 1) });
  await search("pixar?");
  assert.ok(calls.length > 1);
});

test("a plain title search files nothing", { skip }, async () => {
  assert.deepEqual(await search("lanterns"), [1]);
  assert.equal((await getFirestore().collection(SEARCH_INDEX_COLLECTION).get()).size, 0);
});
