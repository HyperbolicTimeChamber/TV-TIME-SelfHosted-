/**
 * One row per key. The lists (LegendList) draw each key once: a second row with the same key keeps its slot but
 * draws nothing, so a repeated row showed as a card-sized hole. The last one stays (the newest, in lists ordered
 * oldest first) unless `keepFirst`. The same array comes back when nothing repeats
 */
export function uniqueRows<T>(
	rows: T[],
	keyOf: (row: T) => string,
	keepFirst: (row: T) => boolean = () => false,
): T[] {
	const kept = new Map<string, number>();
	rows.forEach((row, i) => {
		const key = keyOf(row);
		if (!kept.has(key) || !keepFirst(row)) kept.set(key, i);
	});
	if (kept.size === rows.length) return rows;
	return rows.filter((row, i) => kept.get(keyOf(row)) === i);
}
