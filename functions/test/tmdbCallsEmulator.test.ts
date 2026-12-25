/**
 * The real addShow, titleExtras and syncCatalog on the Firestore emulator, with TMDB faked and counted:
 *   firebase emulators:exec --only firestore --project test-project "npm --prefix functions test"
 * Skipped without the emulator. Made-up titles only
 */
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { MediaType } from "../src/shared/enums";

const skip = !process.env.FIRESTORE_EMULATOR_HOST;
const real = axios.get;
let calls: string[] = [];
const parts: Record<string, unknown> = {
  credits: { cast: [{ id: 1, name: "Ada Lead", character: "Mo", profile_path: null, order: 0 }], crew: [] },
  aggregate_credits: { cast: [{ id: 1, name: "Ada Lead", profile_path: null, total_episode_count: 9, roles: [] }] },
  "watch/providers": { results: { DE: { flatrate: [{ provider_id: 8, provider_name: "Streamly", logo_path: "/s.png", display_priority: 1 }] } } },
  release_dates: { results: [{ iso_3166_1: "DE", release_dates: [{ release_date: "2026-05-01T00:00:00.000Z", type: 3 }] }] },
  videos: { results: [{ key: "trailertrai", name: "Trailer", site: "YouTube", type: "Trailer", iso_639_1: "en" }] },
};
beforeEach(() => {
  calls = [];
  axios.get = (async (url: string, config?: { params?: Record<string, string> }) => {
    if (!url.includes("themoviedb")) throw new Error(`unexpected ${url}`);
    const append = (config?.params?.append_to_response ?? "").split(",");
    calls.push(new URL(url).pathname);
    if (url.includes("/season/"))
      return { data: { season_number: 1, air_date: "2020-01-01", episodes: [{ episode_number: 1, name: "One", air_date: "2020-01-01", runtime: 30, still_path: null }] } };
    return {
      data: {
        title: "Paper Lanterns", name: "Paper Lanterns", overview: "", poster_path: null, backdrop_path: null, vote_average: 7,
        status: url.includes("/tv/") ? "Ended" : "Released", release_date: "2026-04-01", first_air_date: "2020-01-01",
        production_companies: [{ id: 2, name: "Studio", logo_path: "/st.png" }],
        ...(url.includes("/tv/") ? { number_of_episodes: 1, seasons: [{ season_number: 1, episode_count: 1, air_date: "2020-01-01" }] } : {}),
        ...Object.fromEntries(append.filter((a) => parts[a]).map((a) => [a, parts[a]])),
      },
    };
  }) as typeof axios.get;
});
afterEach(() => {
  axios.get = real;
});

const tmdb = () => calls.splice(0).length;
let id = Date.now() % 1_000_000;
async function setup() {
  if (getApps().length === 0) initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? "test-project" });
  const db = getFirestore();
  await db.doc("config/app").set({ tmdbApiKey: "fake" }, { merge: true });
  const { addShow } = await import("../src/cloudFunctions/addShow");
  const { titleExtras } = await import("../src/cloudFunctions/titleExtras");
  const { syncCatalog } = await import("../src/cloudFunctions/syncCatalog");
  const request = (data: object) => ({ data, auth: { uid: "u1", token: {} }, rawRequest: { headers: {} } }) as never;
  return {
    db,
    add: (tmdbId: number, mediaType: MediaType, region?: string) =>
      addShow.run(request({ tmdbId, mediaType, ...(region ? { region } : {}) })) as unknown as Promise<Record<string, unknown>>,
    open: (tmdbId: number, mediaType: MediaType, region: string) =>
      titleExtras.run(request({ tmdbId, mediaType, region })),
    sync: () => syncCatalog.run({ scheduleTime: new Date().toISOString() } as never),
  };
}

test("add a movie, then open it: one TMDB call, nothing left to ask", { skip }, async () => {
  const { db, add, open } = await setup();
  const movie = ++id;
  const answer = await add(movie, MediaType.MOVIE, "DE");
  assert.equal(tmdb(), 1);
  // The app gets it all in the answer
  assert.equal((answer.cast as unknown[]).length, 1);
  assert.deepEqual(answer.localReleases, { DE: "2026-05-01" });
  const page = await open(movie, MediaType.MOVIE, "DE");
  assert.equal(tmdb(), 0);
  assert.equal(page.providers.providers[0].name, "Streamly");
  assert.equal(page.trailers[0].key, "trailertrai");
  assert.equal((await db.doc(`titleCredits/movie_${movie}`).get()).get("cast").length, 1);
  assert.deepEqual((await db.doc(`shows/movie_${movie}`).get()).get("watchRegions"), ["DE"]);
});

