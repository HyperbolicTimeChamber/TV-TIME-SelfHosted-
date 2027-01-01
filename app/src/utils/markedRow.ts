type Row = { id: string; lastWatchedAt?: { toMillis?: () => number } | null };

/** The Previously Watched row of a mark that's still saving */
export type MarkedRow<T extends Row> = {
	/** What the card's green banner waits for (`updatingShows`) */
	episode: string;
	id: string;
	/** The row as it was before the mark (a rewatch), null = there was none */
	before: T | null;
};

const at = (row: Row) => row.lastWatchedAt?.toMillis?.() ?? 0;

/**
 * The history as the Watch List draws it: a marked episode's row waits until its card flips, rather than being there
 * while the card is still green. The saved data has it all along. Newest first, as `rows`
 */
export function withoutSavingRows<T extends Row>(
	rows: readonly T[],
	marked: ReadonlyMap<number, MarkedRow<T>>,
	saving: ReadonlyMap<number, string>,
): readonly T[] {
	const waiting = [...marked].flatMap(([tmdbId, row]) =>
		saving.get(tmdbId) === row.episode ? [row] : [],
	);
	if (waiting.length === 0) return rows;
	const ids = new Set(waiting.map((row) => row.id));
	const kept = rows.filter((row) => !ids.has(row.id));
	const back = waiting.flatMap((row) => (row.before ? [row.before] : []));
	return back.length === 0 ? kept : [...kept, ...back].sort((a, b) => at(b) - at(a));
}
