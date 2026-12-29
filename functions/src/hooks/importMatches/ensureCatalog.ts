import { FieldValue } from "firebase-admin/firestore";
import { fetchShowFromTMDB, CatalogShow, pooled } from "../tmdb";
import { addToTrackedBy, TRACKED_BY_LIMIT } from "../trackedBy";
import { commitInBatches, DocWrite } from "../batchWrites";
import { showDocId } from "../../shared/docId";
import { airDates14 } from "../../shared/airDates";
import { ImportMatch } from "../../shared/types";

export async function ensureCatalog(
  db: FirebaseFirestore.Firestore,
  uid: string,
  apiKey: string,
  matches: ImportMatch[],
): Promise<Map<string, CatalogShow>> {
  /** By doc id: TMDB numbers shows and films separately */
  const catalogMap = new Map<string, CatalogShow>();
  const showIds = matches.map((m) => showDocId(m.tmdbId, m.mediaType));
  const showRefs = showIds.map((id) => db.doc(`shows/${id}`));
  const existingDocs: FirebaseFirestore.DocumentSnapshot[] = [];
  for (let i = 0; i < showRefs.length; i += 500) {
    const chunk = await db.getAll(...showRefs.slice(i, i + 500));
    existingDocs.push(...chunk);
  }

  const existingCatalog = new Map<string, CatalogShow>();
  const existingTrackedBy = new Map<string, string[]>();
  for (let i = 0; i < existingDocs.length; i++) {
    if (existingDocs[i].exists) {
      const data = existingDocs[i].data()!;
      existingCatalog.set(showIds[i], data as CatalogShow);
      existingTrackedBy.set(showIds[i], data.trackedBy ?? []);
    }
  }

  // Existing docs: one batched trackedBy write each (already read above) instead of a transaction
  const trackedByWrites: DocWrite[] = [];
  // Two entries of a file can be the same title: each is added to trackedBy (and counted) once
  const titles = new Map(matches.map((m) => [showDocId(m.tmdbId, m.mediaType), m]));
  const catalogTasks = [...titles.values()].map((m) => async () => {
    const showId = showDocId(m.tmdbId, m.mediaType);
    const showRef = db.doc(`shows/${showId}`);

    // Fast path: catalog exists — use it, just add to trackedBy
    const existing = existingCatalog.get(showId);
    if (existing) {
      catalogMap.set(showId, existing);
      const trackedBy = existingTrackedBy.get(showId) ?? [];
      if (trackedBy.includes(uid)) return;
      if (trackedBy.length >= TRACKED_BY_LIMIT) {
        await addToTrackedBy(showId, uid); // overflow chunks need the transaction
        return;
      }
      trackedByWrites.push({
        ref: showRef,
        data: {
          trackedBy: FieldValue.arrayUnion(uid),
          trackedByCount: FieldValue.increment(1),
        },
        merge: true,
      });
      return;
    }

    // Slow path: fetch from TMDB and create catalog doc
    const showData = await fetchShowFromTMDB(apiKey, m.tmdbId, m.mediaType);
    catalogMap.set(showId, showData);

    let created = false;
    await db.runTransaction(async (tx) => {
      const showDoc = await tx.get(showRef);
      if (showDoc.exists) return;
      tx.set(showRef, {
        ...showData,
        airDates14: airDates14(showData),
        trackedBy: [uid],
        trackedByCount: 1,
        lastSyncedAt: FieldValue.serverTimestamp(),
      });
      created = true;
    });

    if (!created) {
      await addToTrackedBy(showId, uid);
    }
  });

  await pooled(catalogTasks, 5);
  await commitInBatches(db, trackedByWrites);
  return catalogMap;
}
