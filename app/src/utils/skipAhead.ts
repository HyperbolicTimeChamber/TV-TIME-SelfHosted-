import { cardEpisodeKey } from "./backfillCheck";

interface Ref {
	season: number;
	episode: number;
}

const isAfter = (a: Ref, b: Ref) =>
	a.season > b.season || (a.season === b.season && a.episode > b.episode);

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * What a "Speedster" backfill marks: from `next` (none: the first episode) through `target`, the
 * episodes not yet watched in this run (count up to `runBase`), in order. The one definition of it
 */
export function skipAheadRange<T extends Ref>(
	episodes: readonly T[],
	next: Ref | null,
	target: Ref,
	counts: ReadonlyMap<string, number>,
	runBase: number,
): T[] {
	return episodes.filter(
		(e) =>
			!(next && isAfter(next, e)) &&
			!isAfter(e, target) &&
			(counts.get(cardEpisodeKey(e.season, e.episode)) ?? 0) <= runBase,
	);
}

/** "E04–E06"; across seasons "S01E02–S02E02" */
export function skipAheadLabel(range: readonly Ref[], target: Ref): string {
	const from = range[0] ?? target;
	if (from.season !== target.season)
		return `${cardEpisodeKey(from.season, from.episode)}–${cardEpisodeKey(target.season, target.episode)}`;
	if (from.episode === target.episode) return `E${pad(target.episode)}`;
	return `E${pad(from.episode)}–E${pad(target.episode)}`;
}

/** Counts once `refs` are marked; one already watched in this run isn't counted again */
export function countsAfterMark(
	prev: ReadonlyMap<string, number>,
	refs: readonly Ref[],
	runBase: number,
): Map<string, number> {
	const next = new Map(prev);
	for (const r of refs) {
		const key = cardEpisodeKey(r.season, r.episode);
		const count = next.get(key) ?? 0;
		if (count <= runBase) next.set(key, count + 1);
	}
	return next;
}
