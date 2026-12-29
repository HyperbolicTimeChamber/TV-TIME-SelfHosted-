import { MediaType } from "../../shared/enums";
import type { RegionWatchProviders, TitleExtrasFields } from "../../shared/types";
import type { TmdbTitleBundle } from "../titleExtras/fetch";
import { localReleaseDate } from "../titleExtras/normalize";
import { normalizeRegion, sameRegionProviders } from "./normalize";

/** What a title's stored countries need from TMDB (appended to its one request); empty = nothing stored */
export function regionAppends(data: TitleExtrasFields, mediaType: MediaType): string[] {
  if (!data.watchRegions?.length) return [];
  const releases = mediaType === MediaType.MOVIE && Object.keys(data.localReleases ?? {}).length > 0;
  return ["watch/providers", ...(releases ? ["release_dates"] : [])];
}

/** Where to Watch (and a movie's release dates) of the countries already stored: only what changed */
export function regionUpdates(
  data: TitleExtrasFields,
  bundle: TmdbTitleBundle,
): Pick<TitleExtrasFields, "watchProviders" | "localReleases"> {
  const providers: Record<string, RegionWatchProviders> = {};
  const releases: Record<string, string | null> = {};
  if (bundle["watch/providers"]) {
    for (const region of data.watchRegions ?? []) {
      const fresh = normalizeRegion(bundle["watch/providers"].results?.[region]);
      if (!sameRegionProviders(data.watchProviders?.[region], fresh)) providers[region] = fresh;
    }
  }
  if (bundle.release_dates) {
    for (const region of Object.keys(data.localReleases ?? {})) {
      const fresh = localReleaseDate(bundle.release_dates.results, region);
      if (data.localReleases?.[region] !== fresh) releases[region] = fresh;
    }
  }
  return {
    ...(Object.keys(providers).length ? { watchProviders: providers } : {}),
    ...(Object.keys(releases).length ? { localReleases: releases } : {}),
  };
}
