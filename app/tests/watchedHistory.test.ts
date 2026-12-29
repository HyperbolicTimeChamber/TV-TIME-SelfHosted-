import { test } from "node:test";
import assert from "node:assert/strict";
import { coldStartHistory, historyToLoad, revealFrom, safeHistory } from "../src/utils/watchedHistory";

const at = (time: number, id = String(time)) => ({ id, time });
const times = (items: { time: number }[]) => items.map((i) => i.time);

test("safeHistory: both types have more pages → only rows newer than the later oldest", () => {
	const eps = [at(90), at(70), at(50)];
	const movies = [at(80), at(60)];
	assert.deepEqual(times(safeHistory(eps, movies, true, true)), [60, 70, 80, 90]);
});

test("safeHistory: one type exhausted → the other's pages bound the window", () => {
	assert.deepEqual(times(safeHistory([at(90), at(50)], [at(80), at(10)], true, false)), [50, 80, 90]);
	assert.deepEqual(times(safeHistory([], [at(80), at(10)], false, false)), [10, 80]);
	assert.deepEqual(times(safeHistory([], [at(80)], true, false)), []);
});

test("coldStartHistory: a mark that grew the first page past its size isn't in a fresh load", () => {
	// 6 episodes in memory (a mark added one to the first page of 5), 1 movie, both exhausted
	// as far as this session knows — a cold start fetches only the newest 5 episodes
	const eps = [at(100), at(90), at(80), at(70), at(60), at(10)];
	const movies = [at(65)];
	assert.deepEqual(times(safeHistory(eps, movies, false, false)), [10, 60, 65, 70, 80, 90, 100]);
	assert.deepEqual(times(coldStartHistory(eps, movies, false, false, 5, 5)), [60, 65, 70, 80, 90, 100]);
});

test("coldStartHistory: pages already within their size → same rows as the session", () => {
	const eps = [at(100), at(90), at(80)];
	const movies = [at(95), at(20)];
	assert.deepEqual(
		times(coldStartHistory(eps, movies, false, false, 5, 5)),
		times(safeHistory(eps, movies, false, false)),
	);
});

test("coldStartHistory: unsorted input (a rewatch bumped an old row) is ranked by time", () => {
	const eps = [at(50), at(100), at(90), at(80), at(70), at(60)];
	assert.deepEqual(times(coldStartHistory(eps, [], false, false, 5, 5)), [60, 70, 80, 90, 100]);
});

test("historyToLoad: only the type the shown history waits for", () => {
	const both = { episodes: true, movies: true };
	assert.deepEqual(historyToLoad([at(90), at(70)], [at(80), at(20)], true, true), { episodes: true, movies: false });
	assert.deepEqual(historyToLoad([at(90), at(10)], [at(80), at(20)], true, true), { episodes: false, movies: true });
	assert.deepEqual(historyToLoad([at(50)], [at(50)], true, true), both);
	assert.deepEqual(historyToLoad([at(90)], [at(80)], false, true), { episodes: false, movies: true });
	assert.deepEqual(historyToLoad([], [at(80)], true, true), { episodes: true, movies: false });
	assert.deepEqual(historyToLoad([], [], false, false), { episodes: false, movies: false });
});

test("each load brings older rows into the shown history, to the very first", () => {
	const all = { eps: Array.from({ length: 60 }, (_, i) => at(1000 - i * 3)), movies: Array.from({ length: 12 }, (_, i) => at(995 - i * 40)) };
	let e = 20;
	let m = 5;
	let shown = 0;
	for (let loads = 0; ; loads++) {
		assert.ok(loads < 20);
		const more = [e < all.eps.length, m < all.movies.length] as const;
		const rows = safeHistory(all.eps.slice(0, e), all.movies.slice(0, m), ...more);
		assert.ok(rows.length > shown || loads === 0);
		shown = rows.length;
		if (!more[0] && !more[1]) break;
		const next = historyToLoad(all.eps.slice(0, e), all.movies.slice(0, m), ...more);
		if (next.episodes) e += 20;
		if (next.movies) m += 5;
	}
	assert.equal(shown, 72);
});

test("revealFrom: lets in that many older rows, or all there are", () => {
	const rows = [10, 20, 30, 40, 50].map((t) => at(t));
	assert.equal(revealFrom(rows, 40, 2), 20);
	assert.equal(revealFrom(rows, 20, 20), 10);
	assert.equal(revealFrom(rows, 10, 20), 10);
	// The oldest one shown was unwatched meanwhile
	assert.equal(revealFrom(rows, 35, 1), 30);
	assert.equal(revealFrom([], 35, 1), 35);
});
