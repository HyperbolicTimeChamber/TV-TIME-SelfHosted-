import { test } from "node:test";
import assert from "node:assert/strict";
import {
	SWITCH_H,
	SWITCH_LEAD,
	SWITCH_PAD,
	SWITCH_TRAIL,
	SWITCH_TRAIL_DELAY_MS,
	SWITCH_W,
	THUMB,
	thumbEdges,
	thumbHeight,
} from "../src/utils/squashSwitch";

test("the thumb rests inside the track at either end", () => {
	assert.deepEqual(thumbEdges(false), { left: SWITCH_PAD, right: SWITCH_PAD + THUMB });
	assert.equal(thumbEdges(true).right, SWITCH_W - SWITCH_PAD);
	assert.equal(thumbEdges(true).right - thumbEdges(true).left, THUMB);
});

test("round at rest, thinner stretched, fuller squashed, never out of the track", () => {
	assert.equal(thumbHeight(THUMB), 1);
	assert.ok(thumbHeight(THUMB * 1.4) < 1);
	assert.ok(thumbHeight(THUMB * 0.9) > 1);
	assert.ok(thumbHeight(1) * THUMB <= SWITCH_H);
	assert.ok(thumbHeight(500) > 0.5);
});

test("a switch visibly stretches, then squashes, then settles round", () => {
	const travel = SWITCH_W - 2 * SWITCH_PAD - THUMB;
	const dt = 0.001;
	const front = { x: 0, v: 0 };
	const back = { x: 0, v: 0 };
	const step = (edge: typeof front, s: { stiffness: number; damping: number }) => {
		edge.v += (s.stiffness * (travel - edge.x) - s.damping * edge.v) * dt;
		edge.x += edge.v * dt;
	};
	const widths: number[] = [];
	for (let ms = 0; ms < 1000; ms++) {
		step(front, SWITCH_LEAD);
		if (ms >= SWITCH_TRAIL_DELAY_MS) step(back, SWITCH_TRAIL);
		widths.push(THUMB + front.x - back.x);
		assert.ok(front.x <= travel + 0.1);
	}
	assert.ok(Math.max(...widths) > THUMB * 1.4);
	assert.ok(Math.min(...widths) < THUMB * 0.8);
	assert.ok(Math.abs(widths[widths.length - 1] - THUMB) < 0.5);
});
