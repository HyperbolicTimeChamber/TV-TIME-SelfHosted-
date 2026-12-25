import { FieldPath } from "firebase-admin/firestore";
import { MediaType } from "../../shared/enums";

/**
 * Ids of the user's watchedMovies docs that earlier imports named "movie_{tmdbId}" (the app
 * names them "{tmdbId}"). A re-import aims at these again so the watch isn't counted twice.
 * Reads only those docs (one read when there are none)
 */
export async function olderMovieDocs(
  db: FirebaseFirestore.Firestore,
  uid: string,
): Promise<Set<string>> {
  const prefix = `${MediaType.MOVIE}_`;
  const snap = await db
    .collection(`users/${uid}/watchedMovies`)
    .orderBy(FieldPath.documentId())
    .startAt(prefix)
    .endAt(`${prefix}\uf8ff`)
    .select()
    .get();
  return new Set(snap.docs.map((d) => d.id));
}
