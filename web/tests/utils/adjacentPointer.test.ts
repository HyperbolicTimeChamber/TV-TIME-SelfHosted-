import { describe, expect, it } from "vitest";
import { adjacentPointer, type EpisodeRef } from "@app/utils/trackingAdvance";

const ep = (episode: number) => ({ season: 3, episode });
const order: EpisodeRef[] = [1, 2, 3, 4].map(ep);

describe("adjacentPointer (watchlist: pointer known, episode counts not)", () => {
	it.each([
		{ name: "− un-finishing the episode right before the pointer moves it back (rewatch 1, run 2)", pointer: 4, on: 3, from: 2, to: 1, run: 2, moves: 3 },
		{ name: "− when the pointer isn't the next episode leaves it", pointer: 4, on: 2, from: 2, to: 1, run: 2, moves: null },
		{ name: "− of an extra watch (still at the run) leaves it", pointer: 4, on: 3, from: 3, to: 2, run: 2, moves: null },
		{ name: "+ finishing the pointer episode moves it to the next", pointer: 3, on: 3, from: 1, to: 2, run: 2, moves: 4 },
		{ name: "+ on an episode that isn't the pointer leaves it", pointer: 4, on: 3, from: 1, to: 2, run: 2, moves: null },
		{ name: "first watch: unwatching the episode before the pointer moves it back", pointer: 4, on: 3, from: 1, to: 0, run: 1, moves: 3 },
		{ name: "last episode has no next → no move", pointer: 4, on: 4, from: 1, to: 2, run: 2, moves: null },
	])("$name", ({ pointer, on, from, to, run, moves }) => {
		expect(adjacentPointer(order, ep(pointer), ep(on), from, to, run)).toEqual(moves && ep(moves));
	});
});
