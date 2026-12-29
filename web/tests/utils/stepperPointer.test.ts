import { describe, expect, it } from "vitest";
import { WatchStatus } from "@app/enums";
import { epKey, firstSkippedBefore, stepperPointer, type EpisodeRef } from "@app/utils/trackingAdvance";

const ep = (episode: number) => ({ season: 1, episode });
const order: EpisodeRef[] = [1, 2, 3, 4].map(ep);
const countsOf = (counts: number[]) => new Map(counts.map((n, i) => [epKey(1, i + 1), n]));

const watching = (next: number) => ({ status: WatchStatus.WATCHING, nextEpisode: ep(next) });
// Rewatch 1 (run 2): E1 rewatched (2), pointer on E2 (1)
const rewatching = { status: WatchStatus.REWATCHING, nextEpisode: ep(2) };
const done = { status: WatchStatus.COMPLETED, nextEpisode: null };

describe("stepperPointer", () => {
	it.each([
		{ name: "+ that finishes the episode in the first watch moves the pointer to the next", counts: [1, 0, 0, 0], tracking: watching(2), on: 2, from: 0, to: 1, moves: 3 },
		{ name: "+ past the run (extra watch) leaves the pointer", counts: [1, 1, 0, 0], tracking: watching(2), on: 2, from: 1, to: 2, moves: null },
		{ name: "+ when the next episode is already watched in this run leaves the pointer", counts: [1, 0, 1, 0], tracking: watching(2), on: 2, from: 0, to: 1, moves: null },
		{ name: "+ in a rewatch: reaching the run level with the next one below it moves on", counts: [2, 1, 1, 1], tracking: rewatching, on: 2, from: 1, to: 2, moves: 3 },
		{ name: "− that un-finishes the episode moves the pointer back to it", counts: [1, 1, 0, 0], tracking: watching(3), on: 2, from: 1, to: 0, moves: 2 },
		{ name: "− when the next episode is already watched in this run leaves the pointer", counts: [1, 1, 1, 0], tracking: watching(4), on: 2, from: 1, to: 0, moves: null },
		{ name: "− of an extra watch (still at the run level after) leaves the pointer", counts: [1, 2, 0, 0], tracking: watching(2), on: 2, from: 2, to: 1, moves: null },
		{ name: "last episode has no next → no move", counts: [1, 1, 1, 0], tracking: watching(2), on: 4, from: 0, to: 1, moves: null },
		{ name: "completed show → no move", counts: [1, 1, 1, 1], tracking: done, on: 2, from: 1, to: 2, moves: null },
	])("$name", ({ counts, tracking, on, from, to, moves }) => {
		expect(stepperPointer(order, countsOf(counts), tracking, ep(on), from, to)).toEqual(moves && ep(moves));
	});

	it("+ ahead of the pointer moves it, and the speedster check finds the skipped episodes", () => {
		// First watch, E1 watched, pointer on E2; + on E3 (E4 still unwatched)
		const counts = countsOf([1, 0, 0, 0]);
		expect(stepperPointer(order, counts, watching(2), ep(3), 0, 1)).toEqual(ep(4));
		expect(firstSkippedBefore(order, counts, watching(2), ep(3))).toEqual({ firstSkipped: 2, level: 1 });
	});

	it("+ on the pointer episode itself never asks", () => {
		expect(firstSkippedBefore(order, countsOf([1, 0, 0, 0]), watching(2), ep(2))).toBeNull();
	});
});
