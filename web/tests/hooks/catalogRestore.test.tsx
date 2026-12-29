import { beforeEach, expect, it, vi } from "vitest";
import AsyncStorage from "../../src/platform/asyncStorage";
import { CacheKey } from "@app/enums";

/** The saved catalog when no Watch List is mounted (the web opened on a show page or the calendar) */
const show = (tmdbId: number) => ({ tmdbId, mediaType: "tv", title: `Show ${tmdbId}`, seasons: [] }) as never;
const load = () => import("@app/hooks/useWatchlist");

beforeEach(async () => {
	vi.resetModules();
	await AsyncStorage.clear();
	await AsyncStorage.setItem(CacheKey.CATALOG_INDEX, JSON.stringify(["tv_1", "tv_2"]));
	for (const id of [1, 2]) await AsyncStorage.setItem(`${CacheKey.CATALOG_SHOW}tv_${id}`, JSON.stringify(show(id)));
});

it("saving one show keeps the shows saved before", async () => {
	const { cacheCatalogShows } = await load();
	cacheCatalogShows([show(3)]);
	await vi.waitFor(async () => expect(await AsyncStorage.getItem(`${CacheKey.CATALOG_SHOW}tv_3`)).toBeTruthy());
	expect(JSON.parse((await AsyncStorage.getItem(CacheKey.CATALOG_INDEX))!).sort()).toEqual(["tv_1", "tv_2", "tv_3"]);
});

it("waiting for the saved catalog loads it", async () => {
	const { whenCatalogRestored, getCachedCatalogShow } = await load();
	const start = performance.now();
	await whenCatalogRestored();
	expect(getCachedCatalogShow(1, "tv" as never)?.title).toBe("Show 1");
	expect(performance.now() - start).toBeLessThan(1000);
});

it("a show already in memory isn't replaced by its saved copy", async () => {
	const { cacheCatalogShows, whenCatalogRestored, getCachedCatalogShow } = await load();
	cacheCatalogShows([{ ...(show(1) as object), title: "Newer" } as never]);
	await whenCatalogRestored();
	expect(getCachedCatalogShow(1, "tv" as never)?.title).toBe("Newer");
	await vi.waitFor(async () => expect(await AsyncStorage.getItem(`${CacheKey.CATALOG_SHOW}tv_1`)).toContain("Newer"));
});
