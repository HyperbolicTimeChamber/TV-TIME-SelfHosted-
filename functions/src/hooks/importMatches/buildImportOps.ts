import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { titleFacets } from "../../shared/titleFacets";
import { CatalogShow } from "../tmdb";
import { showDocId } from "../../shared/docId";
import { MediaType, WatchStatus } from "../../shared/enums";
import { ImportMatch, ImportStats } from "../../shared/types";
import { lookupEpisode } from "./lookupEpisode";
import { isUnfinishedCompleted } from "../completedStatus";
import { DocWrite } from "../batchWrites";

const STATUSES = Object.values(WatchStatus) as string[];
const MAX_WATCH_COUNT = 1000;

/** A restored count: a whole number from 1 to MAX_WATCH_COUNT, 1 when absent or nonsense */
function watchCountOf(value: unknown): number {
  return Number.isInteger(value) && (value as number) >= 1
    ? Math.min(value as number, MAX_WATCH_COUNT)
    : 1;
}

function validEpisodeRef(
  ref: unknown,
): ref is { season: number; episode: number } {
  const r = ref as { season?: unknown; episode?: unknown } | null;
  return (
    Number.isInteger(r?.season) &&
    Number.isInteger(r?.episode) &&
    (r!.season as number) >= 0 &&
    (r!.episode as number) >= 0
  );
}

/** The years a Firestore Timestamp holds: 0001 to 9999 */
const MIN_DATE_MS = -62135596800000;
const MAX_DATE_MS = 253402300799999;

/** A watch time from the file (ms); -Infinity when missing, unreadable or one Timestamp would refuse */
function watchMs(value: unknown): number {
  const ms = new Date((value as string) || NaN).getTime();
  return ms >= MIN_DATE_MS && ms <= MAX_DATE_MS ? ms : -Infinity;
}

const timestampOr = (ms: number, fallback: Timestamp): Timestamp =>
  ms === -Infinity ? fallback : Timestamp.fromMillis(ms);

interface BuildResult {
  /** Tracking docs — set(), a re-sync rewrites them */
  writes: DocWrite[];
  /** watchedEpisodes / watchedMovies — create() only, docs already there are kept */
  history: DocWrite[];
  /** showsImported only; history counts come from what history actually created */
  stats: ImportStats;
}

