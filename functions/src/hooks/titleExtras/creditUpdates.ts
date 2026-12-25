import { MediaType } from "../../shared/enums";
import type { StoredCastMember, TitleExtrasFields } from "../../shared/types";
import type { TmdbTitleBundle } from "./fetch";
import { extrasFromBundle } from "./resolve";
import { carryLinks } from "./subjectLinks";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** A changed show's cast + studios from the sync's request: only what differs from the stored ones
 *  (`fullCast` too then, for titleCredits/) */
export function creditUpdates(
  old: TitleExtrasFields,
  bundle: TmdbTitleBundle,
  mediaType: MediaType,
): { fields: TitleExtrasFields; fullCast?: StoredCastMember[] } {
  if (!bundle.aggregate_credits && !bundle.credits) return { fields: {} };
  const fresh = extrasFromBundle(bundle, mediaType, null);
  const { fields, fullCast } = carryLinks(old, fresh.fields, fresh.fullCast);
  const castChanged = !same(old.cast, fields.cast) || old.castTotal !== fields.castTotal;
  return {
    fields: {
      ...(castChanged
        ? {
            cast: fields.cast,
            castTotal: fields.castTotal,
            directors: fields.directors,
            writers: fields.writers,
            creditsUpdatedAt: fields.creditsUpdatedAt,
          }
        : {}),
      ...(!same(old.studioLogos, fields.studioLogos) ? { studioLogos: fields.studioLogos } : {}),
    },
    fullCast: castChanged ? fullCast : undefined,
  };
}
