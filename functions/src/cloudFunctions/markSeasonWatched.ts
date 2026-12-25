import { HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { historyOnWatch } from "../shared/history";
import { episodeDocId, isTitleRef, showDocId } from "../shared/docId";
import {
  WatchStatus,
  MediaType,
  FunctionName,
  Callable,
} from "../shared/enums";
import { requireCaller } from "../hooks/requireCaller";
import { MarkSeasonRequest } from "../shared/types";
import { MAX_END_OFFSET_MS, staggerFinishTimes } from "../shared/stagger";
import { trackedOnCall } from "../hooks/trackedTriggers";
import { stampTracking } from "../shared/trackingSync";

export const markSeasonWatched = trackedOnCall(
  FunctionName.MARK_SEASON_WATCHED,
  {
    maxInstances: 10,
    timeoutSeconds: 30,
    memory: "256MiB",
  },
  async (request) => {
    const uid = await requireCaller(request, Callable.MARK_SEASON_WATCHED);
    if (request.data?.warmup) return { markedCount: 0 };

    const data = request.data as MarkSeasonRequest;
    const {
      tmdbId,
      seasonNumber,
      episodes,
      nextEpisode,
      nextEpisodeName,
      nextEpisodeAirDate,
      isShowComplete,
      skipTracking,
      status,
      incrementRewatch,
      rewatchCount,
      endOffsetMs,
      packed,
    } = data;

    if (
      !isTitleRef(tmdbId, MediaType.TV) ||
      !Number.isInteger(seasonNumber) ||
      seasonNumber <= 0 ||
      !Array.isArray(episodes) ||
      !episodes.length ||
      !episodes.every((ep) => Number.isInteger(ep?.episodeNumber))
    ) {
      throw new HttpsError("invalid-argument", "Missing required fields.");
    }

    if (episodes.length > 100) {
      throw new HttpsError("invalid-argument", "Too many episodes (max 100).");
    }

    const db = getFirestore();
    const userDoc = db.doc(`users/${uid}`);
    const trackingDoc = db.doc(
      `users/${uid}/tracking/${showDocId(tmdbId, MediaType.TV)}`,
    );
    const watchedCol = db.collection(`users/${uid}/watchedEpisodes`);

    // Read all existing episode docs in parallel
    const epRefs = episodes.map((ep) =>
      watchedCol.doc(episodeDocId(tmdbId, seasonNumber, ep.episodeNumber)),
    );
    const existingDocs = await db.getAll(...epRefs);

    const batch = db.batch();
    let totalRuntime = 0;
    const now = Timestamp.now();
    // Each episode gets its own finish time, laid back to back from the end of the run (which
    // is now, unless a later season / chunk of the same catch-up comes after this one)
    const offset =
      typeof endOffsetMs === "number" && endOffsetMs > 0
        ? Math.min(endOffsetMs, MAX_END_OFFSET_MS)
        : 0;
    const order = episodes
      .map((ep, i) => ({ ep, i }))
      .sort((a, b) => a.ep.episodeNumber - b.ep.episodeNumber);
    const finishTimes = staggerFinishTimes(
      order.map(({ ep }) => ep.runtime),
      now.toMillis() - offset,
      packed === true,
    );
    const finishedAt = new Array<Timestamp>(episodes.length);
    order.forEach(({ i }, k) => {
      finishedAt[i] = Timestamp.fromMillis(finishTimes[k]);
    });

    for (let i = 0; i < episodes.length; i++) {
      const ep = episodes[i];
      const ref = epRefs[i];
      const existing = existingDocs[i];
      totalRuntime += ep.runtime || 0;

      if (existing.exists) {
        batch.update(ref, {
          watchCount: FieldValue.increment(1),
          lastWatchedAt: finishedAt[i],
        });
      } else {
        batch.set(ref, {
          tmdbShowId: tmdbId,
          season: seasonNumber,
          episode: ep.episodeNumber,
          episodeTitle: ep.name,
          watchedAt: finishedAt[i],
          lastWatchedAt: finishedAt[i],
          runtime: ep.runtime || 0,
          watchCount: 1,
        });
      }
    }

    batch.set(
      userDoc,
      {
        stats: {
          episodesWatched: FieldValue.increment(episodes.length),
          totalMinutes: FieldValue.increment(totalRuntime),
        },
      },
      { merge: true },
    );

    // Update tracking doc (skipped when the mark shouldn't move the watchlist pointer)
    // If next episode hasn't aired yet, use its airDate as priorityDate
    let effectivePriority = now;
    if (nextEpisode && nextEpisodeAirDate) {
      const airDateMs = new Date(nextEpisodeAirDate).getTime();
      if (airDateMs > now.toMillis()) {
        effectivePriority = Timestamp.fromMillis(airDateMs);
      }
    }

    const trackingUpdate: Record<string, unknown> = {
      lastWatchedAt: now,
      priorityDate: effectivePriority,
      nextEpisode,
      nextEpisodeName: nextEpisodeName ?? null,
      nextEpisodeAirDate: nextEpisodeAirDate ?? null,
    };
    if (isShowComplete) {
      trackingUpdate.status = WatchStatus.COMPLETED;
    }
    if (status && Object.values(WatchStatus).includes(status)) {
      trackingUpdate.status = status;
    }
    // Absolute run number (client derives it from the episode counts) wins over the +1 bump
    if (
      typeof rewatchCount === "number" &&
      Number.isInteger(rewatchCount) &&
      rewatchCount >= 0
    ) {
      trackingUpdate.rewatchCount = rewatchCount;
    } else if (incrementRewatch) {
      trackingUpdate.rewatchCount = FieldValue.increment(1);
    }
    // History counts every mark, even when the pointer stays put
    const lastEp = Math.max(...episodes.map((e) => e.episodeNumber));
    const history = historyOnWatch(totalRuntime, episodes.length, now, {
      season: seasonNumber,
      episode: lastEp,
    });
    batch.set(
      trackingDoc,
      stampTracking(skipTracking ? history : { ...trackingUpdate, ...history }),
      {
        merge: true,
      },
    );

    await batch.commit();

    return { markedCount: episodes.length };
  },
);
