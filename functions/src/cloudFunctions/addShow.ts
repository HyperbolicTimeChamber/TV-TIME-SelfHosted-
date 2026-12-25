import { HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { fetchShowFromTMDB, CatalogShow } from "../hooks/tmdb";
import { addToTrackedBy } from "../hooks/trackedBy";
import { fetchFacetFields, stampTrackingFacets } from "../hooks/titleFacets";
import { FacetDelta } from "../shared/titleFacets";
import { getTmdbApiKey, invalidateApiKeyCache } from "../hooks/apiKey";
import { addShowToUpcoming } from "../hooks/upcoming";
import { showDocId } from "../shared/docId";
import { airDates14 } from "../shared/airDates";
import {
  MediaType,
  FunctionName,
  Callable,
  COUNTRY_CODE,
  TITLE_EXTRAS_COLLECTION,
} from "../shared/enums";
import {
  creditsRef,
  extrasAppends,
  mergeExtras,
  missingExtras,
  newExtras,
} from "../hooks/titleExtras";
import type { StoredCastMember, TitleExtrasFields } from "../shared/types";
import { requireCaller } from "../hooks/requireCaller";
import { trackedOnCall } from "../hooks/trackedTriggers";

interface AddShowRequest {
  tmdbId: number;
  mediaType: MediaType;
  /** The viewer's country: its Where to Watch is fetched with the title (absent from older apps) */
  region?: string;
}

export const addShow = trackedOnCall(
  FunctionName.ADD_SHOW,
  {
    maxInstances: 5,
    timeoutSeconds: 120,
    memory: "256MiB",
  },
  async (request): Promise<CatalogShow & { facetDelta?: FacetDelta }> => {
    const uid = await requireCaller(request, Callable.ADD_SHOW);
    if (request.data?.warmup) return {} as CatalogShow;

    const { tmdbId, mediaType, region } = request.data as AddShowRequest;
    if (typeof tmdbId !== "number" || tmdbId <= 0 || !mediaType) {
      throw new HttpsError("invalid-argument", "tmdbId and mediaType required");
    }

    const db = getFirestore();
    const showId = showDocId(tmdbId, mediaType);
    const showRef = db.doc(`shows/${showId}`);

    // Fast path: if catalog doc already exists, just add to trackedBy
    const existingDoc = await showRef.get();
    if (existingDoc.exists) {
      const catalog = existingDoc.data() as CatalogShow;
      // Written before keywords / countries / studios were stored: fetch them once (one TMDB
      // request) for every tracker
      if (!("keywords" in catalog) || !("countries" in catalog) || !("studios" in catalog)) {
        try {
          const fields = await fetchFacetFields(await getTmdbApiKey(), tmdbId, mediaType);
          Object.assign(catalog, fields);
          await showRef.update(fields);
        } catch (err) {
          console.warn(`[addShow] facets for ${showId} failed:`, (err as Error).message);
        }
      }
      const [, facetDelta] = await Promise.all([
        addToTrackedBy(showId, uid),
        stampTrackingFacets(db, uid, showId, catalog),
      ]);

      // Update upcoming subcollection (fire-and-forget)
      if (mediaType === MediaType.TV) {
        addShowToUpcoming(db, uid, tmdbId, MediaType.TV).catch((err) =>
          console.error("[addShow] upcoming update failed:", err),
        );
      }

      // What the user's filter choices gained — the client patches its copy (no re-read)
      return facetDelta ? { ...catalog, facetDelta } : catalog;
    }

    // Slow path: fetch from TMDB and create catalog doc
    const apiKey = await getTmdbApiKey();
    let showData: CatalogShow;
    // Its page's extras come along: the ones stored when someone opened it untracked are kept, the rest
    // ride on this request — the info page then finds everything here
    const looseRef = db.collection(TITLE_EXTRAS_COLLECTION).doc(showId);
    const loose = await looseRef
      .get()
      .then((d) => (d.data() ?? null) as TitleExtrasFields | null)
      .catch(() => null);
    let extras: TitleExtrasFields = loose ?? {};
    let fullCast: StoredCastMember[] | undefined;
    const viewer = typeof region === "string" && COUNTRY_CODE.test(region) ? region : null;
    const missing = viewer ? missingExtras(extras, mediaType, viewer) : null;
    try {
      showData = await fetchShowFromTMDB(apiKey, tmdbId, mediaType, {
        append: missing ? extrasAppends(mediaType, missing) : [],
        onDetails: (bundle) => {
          if (!missing || !viewer) return;
          const added = newExtras(bundle, missing, mediaType, viewer);
          fullCast = added.fullCast;
          extras = {
            ...mergeExtras(extras, added.fields),
            watchRegions: [...new Set([...(extras.watchRegions ?? []), viewer])],
          };
        },
      });
      // The title's own fields win (its trailers are as fresh)
      showData = { ...extras, ...showData };
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401) {
        invalidateApiKeyCache();
        throw new HttpsError("failed-precondition", "TMDB API key is invalid");
      }
      if (status === 404) {
        throw new HttpsError("not-found", "Show not found on TMDB");
      }
      throw new HttpsError(
        "unavailable",
        "Failed to fetch show data from TMDB",
      );
    }

    // Atomically check-then-create (handles race if two users add simultaneously)
    let created = false;
    await db.runTransaction(async (tx) => {
      created = false;
      const showDoc = await tx.get(showRef);

      if (showDoc.exists) {
        return; // another call created it first
      }

      tx.set(showRef, {
        ...showData,
        airDates14: airDates14(showData),
        trackedBy: [uid],
        trackedByCount: 1,
        lastSyncedAt: FieldValue.serverTimestamp(),
      });
      if (fullCast) tx.set(creditsRef(db, showId), { cast: fullCast, updatedAt: Date.now() });
      if (loose) tx.delete(looseRef);
      created = true;
    });

    // Only need addToTrackedBy if we lost the race (another call created the doc)
    const [, facetDelta] = await Promise.all([
      created ? null : addToTrackedBy(showId, uid),
      stampTrackingFacets(db, uid, showId, showData),
    ]);

    // Update upcoming subcollection (fire-and-forget, don't block response)
    if (mediaType === MediaType.TV) {
      addShowToUpcoming(db, uid, tmdbId).catch((err) =>
        console.error("[addShow] upcoming update failed:", err),
      );
    }

    return facetDelta ? { ...showData, facetDelta } : showData;
  },
);
