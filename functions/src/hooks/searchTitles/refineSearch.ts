import {
  MediaType,
  SearchScope,
  SEARCH_FRANCHISE_SEEDS,
  SEARCH_PERSON_MAX_CHECKS,
  SEARCH_PERSON_MAX_TITLES,
  SEARCH_PERSON_NAME_MAX_WORDS,
  SEARCH_YEAR_AHEAD,
  SEARCH_YEAR_MIN,
} from "../../shared/enums";
import type { SearchTitle, SearchTitlesResponse } from "../../shared/types";
import { mergeSearchPages, type TmdbSearchPage } from "./mergeSearchPages";

/** A person an earlier search found, with the titles they worked on */
export interface FiledPerson {
  id: number;
  name: string;
  titles: SearchTitle[];
}

export interface RefineDeps {
  tmdbGet: <T>(path: string, params: Record<string, string | number>) => Promise<T>;
  /** First batch of an ordinary search (shares its cache) */
  search: (scope: SearchScope, query: string) => Promise<SearchTitlesResponse>;
  /** People earlier searches found (searchIndex) */
  people?: {
    read: (names: string[]) => Promise<Map<string, FiledPerson>>;
    write: (typed: string, person: FiledPerson) => Promise<void>;
  };
}

interface PersonCredits {
  cast: Record<string, unknown>[];
  crew: Record<string, unknown>[];
}

const CREDIT_FIELDS = ["character", "credit_id", "department", "episode_count", "job", "order"];

const YEAR_SEARCHES: { scope: SearchScope; path: string; yearParam: string }[] = [
  { scope: SearchScope.MOVIE, path: "/search/movie", yearParam: "primary_release_year" },
  { scope: SearchScope.TV, path: "/search/tv", yearParam: "first_air_date_year" },
];

export const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const titleKey = (t: SearchTitle) => `${t.media_type}_${t.id}`;

const namesOf = (t: SearchTitle) =>
  [t.title, t.name, t.original_title, t.original_name].filter(
    (n): n is string => typeof n === "string",
  );

/** Every word of `query` is in the title; "spiderman" also finds "Spider-Man" */
export function titleMatches(title: SearchTitle, query: string): boolean {
  const wanted = words(query);
  if (wanted.length === 0) return false;
  return namesOf(title).some((name) => {
    const have = words(name);
    return (
      wanted.every((w) => have.includes(w)) || have.join("").includes(wanted.join(""))
    );
  });
}

/** A year among other words ("batman 2006"); the last one when there are several */
export function splitYear(
  terms: string[],
  now = new Date(),
): { year: number | null; rest: string[] } {
  const latest = now.getFullYear() + SEARCH_YEAR_AHEAD;
  for (let i = terms.length - 1; i >= 0; i--) {
    const year = /^\d{4}$/.test(terms[i]) ? Number(terms[i]) : 0;
    if (terms.length > 1 && year >= SEARCH_YEAR_MIN && year <= latest) {
      return { year, rest: terms.filter((_, j) => j !== i) };
    }
  }
  return { year: null, rest: terms };
}

/**
 * Ways the words divide into a title and a person, likeliest first: a full name at the end, a
 * longer name, a surname, then the same with the person first ("christian bale batman")
 */
export function personSplits(terms: string[]): { title: string; person: string }[] {
  const lengths = [2, SEARCH_PERSON_NAME_MAX_WORDS, 1].filter((n) => n < terms.length);
  const atEnd = lengths.map((n) => ({
    title: terms.slice(0, -n).join(" "),
    person: terms.slice(-n).join(" "),
  }));
  const atStart = lengths.map((n) => ({
    title: terms.slice(n).join(" "),
    person: terms.slice(0, n).join(" "),
  }));
  return [...atEnd, ...atStart];
}

const yearOf = (t: SearchTitle) => {
  const date = t.release_date ?? t.first_air_date;
  const year = typeof date === "string" ? Number(date.slice(0, 4)) : 0;
  return year || null;
};

/** Stable: that year's titles first in their own order, then the closest years */
export function byYear(titles: SearchTitle[], year: number | null): SearchTitle[] {
  if (year === null) return titles;
  const distance = (t: SearchTitle) => {
    const y = yearOf(t);
    return y === null ? Number.MAX_SAFE_INTEGER : Math.abs(y - year);
  };
  return [...titles].sort((a, b) => distance(a) - distance(b));
}

const popularity = (t: SearchTitle) => (typeof t.popularity === "number" ? t.popularity : 0);

/** A credit without the job-specific fields the app never shows */
function slimCredit(title: SearchTitle): SearchTitle {
  const slim = { ...title };
  for (const key of CREDIT_FIELDS) delete slim[key];
  return slim;
}

/** Everything someone worked on, most popular first */
function titlesOf(credits: PersonCredits): SearchTitle[] {
  // Someone who both directed and wrote a film is listed once per job: the merge keeps one
  const merged = mergeSearchPages(
    [
      {
        page: 1,
        results: [...credits.cast, ...credits.crew],
        total_pages: 1,
        total_results: 0,
      },
    ],
    SearchScope.ALL,
  );
  return merged.filter((t) => !t.adult).sort((a, b) => popularity(b) - popularity(a));
}

/**
 * Keys of the films in the same collections as the most popular matches: "The Dark Knight" has
 * no "batman" in its title and isn't in TMDB's results for it, but shares a collection with
 * "Batman Begins". Best effort: a failure adds nothing.
 */
