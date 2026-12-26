import { test } from "node:test";
import assert from "node:assert/strict";
import {
	distanceFromLifted,
	gripAt,
	leadTilt,
	partBy,
	restTilt,
	sideOf,
	wobbleTilt,
} from "../src/utils/dragTilt";

test("grip: -1 left edge, 0 middle, 1 right edge, clamped", () => {
	assert.equal(gripAt(0, 300), -1);
	assert.equal(gripAt(150, 300), 0);
	assert.equal(gripAt(400, 300), 1);
	assert.equal(gripAt(10, 0), 0);
});

test("held in the middle: a fixed resting tilt, no lead", () => {
	for (const grip of [-0.2, 0, 0.2]) {
		assert.equal(sideOf(grip), 0);
		assert.equal(restTilt(grip), restTilt(0));
		assert.equal(Math.abs(leadTilt(grip, 200)), 0);
	}
	assert.notEqual(restTilt(0), 0);
});

test("held at a side: the free side hangs", () => {
	assert.ok(restTilt(0.9) < 0, "held right, left side down (counter-clockwise)");
	assert.ok(restTilt(-0.9) > 0, "held left, right side down (clockwise)");
});

test("dragged: the held side leads, the other trails", () => {
	assert.ok(leadTilt(0.9, 80) > 0, "right side leads down");
	assert.ok(leadTilt(0.9, -80) < 0, "right side leads up");
	assert.ok(leadTilt(-0.9, 80) < 0, "left side leads down");
	assert.ok(leadTilt(0.9, 80) > leadTilt(0.5, 80), "more, the further out it is held");
	assert.ok(leadTilt(1, 1e6) <= 11, "never past the most");
});

test("dragged by the middle: wobbles both ways, still when the finger is", () => {
	const path = Array.from({ length: 40 }, (_, i) => wobbleTilt(0, i * 10, 60));
	assert.ok(Math.max(...path) > 1 && Math.min(...path) < -1, "rocks to both sides");
	assert.ok(Math.max(...path.map(Math.abs)) <= 3, "only a little");
	assert.equal(Math.abs(wobbleTilt(0, 40, 0)), 0, "nothing once the trail caught up");
	assert.equal(wobbleTilt(0.9, 40, 60), 0, "a side hold leads instead");
});

test("rows part around the lifted one, wherever it is over", () => {
	const places = (from: number, to: number) =>
		[0, 1, 2, 3, 4].map((i) => distanceFromLifted(i, from, to));
	assert.deepEqual(places(2, 2), [-2, -1, 0, 1, 2]);
	assert.deepEqual(places(1, 3), [-3, 0, -2, -1, 1]);
	assert.deepEqual(places(3, 0), [1, 2, 3, 0, 4]);
	assert.ok(partBy(1) > partBy(2) && partBy(2) > 0);
	assert.equal(partBy(-1), -partBy(1));
	assert.equal(partBy(0), 0);
	assert.equal(partBy(9), 0);
});
