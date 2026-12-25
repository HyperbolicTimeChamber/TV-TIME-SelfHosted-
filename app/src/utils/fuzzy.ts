/**
 * Small typo-tolerant matcher for the search suggestions page (no dependency). Queries are
 * typed a letter at a time, so every word counts as a prefix: "brakng ba" still finds
 * "Breaking Bad", "moneyheist" finds "Money Heist".
 */

/** Lowercase, accents and punctuation dropped, a leading "the" ignored */
export function normalize(s: string): string {
	return s
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
		.replace(/^the /, "");
}

/** A word with the set of its characters (as bits; two may share one) */
interface Word {
	text: string;
	mask: number;
}

function toWord(text: string): Word {
	let mask = 0;
	for (let i = 0; i < text.length; i++) mask |= 1 << text.charCodeAt(i) % 32;
	return { text, mask };
}

/**
 * Fewest edits (swapped neighbours count as one) between `a` and any start of `b` that is within
 * `allowed` letters of `a`'s length; more than `allowed` when none is close enough. One table
 * covers every length
 */
function prefixDistance(a: string, b: string, allowed: number): number {
	const n = Math.min(b.length, a.length + allowed);
	let before: number[] = [];
	let prev: number[] = [];
	for (let j = 0; j <= n; j++) prev.push(j);
	let prevLow = 0;
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		let low = i;
		for (let j = 1; j <= n; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				d = Math.min(d, before[j - 2] + 1);
			}
			row.push(d);
			if (d < low) low = d;
		}
		// Two rows past the limit: no later row can come back under it
		if (low > allowed && prevLow > allowed) return low;
		prevLow = low;
		before = prev;
		prev = row;
	}
	let best = Infinity;
	for (let j = Math.max(1, a.length - allowed); j <= n; j++) best = Math.min(best, prev[j]);
	return best;
}

/** Typos allowed in a typed word: none for 1–3 letters, one from 4, two from 6 */
const allowedTypos = (len: number) => (len >= 6 ? 2 : len >= 4 ? 1 : 0);

/** How well a typed word matches the start of a title word, 0–1 */
function wordScore(typed: Word, word: Word): number {
	// Each typed character the word lacks costs at least one edit
	let lacking = typed.mask & ~word.mask;
	const allowed = allowedTypos(typed.text.length);
	for (let i = 0; i < allowed; i++) lacking &= lacking - 1;
	if (lacking !== 0) return 0;
	if (word.text.startsWith(typed.text)) return 1;
	if (allowed > 0) {
		// Compare against the word's start, give or take as many letters as typos allowed
		// (dropped or extra letters)
		const best = prefixDistance(typed.text, word.text, allowed);
		if (best <= allowed) return 1 - 0.2 * best;
	}
	if (typed.text.length >= 3 && word.text.includes(typed.text)) return 0.5;
	return 0;
}

/** Every typed word against its best title word, averaged; 0 when any word misses */
function wordsScore(typedWords: Word[], titleWords: Word[]): number {
	let total = 0;
	for (const typed of typedWords) {
		let best = 0;
		for (const word of titleWords) best = Math.max(best, wordScore(typed, word));
		if (best === 0) return 0;
		total += best;
	}
	return total / typedWords.length;
}

/** A query or title, ready to compare */
interface Prepared {
	text: string;
	words: Word[];
	joined: Word;
}

function prepare(s: string): Prepared {
	const text = normalize(s);
	return { text, words: text.split(" ").map(toWord), joined: toWord(text.replace(/ /g, "")) };
}

// The same titles are ranked on every keystroke
const preparedTitles = new Map<string, Prepared>();
const MAX_PREPARED = 10_000;

function prepareTitle(title: string): Prepared {
	let prepared = preparedTitles.get(title);
	if (!prepared) {
		if (preparedTitles.size >= MAX_PREPARED) preparedTitles.clear();
		preparedTitles.set(title, (prepared = prepare(title)));
	}
	return prepared;
}

