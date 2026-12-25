import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { MediaType } from "../../shared/enums";
import type { StoredCastMember, TitleExtras, TitleExtrasFields } from "../../shared/types";
import { normalizeRegion } from "../watchProviders";
import { fetchTitleBundle, type TmdbTitleBundle } from "./fetch";
import { writeExtras } from "./store";
import { trailerFields, trailersMissing } from "./trailers";
import {
  featuredCast,
  localReleaseDate,
  normalizeCast,
  normalizeDirectors,
  normalizeStudios,
  normalizeWriters,
} from "./normalize";

/** Which extras a stored doc still lacks for this country */
export function missingExtras(data: TitleExtrasFields, mediaType: MediaType, region: string) {
  return {
    credits:
      !data.cast ||
      data.castTotal === undefined ||
      (mediaType === MediaType.MOVIE && (!data.directors || !data.writers)),
    studios: !data.studioLogos,
    providers: !data.watchProviders?.[region],
    release: mediaType === MediaType.MOVIE && data.localReleases?.[region] === undefined,
    trailers: trailersMissing(data),
  };
}

/** The extras fields a TMDB bundle gives (credits / studios / trailers / one country's providers + release) */
export function extrasFromBundle(
  bundle: TmdbTitleBundle,
  mediaType: MediaType,
  region: string | null,
): { fields: TitleExtrasFields; fullCast?: StoredCastMember[] } {
  const fields: TitleExtrasFields = {
    studioLogos: normalizeStudios(bundle.networks, bundle.production_companies),
  };
  let fullCast: StoredCastMember[] | undefined;
  const credits = mediaType === MediaType.TV ? bundle.aggregate_credits : bundle.credits;
  if (credits) {
    fullCast = normalizeCast(credits.cast, mediaType);
    fields.cast = featuredCast(fullCast, mediaType, bundle.number_of_episodes);
    fields.castTotal = fullCast.length;
    const isMovie = mediaType === MediaType.MOVIE;
    fields.directors = isMovie ? normalizeDirectors(bundle.credits?.crew) : [];
    fields.writers = isMovie ? normalizeWriters(bundle.credits?.crew) : [];
    fields.creditsUpdatedAt = Date.now();
  }
  if (region && bundle["watch/providers"]) {
    fields.watchProviders = { [region]: normalizeRegion(bundle["watch/providers"].results?.[region]) };
  }
  if (region && bundle.release_dates) {
    fields.localReleases = { [region]: localReleaseDate(bundle.release_dates.results, region) };
  }
  if (bundle.videos) {
    Object.assign(fields, trailerFields(bundle.videos.results, mediaType, bundle.original_language));
  }
  return { fields, fullCast };
}

/** A bundle's answer for only the extras that were missing (studios come with every bundle — kept if already stored) */
export function newExtras(
  bundle: TmdbTitleBundle,
  missing: ReturnType<typeof missingExtras>,
  mediaType: MediaType,
  region: string,
): { fields: TitleExtrasFields; fullCast?: StoredCastMember[] } {
  const { fields, fullCast } = extrasFromBundle(bundle, mediaType, region);
  const wanted: (keyof TitleExtrasFields)[] = [
    ...(missing.credits
      ? (["cast", "castTotal", "directors", "writers", "creditsUpdatedAt"] as const)
      : []),
    ...(missing.studios ? (["studioLogos"] as const) : []),
    ...(missing.providers ? (["watchProviders"] as const) : []),
    ...(missing.release ? (["localReleases"] as const) : []),
    ...(missing.trailers ? (["trailers", "trailersCheckedAt"] as const) : []),
  ];
  return {
    // Firestore refuses undefined: a part TMDB left out of its answer stays missing
    fields: Object.fromEntries(
      wanted.filter((k) => fields[k] !== undefined).map((k) => [k, fields[k]]),
    ),
    fullCast: missing.credits ? fullCast : undefined,
  };
}

/** Stored extras with new ones on top, country by country */
export const mergeExtras = (data: TitleExtrasFields, fields: TitleExtrasFields): TitleExtrasFields => ({
  ...data,
  ...fields,
  watchProviders: { ...data.watchProviders, ...fields.watchProviders },
  localReleases: { ...data.localReleases, ...fields.localReleases },
});

/**
 * What a title's stored extras lack, fetched in one TMDB request and written in one batch
 * (the doc's fields + the full cast); the result is the stored extras with them filled in
 */
export async function fillExtras(
  db: Firestore,
  apiKey: string,
  ref: FirebaseFirestore.DocumentReference,
  data: TitleExtrasFields,
  tmdbId: number,
  mediaType: MediaType,
  region: string,
): Promise<TitleExtrasFields> {
  const missing = missingExtras(data, mediaType, region);
  const bundle = await fetchTitleBundle(apiKey, tmdbId, mediaType, missing);
  const { fields, fullCast } = newExtras(bundle, missing, mediaType, region);
  const write: TitleExtrasFields & Record<string, unknown> = { ...fields };
  if (fields.watchProviders) write.watchRegions = FieldValue.arrayUnion(region) as unknown as string[];
  await writeExtras(db, ref, write, fullCast);
  return mergeExtras(data, fields);
}

/** The callable's answer from stored (and just filled) extras */
export function toTitleExtras(data: TitleExtrasFields, region: string): TitleExtras {
  return {
    cast: data.cast ?? [],
    castTotal: data.castTotal ?? data.cast?.length ?? 0,
    localRelease: data.localReleases?.[region] ?? null,
    directors: data.directors ?? [],
    writers: data.writers ?? [],
    studios: data.studioLogos ?? [],
    providers: data.watchProviders?.[region] ?? { providers: [], link: null, updatedAt: Date.now() },
    trailers: data.trailers ?? [],
    trailersCheckedAt: data.trailersCheckedAt ?? Date.now(),
  };
}
