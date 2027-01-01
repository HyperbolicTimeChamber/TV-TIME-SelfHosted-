import { test } from "node:test";
import assert from "node:assert/strict";
import { holdKey, oncePerKey, writeKey, type PendingWrites } from "../src/utils/savingMarks";

const KEY = writeKey(1, 1, 3);

test("a repeat while an episode saves gets the same answer, without a second write", async () => {
	const writes: PendingWrites = new Map();
	let calls = 0;
	let finish: (saved: boolean) => void = () => {};
	const write = () => {
		calls++;
		return new Promise<boolean>((resolve) => (finish = resolve));
	};
	const first = oncePerKey(writes, KEY, write);
	const second = oncePerKey(writes, KEY, write);
	assert.equal(calls, 1);
	finish(true);
	assert.deepEqual(await Promise.all([first, second]), [true, true]);
	assert.equal(writes.size, 0);
});

test("a failed write lets go of its episode", async () => {
	const writes: PendingWrites = new Map();
	await assert.rejects(oncePerKey(writes, KEY, () => Promise.reject(new Error("no"))));
	assert.equal(writes.size, 0);
});

test("a batch's hold answers a single mark of the same episode", async () => {
	const writes: PendingWrites = new Map();
	const release = holdKey(writes, KEY);
	const single = oncePerKey(writes, KEY, () => assert.fail("written twice"));
	release(true);
	assert.equal(await single, true);
	assert.equal(writes.size, 0);
});
