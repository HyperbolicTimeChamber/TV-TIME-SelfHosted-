import { test } from "node:test";
import assert from "node:assert/strict";
import {
	SWITCH_H,
	SWITCH_PAD,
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
