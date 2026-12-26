import { test } from "node:test";
import assert from "node:assert/strict";
import { SIDE_GAP, SIDE_SCALE, depthOf, sideShift } from "../src/utils/carouselDepth";

test("a shrunk side card moves in until only the gap is left", () => {
	const cardW = 340;
	const shrunkBy = (cardW * (1 - SIDE_SCALE)) / 2;
	assert.ok(Math.abs(shrunkBy - sideShift(cardW) - SIDE_GAP) < 1e-9);
	assert.equal(sideShift(10), 0);
});

test("depth: none in the centre, full from one step away, either side", () => {
	assert.equal(depthOf(0), 0);
	assert.equal(depthOf(-0.4), 0.4);
	assert.equal(depthOf(1), 1);
	assert.equal(depthOf(-3), 1);
});
