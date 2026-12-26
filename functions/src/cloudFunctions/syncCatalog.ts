import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getTmdbApiKey } from "../hooks/apiKey";
import { rebuildAllUsersUpcoming } from "../hooks/upcoming";
import { fetchCatalogUpdates, batchWriteCatalog, needsCatalogWrite } from "../hooks/syncCatalog";
import { fetchShowFromTMDB, pooled } from "../hooks/tmdb";
import { getAllTrackerUids } from "../hooks/trackedBy";
import { healUserShowRuntimes } from "../hooks/runtimeHeal/healRuntimes";
import { MediaType, ENDED_STATUSES, FunctionName } from "../shared/enums";
import { trackedOnSchedule } from "../hooks/trackedTriggers";
import { movieCatalogFields } from "../hooks/catalogFields";
import { propagateTitleFacets } from "../hooks/titleFacets";
import { sameFacets, titleFacets } from "../shared/titleFacets";
import {
  moveLegacyProviders,
  regionAppends,
  regionUpdates,
  syncLooseProviders,
} from "../hooks/watchProviders";
import { moveLooseExtras, type TmdbTitleBundle } from "../hooks/titleExtras";

/** Its own call so the raw snapshot, the run's largest object, is freed before the later phases */
async function fetchTvUpdates(db: FirebaseFirestore.Firestore, apiKey: string) {
  const showsSnap = await db.collection("shows").where("mediaType", "==", MediaType.TV).get();
  console.log(`Syncing ${showsSnap.size} TV shows`);
  return fetchCatalogUpdates(apiKey, showsSnap);
}

export const syncCatalog = trackedOnSchedule(
  FunctionName.SYNC_CATALOG,
  {
    schedule: "0 3 * * 0", // Every Sunday 3:00 AM UTC
    maxInstances: 1,
    timeoutSeconds: 540,
    memory: "512MiB",
    retryCount: 1,
  },
  async () => {
    const db = getFirestore();
    let apiKey: string;
    try {
      apiKey = await getTmdbApiKey();
    } catch {
      console.error("TMDB API key not configured in config/app");
      return;
    }

    // Phase 0: extras of titles tracked since (titleExtras/ → their catalog doc), before the catalog is
    // read: each title's one request below then covers them
    await moveLegacyProviders(db).catch((err) => console.error("Moving old Where to Watch failed:", err));
    await moveLooseExtras(db).catch((err) => console.error("Moving loose extras failed:", err));

    // Phases 1 + 2: Read all TV shows, fetch updates from TMDB
    const {
      freshCatalogMap,
      pendingWrites,
      removedEpisodeShowIds,
      skippedEnded,
      changedShowIds,
      runtimeFills,
      facetChanges,
    } = await fetchTvUpdates(db, apiKey);
    console.log(`${changedShowIds.length} shows changed`);
    console.log(`Skipped ${skippedEnded} ended/canceled shows`);

    // Phase 3: Batch write catalog updates
    await batchWriteCatalog(db, pendingWrites);

    // Phase 3b: TMDB filled in runtimes → heal trackers' 0-minute watched episodes
    let healedMinutes = 0;
    for (const fill of runtimeFills) {
      const uids = await getAllTrackerUids(fill.showId);
      await pooled(
        uids.map((uid) => async () => {
          healedMinutes += await healUserShowRuntimes(db, uid, fill.tmdbId, fill.runtimes).catch(
            (err) => {
              console.error(`Runtime heal failed for ${uid} / ${fill.showId}:`, err);
              return 0;
            },
          );
        }),
        5,
      );
    }
    if (runtimeFills.length > 0) {
      console.log(`Runtimes filled for ${runtimeFills.length} shows; ${healedMinutes} min healed`);
    }

    // Reactivation of caught-up/completed users happens per user in Phase 6
    // (rebuildUserUpcoming → reconcileTracking).

    // Phase 4b: Sync movie metadata (credits, genres, poster, Where to Watch, release dates…)
    const moviesSnap = await db
      .collection("shows")
      .where("mediaType", "==", MediaType.MOVIE)
      .get();
    if (moviesSnap.size > 0) {
      console.log(`Syncing ${moviesSnap.size} movies`);
      let moviesWritten = 0;
      const movieTasks = moviesSnap.docs.map((movieDoc) => async () => {
        const oldData = movieDoc.data();
        try {
          let bundle: TmdbTitleBundle = {};
          const fresh = await fetchShowFromTMDB(apiKey, oldData.tmdbId, MediaType.MOVIE, {
            append: regionAppends(oldData, MediaType.MOVIE),
            onDetails: (d) => {
              bundle = d;
            },
          });
          const fields = { ...movieCatalogFields(fresh), ...regionUpdates(oldData, bundle) };
          if (needsCatalogWrite(oldData, fields)) {
            await movieDoc.ref.set(fields, { merge: true });
            moviesWritten++;
          }
          if (!sameFacets(oldData, titleFacets(fresh))) {
            facetChanges.push({ showId: movieDoc.id, old: oldData, fresh: titleFacets(fresh) });
          }
        } catch (err) {
          console.error(
            `Failed to sync movie ${oldData.tmdbId} (${oldData.title}):`,
            err,
          );
        }
      });
      await pooled(movieTasks, 5);
      console.log(`Movie sync complete: ${moviesWritten} of ${moviesSnap.size} movies changed`);
    }

    // Phase 4c: Genres / keywords that changed (TV + movies) → every tracker's tracking doc and
    // filter-choice counts (users/{uid}/facets) follow, by the same diff addShow uses
    let facetTrackers = 0;
    await pooled(
      facetChanges.map((c) => async () => {
        facetTrackers += await propagateTitleFacets(db, c.showId, c.old, c.fresh).catch((err) => {
          console.error(`Facet propagation failed for ${c.showId}:`, err);
          return 0;
        });
      }),
      5,
    );
    if (facetChanges.length > 0) {
      console.log(`Genres / keywords changed on ${facetChanges.length} titles; ${facetTrackers} trackers updated`);
    }

    // Phase 4d: Where to Watch of titles nobody tracks (tracked ones got theirs above)
    await syncLooseProviders(db, apiKey).catch((err) =>
      console.error("Where to Watch sync failed:", err),
    );

    // Phase 5: Build active shows index
    const activeShowIds: string[] = [];
    for (const [id, catalog] of freshCatalogMap) {
      if (!ENDED_STATUSES.includes(catalog.status)) {
        activeShowIds.push(id);
      }
    }
    await db.doc("config/activeShows").set({ ids: activeShowIds });
    console.log(`Active shows index: ${activeShowIds.length} shows`);

    // Phase 6: Rebuild upcoming
    console.log("Rebuilding upcoming episodes...");
    await rebuildAllUsersUpcoming(db, freshCatalogMap, new Set(removedEpisodeShowIds));

    // Phase 7: Write sync timestamp + what changed. Clients whose cache stamp equals
    // previousCatalogSync re-read only changedShowIds (0 reads for unchanged shows);
    // clients further behind re-read all their airing shows once.
    const prevConfig = await db.doc("config/app").get();
    await db.doc("config/app").set(
      {
        previousCatalogSync: prevConfig.data()?.lastCatalogSync ?? null,
        lastCatalogSync: FieldValue.serverTimestamp(),
        changedShowIds,
      },
      { merge: true },
    );

    console.log("Catalog sync complete");
  },
);
