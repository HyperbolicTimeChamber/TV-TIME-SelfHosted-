import type { CatalogShow } from "../types";

/**
 * What a show was last saved as: the object itself, and the length of its JSON (null: too big to
 * save). The text isn't held: the object gives it again when a replacement has to be compared
 */
export interface SavedCatalog {
	show: CatalogShow;
	length: number | null;
}

/**
 * The shows to write since the last save, and the ones that left. Cached shows are replaced, never
 * edited in place, so one that is still the same object is unchanged and isn't serialized again:
 * a save after one new show used to turn the whole cache (~2MB) into text. `saved` is updated.
 */
export function catalogChanges(
	cache: ReadonlyMap<string, CatalogShow | null>,
	saved: Map<string, SavedCatalog>,
	maxChars: number,
): { changed: Map<string, string>; dropped: string[]; kept: string[] } {
	const changed = new Map<string, string>();
	const dropped: string[] = [];
	const kept: string[] = [];
	for (const [key, show] of cache) {
		// null = a missing doc that may appear later
		if (show == null) continue;
		const last = saved.get(key);
		if (last?.show !== show) {
			const text = JSON.stringify(show);
			const length = text.length > maxChars ? null : text.length;
			saved.set(key, { show, length });
			if (length === null) {
				if (last && last.length !== null) dropped.push(key);
			} else if (length !== last?.length || text !== JSON.stringify(last.show))
				changed.set(key, text);
		}
		if (saved.get(key)!.length !== null) kept.push(key);
	}
	for (const [key, { length }] of saved) {
		if (cache.get(key) != null) continue;
		saved.delete(key);
		if (length !== null) dropped.push(key);
	}
	return { changed, dropped, kept };
}