test("open first, then add: what the page fetched is kept", { skip }, async () => {
  const { db, add, open } = await setup();
  const movie = ++id;
  await open(movie, MediaType.MOVIE, "DE");
  assert.equal(tmdb(), 1);
  await add(movie, MediaType.MOVIE, "DE");
  assert.equal(tmdb(), 1);
  await open(movie, MediaType.MOVIE, "DE");
  assert.equal(tmdb(), 0);
  assert.equal((await db.doc(`titleExtras/movie_${movie}`).get()).exists, false);
  // Someone in another country: one call for that country's part
  await open(movie, MediaType.MOVIE, "FR");
  assert.equal(tmdb(), 1);
  const doc = (await db.doc(`shows/movie_${movie}`).get()).data()!;
  assert.deepEqual(Object.keys(doc.watchProviders).sort(), ["DE", "FR"]);
  assert.deepEqual(doc.watchRegions.sort(), ["DE", "FR"]);
});

test("an older app (no country) still adds", { skip }, async () => {
  const { add } = await setup();
  const answer = await add(++id, MediaType.TV);
  assert.equal(answer.title, "Paper Lanterns");
  assert.equal(tmdb(), 2); // details + its season
});

test("weekly sync: one call per title, Where to Watch, release date and trailer updated by it", { skip }, async () => {
  const { db, add, open, sync } = await setup();
  for (const d of (await db.collection("shows").get()).docs) await d.ref.delete();
  for (const d of (await db.collection("titleExtras").get()).docs) await d.ref.delete();
  const [movie, show, loose] = [++id, ++id, ++id];
  await add(movie, MediaType.MOVIE, "DE");
  await add(show, MediaType.TV, "DE");
  await open(loose, MediaType.MOVIE, "DE");
  const stale = { DE: { providers: [], link: null, updatedAt: 1 } };
  await db.doc(`shows/movie_${movie}`).update({ watchProviders: stale, localReleases: { DE: null }, trailers: [] });
  await db.doc(`shows/tv_${show}`).update({ watchProviders: stale });
  await db.doc(`titleExtras/movie_${loose}`).update({ watchProviders: stale });
  calls = [];
  await sync();
  assert.deepEqual(calls.sort(), [`/3/movie/${movie}`, `/3/movie/${loose}`, `/3/tv/${show}`].sort());
  const m = (await db.doc(`shows/movie_${movie}`).get()).data()!;
  assert.equal(m.watchProviders.DE.providers[0].name, "Streamly");
  assert.equal(m.localReleases.DE, "2026-05-01");
  assert.equal(m.trailers.length, 1);
  assert.equal(m.trackedBy.length, 1);
  assert.equal((await db.doc(`shows/tv_${show}`).get()).get("watchProviders").DE.providers.length, 1);
  assert.equal((await db.doc(`titleExtras/movie_${loose}`).get()).get("watchProviders").DE.providers.length, 1);
});

test("a second weekly sync with nothing new leaves the catalog docs alone", { skip }, async () => {
  const { db, add, sync } = await setup();
  const movie = ++id;
  await add(movie, MediaType.MOVIE, "DE");
  const ref = db.doc(`shows/movie_${movie}`);
  await sync();
  const first = (await ref.get()).updateTime!;
  await sync();
  assert.ok((await ref.get()).updateTime!.isEqual(first));
  await ref.update({ title: "Old name" });
  await sync();
  assert.equal((await ref.get()).get("title"), "Paper Lanterns");
});

test("rebuilding Upcoming writes only the episodes that changed", { skip }, async () => {
  const { db } = await setup();
  const { rebuildUserUpcoming } = await import("../src/hooks/upcoming/rebuildUpcoming");
  const [show, uid] = [++id, `up${id}`];
  const ep = (episodeNumber: number, title: string) => ({ episodeNumber, title, airDate: "2999-01-0" + episodeNumber, overview: "", runtime: 30, stillPath: null });
  const catalog = (...eps: object[]) =>
    new Map([[`tv_${show}`, { tmdbId: show, mediaType: "tv", title: "Show", posterPath: null, status: "Returning Series", totalEpisodes: eps.length, seasons: [{ seasonNumber: 1, episodes: eps }] }]]) as never;
  await db.doc(`users/${uid}/tracking/tv_${show}`).set({ tmdbId: show, mediaType: "tv", status: "watching", nextEpisode: { season: 1, episode: 1 } });
  const col = db.collection(`users/${uid}/upcoming`);
  const times = async () => new Map((await col.get()).docs.map((d) => [d.id, d.updateTime.toMillis() + "." + d.updateTime.nanoseconds]));
  await rebuildUserUpcoming(db, uid, catalog(ep(1, "A"), ep(2, "B"), ep(3, "C")));
  const before = await times();
  assert.equal(before.size, 3);
  await rebuildUserUpcoming(db, uid, catalog(ep(1, "A"), ep(2, "B"), ep(3, "C")));
  assert.deepEqual(await times(), before);
  // E2 renamed, E3 dropped, E4 new
  await rebuildUserUpcoming(db, uid, catalog(ep(1, "A"), ep(2, "B2"), ep(4, "D")));
  const after = await times();
  assert.deepEqual([...after.keys()], [1, 2, 4].map((n) => `tv_${show}_S01E0${n}`));
  assert.equal(after.get(`tv_${show}_S01E01`), before.get(`tv_${show}_S01E01`));
  assert.equal((await col.doc(`tv_${show}_S01E02`).get()).get("episodeTitle"), "B2");
});
