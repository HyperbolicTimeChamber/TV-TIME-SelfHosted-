import { test } from "node:test";
import assert from "node:assert/strict";
import { fillRows, isWideWindow, paneInsets, paneWidthOf, PaneSide, sideOf } from "../src/utils/layout";

test("open foldables and tablets are two-sided, phones never are", () => {
	// Galaxy Z Fold (both ways up), Pixel Fold, a tablet
	for (const [w, h] of [[673, 841], [841, 673], [841, 701], [930, 775], [1280, 800]]) assert.equal(isWideWindow(w, h), true, `${w}x${h}`);
	// Phones upright and sideways, a closed Fold and Flip, an open Fold sharing its screen
	for (const [w, h] of [[360, 780], [412, 915], [915, 412], [344, 882], [260, 512], [336, 841]]) assert.equal(isWideWindow(w, h), false, `${w}x${h}`);
});

test("a page is half the window only when there are two", () => {
	assert.equal(paneWidthOf(673, 841), 336.5);
	assert.equal(paneWidthOf(412, 915), 412);
});

test("a sheet stays on the half that was touched", () => {
	assert.deepEqual(paneInsets(sideOf(100, 700), 700), { left: 0, right: 350 });
	assert.deepEqual(paneInsets(sideOf(600, 700), 700), { left: 350, right: 0 });
	assert.equal(sideOf(350, 700), PaneSide.LEFT);
});

test("the cast grid ends on a full row with View All in it", () => {
	for (let n = 2; n < 40; n++) assert.equal((fillRows(n, 3) + 1) % 3, 0, String(n));
	assert.equal(fillRows(10, 3), 8);
	// Too few for a row: all of them
	assert.equal(fillRows(1, 3), 1);
	assert.equal(fillRows(0, 3), 0);
});