function score(q: Prepared, title: string): number {
	if (!q.text) return 0;
	const t = prepareTitle(title);
	if (!t.text) return 0;
	const best = Math.max(wordsScore(q.words, t.words), wordScore(q.joined, t.joined));
	return best > 0 && t.text.startsWith(q.text) ? best + 0.1 : best;
}

/**
 * How well `query` matches `title`, 0 (no match) to just over 1. Also tries both with the
 * spaces taken out, for "moneyheist" / "spider man". A title that starts with the whole query
 * gets a small bonus so it ranks above a match further in.
 */
export function fuzzyScore(query: string, title: string): number {
	return score(prepare(query), title);
}

/** Candidates scoring at least `min`, best first (ties keep their given order) */
export function fuzzyRank(query: string, candidates: string[], min = 0.5): string[] {
	const q = prepare(query);
	return candidates
		.map((c, i) => ({ c, i, s: score(q, c) }))
		.filter((x) => x.s >= min)
		.sort((a, b) => b.s - a.s || a.i - b.i)
		.map((x) => x.c);
}

/** The query cleaned up (punctuation, accents, a leading "the"), when that changes it */
export function cleanedQuery(query: string): string | null {
	const clean = normalize(query);
	return clean && clean !== query.trim().toLowerCase() ? clean : null;
}

/** Words too common to narrow a search on their own */
const FILLER = new Set(["the", "and", "for", "with", "from", "you", "your", "of", "a", "an"]);

/**
 * A multi-word query's words worth searching one by one when the whole query finds nothing:
 * TMDB only matches correctly spelt words, so one typo sinks the lot, but the other words
 * still find the title on their own. Longest first (more specific), 3+ letters, no filler,
 * at most `max`. Empty for a single word — that is the query already tried.
 */
export function fallbackWords(query: string, max = 3): string[] {
	const words = [...new Set(normalize(query).split(" "))];
	if (words.length < 2) return [];
	return words
		.filter((w) => w.length >= 3 && !FILLER.has(w))
		.sort((a, b) => b.length - a.length)
		.slice(0, max);
}

/** A query's suggestions from moments ago */
interface Remembered {
	results: string[];
	at: number;
}
/** Recent queries → their suggestions; short-lived, one per open search page */
export type SuggestionMemory = Map<string, Remembered>;

/** How long a keystroke's suggestions stay reusable */
export const SUGGESTION_MEMORY_MS = 2 * 60 * 1000;
const MEMORY_SIZE = 20;

const memoryKey = (query: string) => query.trim().toLowerCase();

/** Keep a query's suggestions (non-empty only), dropping expired and the oldest beyond 20 */
export function rememberSuggestions(
	memory: SuggestionMemory,
	query: string,
	results: string[],
	now: number,
): void {
	for (const [key, entry] of memory) if (now - entry.at > SUGGESTION_MEMORY_MS) memory.delete(key);
	if (results.length === 0) return;
	memory.delete(memoryKey(query));
	memory.set(memoryKey(query), { results, at: now });
	while (memory.size > MEMORY_SIZE) memory.delete(memory.keys().next().value!);
}

/**
 * When `query` finds nothing: the suggestions of the longest earlier query it starts with
 * (typed a moment ago), kept only where they still fuzzily match `query`, best first.
 * "breaking bda" reuses what "breaking b" found and keeps Breaking Bad — no new request.
 */
export function rememberedMatches(memory: SuggestionMemory, query: string, now: number): string[] {
	const key = memoryKey(query);
	for (let len = key.length - 1; len >= 2; len--) {
		const entry = memory.get(key.slice(0, len).trimEnd());
		if (!entry || now - entry.at > SUGGESTION_MEMORY_MS) continue;
		return fuzzyRank(query, entry.results, Number.MIN_VALUE);
	}
	return [];
}
