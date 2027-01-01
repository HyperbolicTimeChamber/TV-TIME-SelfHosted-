import { test } from "node:test";
import assert from "node:assert/strict";
import { countsAfterMark, skipAheadLabel, skipAheadRange } from "../src/utils/skipAhead";

const season = (s: number, n: number) =>
	Array.from({ length: n }, (_, i) => ({ season: s, episode: i + 1 }));
const one = season(1, 6);
const two = [...season(1, 3), ...season(2, 3)];
const keys = (refs: Array<{ season: number; episode: number }>) =>
	refs.map((r) => `${r.season}-${r.episode}`);

test("starts after an episode saved since the pointer was read", () => {
	const counts = new Map([["S01E03", 1]]);
	const range = skipAheadRange(
		one,
		{ season: 1, episode: 3 },
		{ season: 1, episode: 6 },
		counts,
		0,
	);
	assert.deepEqual(keys(range), ["1-4", "1-5", "1-6"]);
	assert.equal(skipAheadLabel(range, { season: 1, episode: 6 }), "E04–E06");
});

test("leaves out an episode watched out of order in the middle", () => {
	const counts = new Map([["S01E04", 1]]);
	const range = skipAheadRange(
		one,
		{ season: 1, episode: 3 },
		{ season: 1, episode: 5 },
		counts,
		0,
	);
	assert.deepEqual(keys(range), ["1-3", "1-5"]);
	assert.equal(skipAheadLabel(range, { season: 1, episode: 5 }), "E03–E05");
});

test("names both seasons across them; no pointer starts at the first episode", () => {
	const target = { season: 2, episode: 2 };
	const range = skipAheadRange(two, { season: 1, episode: 2 }, target, new Map(), 0);
	assert.deepEqual(keys(range), ["1-2", "1-3", "2-1", "2-2"]);
	assert.equal(skipAheadLabel(range, target), "S01E02–S02E02");
	assert.equal(skipAheadRange(two, null, target, new Map(), 0).length, 5);
});

test("in a rewatch counts only this run's watches as done", () => {
	const counts = new Map([
		["S01E01", 2],
		["S01E02", 2],
		["S01E03", 1],
		["S01E04", 1],
	]);
	const target = { season: 1, episode: 4 };
	const range = skipAheadRange(one, { season: 1, episode: 1 }, target, counts, 1);
	assert.deepEqual(keys(range), ["1-3", "1-4"]);
	assert.equal(skipAheadLabel(range, target), "E03–E04");
});

test("a single episode is named alone", () => {
	const target = { season: 1, episode: 2 };
	const range = skipAheadRange(one, target, target, new Map(), 0);
	assert.deepEqual(keys(range), ["1-2"]);
	assert.equal(skipAheadLabel(range, target), "E02");
});

test("does not count an episode twice", () => {
	const prev = new Map([
		["S01E01", 2],
		["S01E02", 1],
	]);
	const next = countsAfterMark(prev, season(1, 3), 1);
	assert.deepEqual(
		[...next],
		[
			["S01E01", 2],
			["S01E02", 2],
			["S01E03", 1],
		],
	);
	assert.equal(prev.get("S01E02"), 1);
});
