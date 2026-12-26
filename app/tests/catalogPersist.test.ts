import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogChanges, type SavedCatalog } from "../src/utils/catalogPersist";
import type { CatalogShow } from "../src/types";

/** A show that counts how often it is turned into JSON */
function show(title: string) {
	const counter = { times: 0 };
	const value = {
		title,
		toJSON() {
			counter.times++;
			return { title };
		},
	} as unknown as CatalogShow;
	return { value, counter };
}

test("catalogChanges: only new or replaced shows are serialized and written", () => {
	const saved = new Map<string, SavedCatalog>();
	const a = show("A");
	const b = show("B");
	const cache = new Map<string, CatalogShow | null>([
		["tv_1", a.value],
		["tv_2", b.value],
		["tv_3", null],
	]);
	const first = catalogChanges(cache, saved, 1000);
	assert.deepEqual([...first.changed], [
		["tv_1", '{"title":"A"}'],
		["tv_2", '{"title":"B"}'],
	]);
	assert.deepEqual(first.kept, ["tv_1", "tv_2"]);

	const again = catalogChanges(cache, saved, 1000);
	assert.equal(again.changed.size, 0);
	assert.deepEqual(again.kept, ["tv_1", "tv_2"]);
	assert.equal(a.counter.times, 1);

	cache.set("tv_1", show("A2").value);
	assert.deepEqual([...catalogChanges(cache, saved, 1000).changed.keys()], ["tv_1"]);
	assert.equal(b.counter.times, 1);

	// Fetched again with the same content: nothing to write
	cache.set("tv_2", show("B").value);
	assert.equal(catalogChanges(cache, saved, 1000).changed.size, 0);
});

test("catalogChanges: gone and too-big shows are dropped once", () => {
	const saved = new Map<string, SavedCatalog>();
	const cache = new Map<string, CatalogShow | null>([
		["tv_1", show("A").value],
		["tv_2", show("B").value],
	]);
	catalogChanges(cache, saved, 50);
	cache.delete("tv_1");
	const big = show("x".repeat(100));
	cache.set("tv_2", big.value);
	const next = catalogChanges(cache, saved, 50);
	assert.deepEqual(next.dropped.sort(), ["tv_1", "tv_2"]);
	assert.deepEqual(next.kept, []);
	const after = catalogChanges(cache, saved, 50);
	assert.deepEqual(after.dropped, []);
	assert.equal(big.counter.times, 1);
});

test("catalogChanges: content is compared, also when its length stays the same", () => {
	const cache = new Map<string, CatalogShow | null>([["tv_1", show("A").value]]);
	// As restored at launch: the saved object and the length of the stored text
	const saved = new Map<string, SavedCatalog>([
		["tv_1", { show: cache.get("tv_1")!, length: '{"title":"A"}'.length }],
	]);
	assert.equal(catalogChanges(cache, saved, 1000).changed.size, 0);

	cache.set("tv_1", show("A").value);
	assert.equal(catalogChanges(cache, saved, 1000).changed.size, 0);
	cache.set("tv_1", show("B").value);
	assert.deepEqual([...catalogChanges(cache, saved, 1000).changed], [["tv_1", '{"title":"B"}']]);
});
