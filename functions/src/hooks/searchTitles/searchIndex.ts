import { getFirestore, Timestamp } from "firebase-admin/firestore";
import {
  SEARCH_CATALOGUE_TTL_MS,
  SEARCH_INDEX_COLLECTION,
  SEARCH_INDEX_TTL_MS,
  SearchIndexKind,
  type SearchScope,
} from "../../shared/enums";
import type { SearchTitle, SearchTitlesResponse } from "../../shared/types";
import type { FiledPerson } from "./refineSearch";
import { words } from "./refineSearch";

/**
 * searchIndex/{id}: what earlier searches worked out, filed under their words so the next one needs
 * no TMDB lookup for it. Words are sorted: "bale batman" finds what "batman bale" filed.
 */
const fileUnder = (prefix: string, text: string): string | null => {
  const terms = words(text).sort();
  return terms.length > 0 ? `${prefix}_${terms.join("_")}` : null;
};

/** Doc id of a query; null when it has no words to file it under */
export const searchIndexId = (scope: SearchScope, query: string) => fileUnder(scope, query);
const personId = (name: string) => fileUnder(SearchIndexKind.PERSON, name);
const keywordId = (scope: SearchScope, query: string) =>
  fileUnder(`${SearchIndexKind.KEYWORD}_${scope}`, query);

const indexRef = (id: string) => getFirestore().collection(SEARCH_INDEX_COLLECTION).doc(id);

/** Filed entries by id (missing / expired ones left out). Best effort: a failure just goes to TMDB */
async function readEntries<T>(ids: (string | null)[]): Promise<Map<string, T>> {
  const found = new Map<string, T>();
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return found;
  try {
    for (const snap of await getFirestore().getAll(...wanted.map(indexRef))) {
      const entry = snap.data();
      // TTL deletion can lag by a day or more
      if (entry && (entry.expireAt as Timestamp).toMillis() >= Date.now()) {
        found.set(snap.id, entry.response as T);
      }
    }
  } catch {
    // Nothing filed, then
  }
  return found;
}

async function readEntry<T>(id: string | null): Promise<T | null> {
  return id ? ((await readEntries<T>([id])).get(id) ?? null) : null;
}

async function writeEntry(
  id: string | null,
  response: unknown,
  ttlMs: number = SEARCH_INDEX_TTL_MS,
): Promise<void> {
  if (!id) return;
  try {
    await indexRef(id).set({ response, expireAt: Timestamp.fromMillis(Date.now() + ttlMs) });
  } catch (err) {
    console.warn("[searchTitles] search index write failed:", err);
  }
}

/** An earlier answer to this title + year / person combination, or to this studio / regional genre */
export const readSearchIndex = (scope: SearchScope, query: string) =>
  readEntry<SearchTitlesResponse>(searchIndexId(scope, query));

export const writeSearchIndex = (
  scope: SearchScope,
  query: string,
  response: SearchTitlesResponse,
) => writeEntry(searchIndexId(scope, query), response);

export const writeCatalogueIndex = (
  scope: SearchScope,
  query: string,
  response: SearchTitlesResponse,
) => writeEntry(searchIndexId(scope, query), response, SEARCH_CATALOGUE_TTL_MS);

/** The titles tagged with a query's keywords (its title matches are always searched afresh) */
export const readKeywordIndex = (scope: SearchScope, query: string) =>
  readEntry<SearchTitle[]>(keywordId(scope, query));

export const writeKeywordIndex = (scope: SearchScope, query: string, titles: SearchTitle[]) =>
  writeEntry(keywordId(scope, query), titles);

/** People filed under these names, by the name asked for */
export async function readPeople(names: string[]): Promise<Map<string, FiledPerson>> {
  const filed = await readEntries<FiledPerson>(names.map(personId));
  const people = new Map<string, FiledPerson>();
  for (const name of names) {
    const person = filed.get(personId(name) ?? "");
    if (person) people.set(name, person);
  }
  return people;
}

/** Files a person's titles under the name as typed and their full name ("bale", "christian bale") */
export async function writePerson(typed: string, person: FiledPerson): Promise<void> {
  const ids = new Set([personId(typed), personId(person.name)]);
  await Promise.all([...ids].map((id) => writeEntry(id, person)));
}
