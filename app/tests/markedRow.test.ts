import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutSavingRows } from "../src/utils/markedRow";

const row = (id: string, ms: number) => ({ id, lastWatchedAt: { toMillis: () => ms } });
const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);
const rows = [row("3_S01E05", 900), row("1_S01E04", 500), row("2_S01E01", 100)];
const marked = (before: ReturnType<typeof row> | null) =>
	new Map([[3, { episode: "1-5", id: "3_S01E05", before }]]);

test("a marked row waits while its card is green, and shows once it isn't", () => {
	assert.deepEqual(ids(withoutSavingRows(rows, marked(null), new Map([[3, "1-5"]]))), ["1_S01E04", "2_S01E01"]);
	assert.equal(withoutSavingRows(rows, marked(null), new Map()), rows);
});

test("a rewatched episode's row keeps its old place meanwhile", () => {
	const shown = withoutSavingRows(rows, marked(row("3_S01E05", 200)), new Map([[3, "1-5"]]));
	assert.deepEqual(ids(shown), ["1_S01E04", "3_S01E05", "2_S01E01"]);
});

test("the next mark on the same title doesn't hide the last one's row again", () => {
	assert.equal(withoutSavingRows(rows, marked(null), new Map([[3, "1-6"]])), rows);
});