async function franchiseKeys(matches: SearchTitle[], deps: RefineDeps): Promise<Set<string>> {
  const seeds = matches
    .filter((t) => t.media_type === MediaType.MOVIE)
    .sort((a, b) => popularity(b) - popularity(a))
    .slice(0, SEARCH_FRANCHISE_SEEDS);
  try {
    const details = await Promise.all(
      seeds.map((t) =>
        deps.tmdbGet<{ belongs_to_collection?: { id: number } | null }>(`/movie/${t.id}`, {}),
      ),
    );
    const ids = new Set(details.flatMap((d) => d.belongs_to_collection?.id ?? []));
    const collections = await Promise.all(
      [...ids].map((id) => deps.tmdbGet<{ parts: { id: number }[] }>(`/collection/${id}`, {})),
    );
    return new Set(
      collections.flatMap((c) => c.parts.map((p) => `${MediaType.MOVIE}_${p.id}`)),
    );
  } catch {
    return new Set();
  }
}

interface Reading {
  titleQuery: string;
  matches: SearchTitle[];
}

/** The person's titles this title query names, with their sequels; null = they made no such title */
async function readAs(
  scope: SearchScope,
  title: string,
  titles: SearchTitle[],
  deps: RefineDeps,
): Promise<Reading | null> {
  const credited = titles.filter(
    (t) => scope === SearchScope.ALL || t.media_type === (scope as string),
  );
  if (credited.length === 0) return null;
  const named = await deps.search(scope, title);
  const inSearch = new Set(named.results.map(titleKey));
  const direct = credited.filter((t) => titleMatches(t, title) || inSearch.has(titleKey(t)));
  if (direct.length === 0) return null;
  const franchise = await franchiseKeys(direct, deps);
  const directKeys = new Set(direct.map(titleKey));
  return {
    titleQuery: title,
    matches: credited.filter((t) => directKeys.has(titleKey(t)) || franchise.has(titleKey(t))),
  };
}

/** The title + person reading of the words whose person really worked on such a title */
async function creditedTitles(
  scope: SearchScope,
  terms: string[],
  deps: RefineDeps,
): Promise<Reading | null> {
  const splits = personSplits(terms);
  // Someone an earlier search found: no TMDB lookups for who they are or what they made
  const filed = (await deps.people?.read(splits.map((s) => s.person))) ?? new Map();
  for (const { title, person } of splits) {
    const known = filed.get(person);
    const reading = known && (await readAs(scope, title, known.titles, deps));
    if (reading) return reading;
  }

  const found = await Promise.all(
    splits
      .filter((s) => !filed.has(s.person))
      .map(async (split) => {
        const people = await deps.tmdbGet<{ results: { id: number; name?: string }[] }>(
          "/search/person",
          { query: split.person, page: 1 },
        );
        return { ...split, who: people.results[0] };
      }),
  );
  const candidates = found
    .filter((f) => f.who !== undefined)
    .slice(0, SEARCH_PERSON_MAX_CHECKS);
  for (const { title, person, who } of candidates) {
    const [credits] = await Promise.all([
      deps.tmdbGet<PersonCredits>(`/person/${who.id}/combined_credits`, {}),
      // Asked for alongside: readAs gets it from the search cache
      deps.search(scope, title),
    ]);
    const titles = titlesOf(credits);
    const reading = await readAs(scope, title, titles, deps);
    if (!reading) continue;
    // Only someone the words really meant is filed
    await deps.people?.write(person, {
      id: who.id,
      name: who.name ?? person,
      titles: titles.slice(0, SEARCH_PERSON_MAX_TITLES).map(slimCredit),
    });
    return reading;
  }
  return null;
}

async function titlesFromYear(
  scope: SearchScope,
  query: string,
  year: number,
  deps: RefineDeps,
): Promise<SearchTitle[]> {
  const searches = YEAR_SEARCHES.filter((s) => scope === SearchScope.ALL || s.scope === scope);
  const lists = await Promise.all(
    searches.map(async (s) => {
      const page = await deps.tmdbGet<TmdbSearchPage>(s.path, {
        query,
        [s.yearParam]: year,
        page: 1,
      });
      return mergeSearchPages([page], s.scope);
    }),
  );
  return lists.flat();
}

/**
 * A query TMDB can't match as a title because it also names a year or a person ("batman 2006",
 * "batman christian bale", both at once). The person's titles come first, then the title's
 * ordinary results, each closest to the year first, so a wrong guess never hides the title.
 * One list (no later batches). null = the words aren't such a query.
 */
export async function refineSearch(
  scope: SearchScope,
  query: string,
  deps: RefineDeps,
): Promise<SearchTitlesResponse | null> {
  const terms = query.split(/\s+/).filter(Boolean);
  if (terms.length < 2) return null;
  const { year, rest } = splitYear(terms);
  const credited = await creditedTitles(scope, rest, deps);
  if (year === null && !credited) return null;

  const titleQuery = credited?.titleQuery ?? rest.join(" ");
  const [named, dated] = await Promise.all([
    deps.search(scope, titleQuery),
    year === null ? Promise.resolve([]) : titlesFromYear(scope, titleQuery, year, deps),
  ]);
  const matches = credited?.matches ?? [];
  const seen = new Set(matches.map(titleKey));
  const others = [...dated, ...named.results].filter((t) => {
    if (seen.has(titleKey(t))) return false;
    seen.add(titleKey(t));
    return true;
  });
  const results = [...byYear(matches, year), ...byYear(others, year)];
  return { results, batch: 1, totalBatches: 1, totalResults: results.length };
}
