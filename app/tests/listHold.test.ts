import { test } from "node:test";
import assert from "node:assert/strict";
import { HoldSource, LIST_HOLD_MAX_MS, LIST_QUIET_MS } from "../src/enums";
import { createListHold } from "../src/utils/listHold";
import { steadyList } from "../src/utils/steadyList";

const card = (tmdbId: number, ep = 1) => ({ type: "show", card: { tmdbId, ep } });
const header = { type: "sectionHeader", title: "What's Up Next" };
const watched = (id: string) => ({ type: "watchedEpisode", id });
type Row = { type: string; title?: string; id?: string; card?: { tmdbId: number; ep: number } };
const ids = (list: Row[]) => list.flatMap((i) => (i.card ? [i.card.tmdbId] : []));
const steady = (shown: Row[], next: Row[], own: number[] = []) =>
	steadyList(shown, next, new Set(own));

test("held while a finger is down, then for a moment after", () => {
	let t = 0;
	const hold = createListHold(() => t);
	assert.equal(hold.quietIn(), 0);
	hold.start(HoldSource.TOUCH);
	t = 5000;
	assert.ok(hold.quietIn() > 0);
	hold.end(HoldSource.TOUCH);
	t += LIST_QUIET_MS - 1;
	assert.equal(hold.quietIn(), 1);
	t += 1;
	assert.equal(hold.quietIn(), 0);
});

test("a swipe taking the touch over still holds", () => {
	let t = 0;
	const hold = createListHold(() => t);
	hold.start(HoldSource.TOUCH);
	hold.start(HoldSource.SWIPE);
	hold.end(HoldSource.TOUCH);
	t = LIST_QUIET_MS * 3;
	assert.ok(hold.quietIn() > 0);
});

test("an end that never came doesn't hold for good; one that never started holds nothing", () => {
	let t = 0;
	const hold = createListHold(() => t);
	hold.end(HoldSource.SCROLL);
	assert.equal(hold.quietIn(), 0);
	hold.start(HoldSource.SCROLL);
	t = LIST_HOLD_MAX_MS;
	assert.equal(hold.quietIn(), 0);
});

test("the clock set back doesn't hold the list", () => {
	let t = 1e9;
	const hold = createListHold(() => t);
	hold.start(HoldSource.TOUCH);
	t = 0;
	assert.equal(hold.quietIn(), 0);
	hold.start(HoldSource.TOUCH);
	t = 1e9;
	hold.end(HoldSource.TOUCH);
	t = 0;
	assert.equal(hold.quietIn(), 0);
});

test("the sync's new and reordered cards wait; content updates in place", () => {
	const shown = [header, card(1), card(2), card(3)];
	const next = [header, card(9), card(3, 2), card(1), card(2)];
	const { list, gone } = steady(shown, next);
	assert.deepEqual(ids(list), [1, 2, 3]);
	assert.equal(list[3], next[2]);
	assert.equal(gone.size, 0);
});

test("a card that left stays, marked as gone, under its header", () => {
	const { list, gone } = steady([header, card(1)], [watched("a")]);
	assert.deepEqual(list, [watched("a"), header, card(1)]);
	assert.deepEqual([...gone], [1]);
});

test("the user's own mark lands at once: lifted to the top, or off the list", () => {
	const shown = [header, card(1), card(2), card(3)];
	assert.deepEqual(
		ids(steady(shown, [header, card(3, 2), card(9), card(1), card(2)], [3]).list),
		[3, 1, 2],
	);
	const off = steady(shown, [header, card(9), card(1), card(3)], [2]);
	assert.deepEqual(ids(off.list), [1, 3]);
	assert.equal(off.gone.size, 0);
});

test("a card the user's unwatch brings back takes its place among the ones drawn", () => {
	const shown = [header, card(1), card(2), card(3)];
	assert.deepEqual(
		ids(steady(shown, [header, card(1), card(2), card(7), card(9), card(3)], [7]).list),
		[1, 2, 7, 3],
	);
});

test("history rows still come in; nothing held back gives the same list", () => {
	const shown = [header, card(1), card(2)];
	const next = [watched("a"), header, card(1), card(2)];
	assert.equal(steady(shown, next).list, next);
	const held = steady(shown, [watched("a"), header, card(2), card(1)]).list;
	assert.deepEqual(held[0], watched("a"));
	assert.deepEqual(ids(held), [1, 2]);
});
