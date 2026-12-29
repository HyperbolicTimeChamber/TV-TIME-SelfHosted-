import { FieldValue } from "firebase-admin/firestore";
import { sameData } from "../../shared/stableStringify";

/** The rating as shown (one decimal): TMDB's third decimal moves every week */
const rating = (v: unknown) => (typeof v === "number" ? v.toFixed(1) : null);

/**
 * Whether the weekly sync's fields differ from the stored catalog doc. A doc that would only get a
 * new `lastSyncedAt` (or trailer check time) isn't written: nothing reads the first, and the second
 * only matters while no trailer is stored.
 */
export function needsCatalogWrite(
  old: Record<string, unknown>,
  data: Record<string, unknown>,
): boolean {
  const hasTrailer = Array.isArray(data.trailers) && data.trailers.length > 0;
  return Object.entries(data).some(([key, value]) => {
    if (key === "lastSyncedAt" || value === undefined) return false;
    if (key === "trailersCheckedAt" && hasTrailer) return false;
    // A field being removed
    if (value instanceof FieldValue) return true;
    // Never stored → written, even when it's empty (its absence means "not looked up yet")
    if (!(key in old)) return true;
    if (key === "voteAverage") return rating(old[key]) !== rating(value);
    return !sameData(old[key], value);
  });
}
