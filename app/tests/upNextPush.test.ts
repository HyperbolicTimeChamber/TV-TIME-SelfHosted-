import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_RUN, inUpNext, pushedBy } from "../src/utils/upNextPush";

test("What's Up Next moves by what the list has really scrolled, never past the new row's room", () => {
	const run = { from: 500, by: 116 };
	assert.equal(pushedBy(run, 500), 0);
	assert.equal(pushedBy(run, 540), 40);
	assert.equal(pushedBy(run, 616), 116);
	assert.equal(pushedBy(run, 900), 116);
	assert.equal(pushedBy(run, 300), 0, "an offset from before the run");
	assert.equal(pushedBy(NO_RUN, 900), 0);
});

test("the heading, its cards and the caught-up card stay still; the history doesn't", () => {
	assert.equal(inUpNext("section_What's Up Next"), true);
	assert.equal(inUpNext("show_123"), true);
	assert.equal(inUpNext("caughtUp"), true);
	assert.equal(inUpNext("section_Previously Watched"), false);
	assert.equal(inUpNext("watched_1"), false);
	assert.equal(inUpNext("movie_1"), false);
	assert.equal(inUpNext(undefined), false);
});
