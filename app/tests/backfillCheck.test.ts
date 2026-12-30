import { test } from "node:test";
import assert from "node:assert/strict";
import { cardEpisodeKey, skipsUnwatched } from "../src/utils/backfillCheck";

const ep = (season: number, episode: number) => ({ season, episode });
const EPISODES = [ep(1, 1), ep(1, 2), ep(1, 3), ep(2, 1)];
const watched = (...refs: { season: number; episode: number }[]) =>
	new Map(refs.map((r) => [cardEpisodeKey(r.season, r.episode), 1]));

test("the next episode, an earlier one, or no next one at all is marked without asking", () => {
	assert.equal(skipsUnwatched(ep(1, 2), ep(1, 2), EPISODES, new Map(), 0), false);
	assert.equal(skipsUnwatched(ep(1, 1), ep(1, 2), EPISODES, new Map(), 0), false);
	assert.equal(skipsUnwatched(ep(2, 1), null, EPISODES, new Map(), 0), false);
});

test("skipping over unwatched episodes asks, across seasons too", () => {
	assert.equal(skipsUnwatched(ep(1, 3), ep(1, 1), EPISODES, new Map(), 0), true);
	assert.equal(skipsUnwatched(ep(2, 1), ep(1, 3), EPISODES, new Map(), 0), true);
});

test("episodes in between that are watched already don't ask", () => {
	const seen = watched(ep(1, 1), ep(1, 2));
	assert.equal(skipsUnwatched(ep(1, 3), ep(1, 1), EPISODES, seen, 0), false);
});

test("in a rewatch, watches from earlier runs don't count", () => {
	const seen = watched(ep(1, 1), ep(1, 2));
	assert.equal(skipsUnwatched(ep(1, 3), ep(1, 1), EPISODES, seen, 1), true);
});

test("the card's key is the one its watched counts use", () => {
	assert.equal(cardEpisodeKey(1, 2), "S01E02");
});
