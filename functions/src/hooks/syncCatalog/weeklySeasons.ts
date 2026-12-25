import {
  SYNC_FULL_EVERY_WEEKS,
  SYNC_NEWEST_SEASONS,
  SYNC_RECENT_SEASON_MS,
} from "../../shared/enums";
import type { CatalogSeason } from "../../shared/types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether this week's sync re-reads all of a show's seasons: each show every few weeks, a share of them each week */
export const isFullWeek = (tmdbId: number, now = Date.now()) =>
  Math.floor(now / WEEK_MS) % SYNC_FULL_EVERY_WEEKS === tmdbId % SYNC_FULL_EVERY_WEEKS;

/**
 * The stored seasons re-read every week: the newest ones, and any that aired lately or still will. Older ones only
 * change when TMDB corrects them (isFullWeek), or their episode count does (seasonsToFetch sees that)
 */
export function weeklySeasons(seasons: CatalogSeason[] | undefined, now = Date.now()): number[] {
  const cutoff = new Date(now - SYNC_RECENT_SEASON_MS).toISOString().slice(0, 10);
  const numbers = (seasons ?? []).map((s) => s.seasonNumber).sort((a, b) => b - a);
  return (seasons ?? [])
    .filter(
      (s) =>
        numbers.indexOf(s.seasonNumber) < SYNC_NEWEST_SEASONS ||
        s.episodes.some((e) => !!e.airDate && e.airDate >= cutoff),
    )
    .map((s) => s.seasonNumber);
}
