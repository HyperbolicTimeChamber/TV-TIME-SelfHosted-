import { test } from "node:test";
import assert from "node:assert/strict";
import {
	PULL_HOLD,
	PULL_ROOM,
	PULL_TRIGGER,
	loadsOnRelease,
	pulledBy,
	restOffset,
} from "../src/utils/pullForOlder";

test("pulled only inside the room above the first row", () => {
	assert.equal(pulledBy(PULL_ROOM + 500), 0);
	assert.equal(pulledBy(PULL_ROOM), 0);
	assert.equal(pulledBy(PULL_ROOM - 30), 30);
	assert.equal(pulledBy(-40), PULL_ROOM, "iOS bounce past the very top");
});

test("loads only when let go far enough: a small pull, or one pushed back, doesn't", () => {
	assert.equal(loadsOnRelease(PULL_ROOM - PULL_TRIGGER), true);
	assert.equal(loadsOnRelease(0), true);
	assert.equal(loadsOnRelease(PULL_ROOM - PULL_TRIGGER + 1), false);
	assert.equal(loadsOnRelease(PULL_ROOM), false);
	assert.equal(loadsOnRelease(2000), false);
});

test("never rests in the room: closes, or keeps the spinner's part open while loading", () => {
	assert.equal(restOffset(20, false), PULL_ROOM);
	assert.equal(restOffset(20, true), PULL_ROOM - PULL_HOLD);
	assert.equal(restOffset(PULL_ROOM, false), null);
	assert.equal(restOffset(900, false), null);
	assert.equal(restOffset(900, true), null);
});
