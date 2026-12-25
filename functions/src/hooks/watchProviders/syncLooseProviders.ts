import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { pooled } from "../tmdb";
import { parseTmdbId } from "../../shared/docId";
import { LEGACY_WATCH_PROVIDERS_COLLECTION, TITLE_EXTRAS_COLLECTION } from "../../shared/enums";
import type { TitleExtrasFields, WatchProvidersFields } from "../../shared/types";
import { fetchTitleBundle } from "../titleExtras/fetch";
import { regionAppends, regionUpdates } from "./regionUpdates";

/** Weekly, before the catalog is read: Where to Watch still in its old collection moves out of it */
export async function moveLegacyProviders(db: Firestore) {
  // Docs still in the old collection: into titleExtras/ (a catalog title's: onto its doc)
  const legacy = await db.collection(LEGACY_WATCH_PROVIDERS_COLLECTION).get();
  if (!legacy.empty) {
    const shows = await db.getAll(...legacy.docs.map((d) => db.collection("shows").doc(d.id)));
    for (const [i, d] of legacy.docs.entries()) {
      const target = shows[i]?.exists
        ? shows[i].ref
        : db.collection(TITLE_EXTRAS_COLLECTION).doc(d.id);
      const fields = d.data() as WatchProvidersFields;
      const has = shows[i]?.exists
        ? ((shows[i].data() as WatchProvidersFields).watchProviders ?? {})
        : {};
      const add = Object.fromEntries(
        Object.entries(fields.watchProviders ?? {}).filter(([region]) => !has[region]),
      );
      if (Object.keys(add).length > 0) {
        await target.set(
          { watchProviders: add, watchRegions: FieldValue.arrayUnion(...Object.keys(add)) },
          { merge: true },
        );
      }
      await d.ref.delete();
    }
  }
}

/**
 * Weekly: Where to Watch of the titles stored outside the catalog (opened, never tracked), for only the countries
 * already stored on them. Catalog titles get theirs with the request that syncs them
 */
export async function syncLooseProviders(db: Firestore, apiKey: string) {
  const loose = await db
    .collection(TITLE_EXTRAS_COLLECTION)
    .where("watchRegions", "!=", null)
    .get();
  let updated = 0;
  await pooled(
    loose.docs.map((doc) => async () => {
      try {
        const data = doc.data() as TitleExtrasFields;
        const { tmdbId, mediaType } = parseTmdbId(doc.id);
        const appends = regionAppends(data, mediaType);
        if (appends.length === 0) return;
        const bundle = await fetchTitleBundle(apiKey, tmdbId, mediaType, {
          credits: false,
          providers: true,
          release: appends.includes("release_dates"),
        });
        const fields = regionUpdates(data, bundle);
        if (Object.keys(fields).length === 0) return;
        await doc.ref.set(fields, { merge: true });
        updated++;
      } catch (err) {
        console.error("[syncLooseProviders] refresh failed:", err);
      }
    }),
    5,
  );
  console.log(`Where to Watch: ${loose.size} loose titles checked, ${updated} updated`);
}
