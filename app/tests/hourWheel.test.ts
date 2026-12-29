import { test } from "node:test";
import assert from "node:assert/strict";
import { HOURS, HOUR_LOOPS, aroundWheel, hourNumber, inHalf, onDrum, restingRow, rowAt } from "../src/utils/hourWheel";

test("the time scroller rests on every hour with a full turn of room both ways", () => {
	const rows = HOURS * HOUR_LOOPS;
	for (let hour = 0; hour < HOURS; hour++) {
		const row = restingRow(hour, HOURS, HOUR_LOOPS);
		assert.equal(rowAt(row * 40, 40, rows) % HOURS, hour);
		assert.ok(row >= HOURS && row < rows - HOURS);
	}
	assert.equal(restingRow(1, 2, 1), 1);
	assert.equal(rowAt(-30, 40, rows), 0);
	assert.equal(rowAt(1e6, 40, rows), rows - 1);
});

test("hours read as on a 12-hour clock, and AM / PM keeps the number", () => {
	assert.deepEqual([0, 1, 11, 12, 13, 23].map(hourNumber), [12, 1, 11, 12, 1, 11]);
	for (let hour = 0; hour < HOURS; hour++) {
		assert.equal(hourNumber(inHalf(hour, 1)), hourNumber(hour));
		assert.equal(inHalf(inHalf(hour, 1), 0), hour % 12);
	}
});

test("labels turn on a drum: flat in the middle, gone round the back, and midnight meets 11 PM", () => {
	const middle = onDrum(0, 90);
	assert.ok(middle.y === 0 && Math.abs(middle.turn) === 0 && middle.seen === 1);
	const above = onDrum(-72, 90);
	const below = onDrum(72, 90);
	assert.ok(above.y > -72 && above.y < -36 && Math.abs(above.y + below.y) < 1e-9);
	assert.ok(below.seen > 0 && below.seen < 1);
	assert.equal(onDrum(200, 90).seen, 0);
	assert.equal(aroundWheel(23 * 36, 24 * 36), -36);
	assert.equal(aroundWheel(-36 * 24 * 10 + 36, 24 * 36), 36);
});
