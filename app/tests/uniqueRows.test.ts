import { test } from "node:test";
import assert from "node:assert/strict";
import { uniqueRows } from "../src/utils/uniqueRows";
import { historyRows } from "../src/utils/watchedHistory";

const row = (id: string, v = 0) => ({ id, v });
const keyOf = (r: { id: string }) => r.id;

test("a repeated row is drawn once, at its last place", () => {
	const rows = [row("e14"), row("e16"), row("e17", 1), row("e17", 2), row("emily")];
	assert.deepEqual(uniqueRows(rows, keyOf), [rows[0], rows[1], rows[3], rows[4]]);
	assert.deepEqual(
		uniqueRows(rows, keyOf, () => true),
		[rows[0], rows[1], rows[2], rows[4]],
	);
});

test("nothing repeats: the same array", () => {
	const rows = [row("a"), row("b")];
	assert.equal(uniqueRows(rows, keyOf), rows);
});

test("history pages: the next page repeating the last row (phone clock vs server) adds nothing", () => {
	const first = [row("e17", 6), row("e16", 6)];
	const next = [row("e16", 5), row("e15", 6)];
	assert.deepEqual(historyRows([first, next]), [first[0], first[1], next[1]]);
	assert.deepEqual(historyRows([]), []);
});
