import { test } from "node:test";
import assert from "node:assert/strict";
import {
	SIDE_GAP,
	SIDE_SCALE,
	depthOf,
	overlapOf,
	sidePose,
	sideShift,
} from "../src/utils/carouselDepth";

test("a shrunk side card moves in until only the gap is left", () => {
	const cardW = 340;
	const shrunkBy = (cardW * (1 - SIDE_SCALE)) / 2;
	assert.ok(Math.abs(shrunkBy - sideShift(cardW) - SIDE_GAP) < 1e-9);
	assert.equal(sideShift(10), 0);
});

test("every step away is smaller and closer to the card before it, in the end under it", () => {
	const cardW = 340;
	const size = (step: number) => cardW * sidePose(step).scale;
	const middle = (step: number) => step * cardW - sideShift(cardW, step);
	const gaps: number[] = [];
	for (const step of [1, 2, 3, 4, 5, 6, 7, 8]) {
		assert.ok(Math.abs(size(step) / size(step - 1) - SIDE_SCALE) < 1e-9);
		const gap = middle(step) - size(step) / 2 - (middle(step - 1) + size(step - 1) / 2);
		gaps.push(gap);
		assert.ok(
			middle(step) + size(step) / 2 > middle(step - 1) + size(step - 1) / 2,
			`step ${step} shows`,
		);
	}
	assert.ok(Math.abs(gaps[0] - SIDE_GAP) < 1e-9);
	assert.ok(Math.abs(gaps[1]) < 1e-9);
	assert.ok(gaps[2] < 0 && gaps[3] < gaps[2]);
	assert.ok(overlapOf(50) < 1);
});

test("a swipe moves cards evenly between steps, the same on both sides", () => {
	assert.deepEqual(sidePose(0), { scale: 1, share: 0, gaps: 0 });
	assert.ok(Math.abs(sidePose(1.5).scale - (sidePose(1).scale + sidePose(2).scale) / 2) < 1e-9);
	assert.deepEqual(sidePose(-1.3), sidePose(1.3));
});

test("depth: none in the centre, full from one step away, either side", () => {
	assert.equal(depthOf(0), 0);
	assert.equal(depthOf(-0.4), 0.4);
	assert.equal(depthOf(1), 1);
	assert.equal(depthOf(-3), 1);
});
