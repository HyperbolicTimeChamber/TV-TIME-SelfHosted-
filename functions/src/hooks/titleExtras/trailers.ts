import {
  MediaType,
  TRAILER_KEY,
  TRAILERS_EMPTY_RECHECK_MS,
  TRAILERS_MAX,
  TmdbVideoSite,
  TmdbVideoType,
} from "../../shared/enums";
import type { StoredTrailer, TmdbVideo, TrailerFields } from "../../shared/types";

/** Best first; a type that isn't listed is never shown (clips, featurettes…) */
const TYPE_RANK: string[] = [TmdbVideoType.TRAILER, TmdbVideoType.TEASER];
const ENGLISH = "en";
/** Made for some viewers only: the plain cut of the same trailer goes first */
const VARIANT = /audio.?descri|sign language|\b(asl|bsl)\b/i;

/**
 * A title's trailer and one spare (its owner may not allow playback in apps): trailers before teasers, English
 * before the title's own language, official ones first. Then a movie's newest cut, but a show's oldest: the
 * latest season's trailer gives away the ones before it
 */
export function pickTrailers(
  videos: TmdbVideo[] | undefined,
  mediaType: MediaType,
  originalLanguage?: string,
): StoredTrailer[] {
  const language = (v: TmdbVideo) =>
    v.iso_639_1 === ENGLISH ? 0 : v.iso_639_1 === originalLanguage ? 1 : 2;
  const date = (v: TmdbVideo) => Date.parse(v.published_at ?? "") || 0;
  const seen = new Set<string>();
  return (videos ?? [])
    .filter(
      (v) =>
        v.site === TmdbVideoSite.YOUTUBE && TYPE_RANK.includes(v.type) && TRAILER_KEY.test(v.key),
    )
    .sort(
      (a, b) =>
        TYPE_RANK.indexOf(a.type) - TYPE_RANK.indexOf(b.type) ||
        language(a) - language(b) ||
        Number(VARIANT.test(a.name)) - Number(VARIANT.test(b.name)) ||
        Number(!!b.official) - Number(!!a.official) ||
        (mediaType === MediaType.MOVIE ? date(b) - date(a) : date(a) - date(b)),
    )
    .filter((v) => !seen.has(v.key) && seen.add(v.key))
    .slice(0, TRAILERS_MAX)
    .map((v) => ({ key: v.key, name: v.name }));
}

export const trailerFields = (
  videos: TmdbVideo[] | undefined,
  mediaType: MediaType,
  originalLanguage?: string,
): Required<TrailerFields> => ({
  trailers: pickTrailers(videos, mediaType, originalLanguage),
  trailersCheckedAt: Date.now(),
});

/** Never asked, or had none a while ago (an announced title gets its trailer later) */
export const trailersMissing = (data: TrailerFields, now = Date.now()) =>
  !data.trailers ||
  (data.trailers.length === 0 && now - (data.trailersCheckedAt ?? 0) > TRAILERS_EMPTY_RECHECK_MS);
