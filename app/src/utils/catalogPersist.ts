import type { CatalogShow } from "../types";

/** What a show was last saved as: the object itself, and its JSON (null: too big to save) */
export interface SavedCatalog {
	show: CatalogShow;
	json: string | null;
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
			const json = text.length > maxChars ? null : text;
			saved.set(key, { show, json });
			if (json === null) {
				if (last?.json != null) dropped.push(key);
			} else if (json !== last?.json) changed.set(key, json);
		}
		if (saved.get(key)!.json !== null) kept.push(key);
	}
	for (const [key, { json }] of saved) {
		if (cache.get(key) != null) continue;
		saved.delete(key);
		if (json !== null) dropped.push(key);
	}
	return { changed, dropped, kept };
}
