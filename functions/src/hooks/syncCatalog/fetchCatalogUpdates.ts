import { FieldValue } from "firebase-admin/firestore";
import {
  fetchShowFromTMDB,
  fetchShowDetails,
  pooled,
  premiereDate,
  CatalogShow,
} from "../tmdb";
import { MediaType, ENDED_STATUSES } from "../../shared/enums";
import { hasCatalogChanged } from "./hasCatalogChanged";
import { needsCatalogWrite } from "./needsCatalogWrite";
import { filledRuntimes } from "../runtimeHeal/healRuntimes";
import { tvCatalogFields } from "../catalogFields";
import { facetFields } from "../titleFacets";
import { regionAppends, regionUpdates } from "../watchProviders";
import {
  creditsRef,
  creditUpdates,
  trailerFields,
  trailersMissing,
  type TmdbTitleBundle,
} from "../titleExtras";
import { isFullWeek, weeklySeasons } from "./weeklySeasons";
import type { TitleExtrasFields } from "../../shared/types";
import { sameFacets, titleFacets, TitleFacets } from "../../shared/titleFacets";

export interface FetchResult {
  freshCatalogMap: Map<string, CatalogShow>;
  pendingWrites: Array<{
    ref: FirebaseFirestore.DocumentReference;

    data: Record<string, any>;
  }>;
  /** Show doc ids that lost episodes this sync — only their watched docs get the orphan scan */
  removedEpisodeShowIds: string[];
  skippedEnded: number;
  /** Show doc ids whose displayed data changed this sync */
  changedShowIds: string[];
  /** Shows where TMDB filled in episode runtimes it didn't have (users' 0-minute watches heal) */
  runtimeFills: Array<{ showId: string; tmdbId: number; runtimes: Map<string, number> }>;
  /** Shows whose facets (genres / keywords / countries / studios) changed — trackers' tracking
   *  docs + facet counts follow */
  facetChanges: FacetChange[];
}

export interface FacetChange {
  showId: string;
  old: Partial<TitleFacets>;
  fresh: TitleFacets;
}

