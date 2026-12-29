import { test } from "node:test";
import assert from "node:assert/strict";
import { glideEdges } from "../src/utils/pillGlide";

test("the underline sits on its tab at rest, also when the page is pulled past the end", () => {
	assert.deepEqual(glideEdges(0), { start: 0, end: 1 });
	assert.deepEqual(glideEdges(1), { start: 1, end: 2 });
	assert.deepEqual(glideEdges(-0.2), glideEdges(0));
	assert.deepEqual(glideEdges(1.2), glideEdges(1));
});

test("the front edge leads and the back one follows, both ways", () => {
	for (const p of [0.1, 0.3, 0.5, 0.8]) {
		const { start, end } = glideEdges(p);
		assert.ok(end - 1 > p, "going right, the right edge is ahead of the page");
		assert.ok(start < p, "and the left one behind");
		// Going left is the same picture mirrored
		const back = glideEdges(1 - p);
		assert.ok(Math.abs(2 - back.end - start) < 1e-9 && Math.abs(2 - back.start - end) < 1e-9);
	}
	assert.equal(glideEdges(0.5).end - glideEdges(0.5).start, 1.5);
});
