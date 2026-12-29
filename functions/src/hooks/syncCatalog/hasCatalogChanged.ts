import { CatalogShow } from "../tmdb";
import { sameData } from "../../shared/stableStringify";

/**
 * True when a sync changed anything the app caches/displays for a show.
 * Lets clients re-read only changed catalog docs instead of every tracked show.
 */
export function hasCatalogChanged(
  oldData: Partial<CatalogShow>,
  fresh: CatalogShow,
): boolean {
  return (
    oldData.title !== fresh.title ||
    oldData.posterPath !== fresh.posterPath ||
    oldData.backdropPath !== fresh.backdropPath ||
    oldData.overview !== fresh.overview ||
    oldData.status !== fresh.status ||
    oldData.totalEpisodes !== fresh.totalEpisodes ||
    (oldData.firstAirDate ?? null) !== (fresh.firstAirDate ?? null) ||
    !sameData(oldData.seasons ?? [], fresh.seasons ?? [])
  );
}