export async function fetchCatalogUpdates(
  apiKey: string,
  showsSnap: FirebaseFirestore.QuerySnapshot,
): Promise<FetchResult> {
  const facetChanges: FacetChange[] = [];
  const freshCatalogMap = new Map<string, CatalogShow>();
  const removedEpisodeShowIds: string[] = [];
  let skippedEnded = 0;
  const changedShowIds: string[] = [];
  const runtimeFills: FetchResult["runtimeFills"] = [];

  const pendingWrites: FetchResult["pendingWrites"] = [];

  const syncTasks = showsSnap.docs.map((showDoc) => async () => {
    const oldData = showDoc.data() as CatalogShow &
      TitleExtrasFields & {
        trackedBy: string[];
        trackedByCount: number;
      };
    const regions = regionAppends(oldData, MediaType.TV);
    // Cast stored → checked when the show changes; it rides on the show's one request
    const castStored = oldData.castTotal !== undefined;
    /** The stored cast / studios where TMDB's differ; the full cast goes to its own doc here */
    const changedCredits = async (bundle: TmdbTitleBundle) => {
      const { fields, fullCast } = creditUpdates(oldData, bundle, MediaType.TV);
      if (fullCast) {
        await creditsRef(showDoc.ref.firestore, showDoc.id).set({ cast: fullCast, updatedAt: Date.now() });
      }
      return fields;
    };

    // Skipped (ended) shows aren't re-fetched: fill a missing premiere date from the
    // seasons already stored (no extra TMDB call)
    const healPremiere = () => {
      // refreshShow updated this ended show mid-week (missing-data heal) → announce + clear
      if (oldData.refreshedSinceSync) {
        pendingWrites.push({ ref: showDoc.ref, data: { refreshedSinceSync: FieldValue.delete() } });
        changedShowIds.push(showDoc.id);
      }
      if (oldData.firstAirDate) return;
      const firstAirDate = premiereDate(null, oldData.seasons);
      if (!firstAirDate) return;
      pendingWrites.push({ ref: showDoc.ref, data: { firstAirDate } });
      if (!oldData.refreshedSinceSync) changedShowIds.push(showDoc.id);
    };

    // Ended/canceled: one light request (a full fetch asks for the seasons too) — the status, and what's
    // stored or missing on the show with it: Where to Watch, trailers, facets
    if (ENDED_STATUSES.includes(oldData.status)) {
      const needsFacets = !(
        "keywords" in oldData && "countries" in oldData && "studios" in oldData
      );
      const needsTrailers = trailersMissing(oldData);
      const needsCredits = castStored && !!oldData.refreshedSinceSync;
      try {
        const details = await fetchShowDetails(apiKey, oldData.tmdbId, [
          ...regions,
          ...(needsFacets ? ["keywords"] : []),
          ...(needsTrailers ? ["videos"] : []),
          ...(needsCredits ? ["aggregate_credits"] : []),
        ]);
        const freshStatus = details.status ?? "Unknown";
        if (ENDED_STATUSES.includes(freshStatus)) {
          freshCatalogMap.set(showDoc.id, oldData);
          skippedEnded++;
          healPremiere();
          const facets = needsFacets ? facetFields(details) : null;
          const data = {
            ...regionUpdates(oldData, details),
            ...(needsTrailers
              ? trailerFields(details.videos?.results, MediaType.TV, details.original_language)
              : {}),
            ...(needsCredits ? await changedCredits(details) : {}),
            ...facets,
          };
          if (Object.keys(data).length > 0) pendingWrites.push({ ref: showDoc.ref, data });
          if (facets) {
            facetChanges.push({
              showId: showDoc.id,
              old: oldData,
              fresh: titleFacets({ ...oldData, ...facets }),
            });
          }
          return;
        }
        console.log(
          `Show revived: ${oldData.title} (${oldData.status} → ${freshStatus})`,
        );
      } catch {
        // Next sync retries
        freshCatalogMap.set(showDoc.id, oldData);
        skippedEnded++;
        healPremiere();
        return;
      }
    }

    try {
      let bundle: TmdbTitleBundle = {};
      const freshData = await fetchShowFromTMDB(
        apiKey,
        oldData.tmdbId,
        MediaType.TV,
        {
          tvmazeId: oldData.tvmazeId,
          ...(isFullWeek(oldData.tmdbId)
            ? {}
            : {
                reuseSeasons: oldData.seasons ?? [],
                refetchSeasons: weeklySeasons(oldData.seasons),
              }),
          append: [...regions, ...(castStored ? ["aggregate_credits"] : [])],
          onDetails: (d) => {
            bundle = d;
          },
        },
      );

      const oldEpCount = oldData.totalEpisodes ?? 0;
      const newEpCount = freshData.totalEpisodes ?? 0;
      if (newEpCount < oldEpCount) removedEpisodeShowIds.push(showDoc.id);
      // refreshShow wrote fresh seasons mid-week (old vs fresh looks equal now) → still changed
      const changed = !!oldData.refreshedSinceSync || hasCatalogChanged(oldData, freshData);
      if (changed) changedShowIds.push(showDoc.id);
      if (!sameFacets(oldData, titleFacets(freshData))) {
        facetChanges.push({ showId: showDoc.id, old: oldData, fresh: titleFacets(freshData) });
      }
      const filled = filledRuntimes(oldData, freshData);
      if (filled.size > 0) {
        runtimeFills.push({ showId: showDoc.id, tmdbId: oldData.tmdbId, runtimes: filled });
      }

      const data = {
        ...tvCatalogFields(freshData),
        ...regionUpdates(oldData, bundle),
        ...(changed && castStored ? await changedCredits(bundle) : {}),
        // refreshShow's change already reached the doc — this sync announces it to clients
        ...(oldData.refreshedSinceSync ? { refreshedSinceSync: FieldValue.delete() } : {}),
      };
      if (needsCatalogWrite({ ...oldData }, data)) pendingWrites.push({ ref: showDoc.ref, data });

      freshCatalogMap.set(showDoc.id, freshData);

      if (newEpCount > oldEpCount) {
        console.log(
          `New content for ${freshData.title}: ${oldEpCount} → ${newEpCount} episodes`,
        );
      }
    } catch (err) {
      freshCatalogMap.set(showDoc.id, oldData);
      console.error(
        `Failed to sync show ${oldData.tmdbId} (${oldData.title}):`,
        err,
      );
    }
  });

  // Fetch from TMDB in batches of 50 (rate-limited, 5 concurrent)
  for (let i = 0; i < syncTasks.length; i += 50) {
    const chunk = syncTasks.slice(i, i + 50);
    await pooled(chunk, 5);

    if (i + 50 < syncTasks.length) {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  return {
    freshCatalogMap,
    pendingWrites,
    runtimeFills,
    removedEpisodeShowIds,
    skippedEnded,
    changedShowIds,
    facetChanges,
  };
}
