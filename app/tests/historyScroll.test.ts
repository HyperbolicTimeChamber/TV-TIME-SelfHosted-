import { test } from "node:test";
import assert from "node:assert/strict";
import { HISTORY_REVEAL_ROWS, historyStep, nearOldest } from "../src/utils/historyScroll";

test("older rows are wanted within two screens of the oldest, only by someone scrolling up into the history", () => {
	assert.equal(nearOldest(1000, 700, 3000), true);
	assert.equal(nearOldest(1500, 700, 3000), false);
	// A short history: opening the list, or scrolling down, is near its top too
	assert.equal(nearOldest(600, 700, 600), false);
	assert.equal(nearOldest(900, 700, 600), false);
	assert.equal(nearOldest(500, 700, 600), true);
	assert.equal(nearOldest(0, 700, 0), false, "not measured yet");
});

test("rows join only while the list stands still; loading goes on ahead", () => {
	const s = { near: true, still: true, hidden: 0, hasMore: true, loading: false, gaveUp: false };
	assert.deepEqual(historyStep(s), { reveal: false, load: true });
	assert.deepEqual(historyStep({ ...s, still: false, hidden: 5 }), { reveal: false, load: true });
	assert.deepEqual(historyStep({ ...s, hidden: HISTORY_REVEAL_ROWS }), { reveal: true, load: false });
	assert.deepEqual(historyStep({ ...s, loading: true, hidden: 5 }), { reveal: true, load: false });
	assert.deepEqual(historyStep({ ...s, gaveUp: true }), { reveal: false, load: false });
	assert.deepEqual(historyStep({ ...s, hasMore: false }), { reveal: false, load: false });
	assert.deepEqual(historyStep({ ...s, near: false, hidden: 50 }), { reveal: false, load: false });
});