export function buildImportOps(
  db: FirebaseFirestore.Firestore,
  uid: string,
  matches: ImportMatch[],
  catalogMap: Map<string, CatalogShow>,
  existingTrackingIds: Set<string>,
  /** watchedMovies docs still named "movie_{tmdbId}" (earlier imports) */
  olderMovieDocs: ReadonlySet<string> = new Set(),
): BuildResult {
  const writes: DocWrite[] = [];
  const history: DocWrite[] = [];
  const stats: ImportStats = {
    showsImported: 0,
    moviesImported: 0,
    episodesImported: 0,
    minutesImported: 0,
  };

  for (const match of matches) {
    let status = STATUSES.includes(match.status)
      ? match.status
      : WatchStatus.WATCHING;
    const rewatchCount = Number.isInteger(match.rewatchCount)
      ? Math.max(0, Math.min(match.rewatchCount!, MAX_WATCH_COUNT))
      : 0;
    const showId = showDocId(match.tmdbId, match.mediaType);
    const now = Timestamp.now();
    const catalog = catalogMap.get(showId);
    // Season and episode become a doc id: an entry that isn't two whole numbers is left out
    const tvEps =
      match.mediaType === MediaType.TV && Array.isArray(match.watchedEpisodes)
        ? match.watchedEpisodes.filter(validEpisodeRef)
        : [];
    // Each file date is parsed, and each episode looked up, once
    const times = tvEps.map((ep) => watchMs(ep.watchedAt));
    const infos = tvEps.map((ep) => lookupEpisode(catalogMap, showId, ep.season, ep.episode));

    // Create tracking doc
    {
      const trackingRef = db.doc(`users/${uid}/tracking/${showId}`);

      let nextEpisode: { season: number; episode: number } | null = null;
      let nextEpisodeName: string | null = null;
      let nextEpisodeAirDate: string | null = null;
      let lastWatchedAt = now;

      if (tvEps.length) {
        // Furthest into the show (the first of equals)
        let furthest = 0;
        for (let i = 1; i < tvEps.length; i++) {
          if ((tvEps[i].season - tvEps[furthest].season || tvEps[i].episode - tvEps[furthest].episode) > 0) {
            furthest = i;
          }
        }
        const latest = tvEps[furthest];

        nextEpisode = {
          season: latest.season,
          episode: latest.episode + 1,
        };

        // Check if latest episode is last in its season — advance to next season
        if (catalog && catalog.seasons) {
          const currentSeason = catalog.seasons.find(
            (s) => s.seasonNumber === latest.season,
          );
          if (currentSeason && latest.episode >= currentSeason.episodeCount) {
            const nextSeasonNum = latest.season + 1;
            const nextSeason = catalog.seasons.find(
              (s) => s.seasonNumber === nextSeasonNum,
            );
            if (nextSeason) {
              nextEpisode = { season: nextSeasonNum, episode: 1 };
            } else {
              nextEpisode = null;
            }
          }
        }

        // A restored export knows where the user was (rewatch pointer, caught-up) — keep it
        if (match.nextEpisode === null) nextEpisode = null;
        else if (validEpisodeRef(match.nextEpisode)) {
          nextEpisode = {
            season: match.nextEpisode.season,
            episode: match.nextEpisode.episode,
          };
        }

        // Without these the watchlist can't tell when the next episode airs
        if (nextEpisode && catalog?.seasons) {
          const ne = nextEpisode;
          const ep = catalog.seasons
            .find((s) => s.seasonNumber === ne.season)
            ?.episodes?.find((e) => e.episodeNumber === ne.episode);
          nextEpisodeName = ep?.title ?? null;
          nextEpisodeAirDate = ep?.airDate ?? null;
        }

        // TV Time "archived" comes in as completed even after 2 of 16 episodes — an aired
        // episode still ahead means it's being watched, not finished
        if (
          isUnfinishedCompleted(status, nextEpisode, catalog, new Date().toISOString().slice(0, 10))
        ) {
          status = WatchStatus.WATCHING;
        }

        lastWatchedAt = timestampOr(times[furthest], now);
      }

      if (match.mediaType === MediaType.MOVIE) {
        lastWatchedAt = timestampOr(watchMs(match.movieWatchedAt), now);
      }

      // Watch History: absolute values (set() overwrites on re-import). The last one watched:
      // by date (undated rank oldest), then furthest into the show
      let last = 0;
      for (let i = 1; i < tvEps.length; i++) {
        const newer =
          times[i] - times[last] || tvEps[i].season - tvEps[last].season || tvEps[i].episode - tvEps[last].episode;
        if (newer > 0) last = i;
      }
      const latestEp = tvEps[last];
      const counts = tvEps.map((ep) => watchCountOf(ep.watchCount));
      const movieCount = watchCountOf(match.movieWatchCount);
      const plays =
        match.mediaType === MediaType.MOVIE
          ? status === WatchStatus.COMPLETED
            ? movieCount
            : 0
          : counts.reduce((sum, n) => sum + n, 0);
      const minutesWatched =
        match.mediaType === MediaType.MOVIE
          ? (match.movieRuntime || catalog?.runtime || 0) * movieCount
          : infos.reduce((sum, info, i) => sum + info.runtime * counts[i], 0);

      writes.push({
        ref: trackingRef,
        data: {
        tmdbId: match.tmdbId,
        mediaType: match.mediaType,
        status,
        nextEpisode,
        nextEpisodeName,
        nextEpisodeAirDate,
        rewatchCount,
        addedAt: now,
        lastWatchedAt,
        priorityDate: lastWatchedAt,
        ...titleFacets(catalog),
        ...(plays > 0
          ? {
              historyAt: lastWatchedAt,
              historyUpdatedAt: FieldValue.serverTimestamp(),
              ...(match.mediaType === MediaType.TV && latestEp
                ? { lastEpisode: { season: latestEp.season, episode: latestEp.episode } }
                : {}),
              minutesWatched,
              plays,
            }
          : {}),
        },
      });
    }

    if (match.mediaType === MediaType.TV && !existingTrackingIds.has(showId)) {
      stats.showsImported++;
    }

    // Create watched episode docs
    for (const [i, ep] of tvEps.entries()) {
      const info = infos[i];
      const watchedAt = timestampOr(times[i], now);
      const epId = `${match.tmdbId}_S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}`;
      history.push({
        ref: db.doc(`users/${uid}/watchedEpisodes/${epId}`),
        data: {
          tmdbShowId: match.tmdbId,
          season: ep.season,
          episode: ep.episode,
          episodeTitle: info.title,
          watchCount: watchCountOf(ep.watchCount),
          watchedAt,
          lastWatchedAt: watchedAt,
          runtime: info.runtime,
        },
      });
    }

    // Create watched movie doc
    // A movie only on the watchlist (restored plan-to-watch) has not been watched
    if (match.mediaType === MediaType.MOVIE && status === WatchStatus.COMPLETED) {
      const movieRuntime = match.movieRuntime || catalog?.runtime || 0;
      const watchedAt = timestampOr(watchMs(match.movieWatchedAt), now);
      history.push({
        // The app names these docs by the number alone
        ref: db.doc(`users/${uid}/watchedMovies/${olderMovieDocs.has(showId) ? showId : match.tmdbId}`),
        data: {
          tmdbId: match.tmdbId,
          watchCount: watchCountOf(match.movieWatchCount),
          watchedAt,
          lastWatchedAt: watchedAt,
          runtime: movieRuntime,
        },
      });
    }
  }

  return { writes, history, stats };
}
