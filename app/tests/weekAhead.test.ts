import assert from "node:assert/strict";
import { test } from "node:test";
import { DigestLayout, WEEK_STRIP_TILES } from "../src/enums";
import { parseNotifyPrefs } from "../src/utils/notifyConfig";
import { weekAhead, type WeekEntry } from "../src/utils/weekAhead";

/** Sunday 27 Dec 2026, 9:00 */
const NOW = new Date(2026, 11, 27, 9).getTime();
const out = (title: string, inDays: number, season?: number, episode?: number, more: Partial<WeekEntry> = {}): WeekEntry => ({
	docId: title,
	title,
	at: new Date(2026, 11, 27 + inDays, 20).getTime(),
	timed: season != null,
	season,
	episode,
	...more,
});
const strip = (entries: WeekEntry[]) => weekAhead(entries, DigestLayout.STRIP, NOW).card;
const list = (entries: WeekEntry[]) => weekAhead(entries, DigestLayout.DAYS, NOW).card;

test("a show's episodes of one day are one tile; a premiere, a finale and a movie say so", () => {
	const codes = (entries: WeekEntry[]) => strip(entries).days.flatMap((d) => d.tiles.map((t) => t.code));
	assert.deepEqual(codes([out("A", 1, 2, 4)]), ["S2 E4"]);
	assert.deepEqual(codes([out("A", 1, 2, 5), out("A", 1, 2, 4), out("A", 1, 2, 6)]), ["S2 E4–6"]);
	assert.deepEqual(codes([out("A", 1, 2, 4), out("A", 1, 2, 7)]), ["2 episodes"]);
	assert.deepEqual(codes([out("A", 1, 1, 1), out("B", 2, 3, 8, { last: true }), out("C", 3)]), ["Premiere", "Finale", "Movie"]);
	// A one-episode season is a premiere; episode 1 of the specials isn't
	assert.deepEqual(codes([out("A", 1, 4, 1, { last: true }), out("B", 2, 0, 1)]), ["Premiere", "S0 E1"]);
});

test("titles of one day share it, in the order they are out", () => {
	const [day, next] = strip([out("Film", 1, undefined, undefined, { at: NOW + 24 * 3600_000 }), out("A", 1, 1, 2), out("B", 2, 1, 2)]).days;
	assert.deepEqual([day.day, day.date, day.tiles.map((t) => t.name)], ["Mon", "28", ["Film", "A"]]);
	assert.deepEqual([day.names, day.detail], ["Film, A", "1 episode and 1 movie"]);
	assert.deepEqual([next.day, next.names, next.detail], ["Tue", "B", "S1 E2 · 8:00 pm"]);
});

test("the strip keeps its last place for the count once the titles don't all fit", () => {
	const days = (n: number) => strip(Array.from({ length: n }, (_, i) => out(`T${i}`, 1 + (i % 7), 1, 2)));
	const tiles = (n: number) => days(n).days.reduce((sum, d) => sum + d.tiles.length, 0);
	assert.equal(tiles(WEEK_STRIP_TILES), WEEK_STRIP_TILES);
	assert.equal(tiles(WEEK_STRIP_TILES + 1), WEEK_STRIP_TILES - 1);
	assert.equal(days(9).total, 9);
	// All on one day: its row of posters is cut, its count isn't
	const busy = strip(Array.from({ length: 8 }, (_, i) => out(`T${i}`, 1, 1, 2)));
	assert.deepEqual([busy.days.length, busy.days[0].tiles.length, busy.days[0].count], [1, 4, 8]);
});

test("the day list shows three days and counts every title", () => {
	const card = list([1, 2, 3, 4, 5].map((n) => out(`T${n}`, n, 1, 2)));
	assert.deepEqual(card.days.map((d) => d.day), ["Mon", "Tue", "Wed"]);
	assert.equal(card.total, 5);
});

test("the words say how much there is and when it starts", () => {
	assert.equal(weekAhead([out("A", 1, 1, 2)], DigestLayout.STRIP, NOW).body, "1 episode · first tomorrow");
	assert.equal(weekAhead([out("A", 3), out("B", 4)], DigestLayout.STRIP, NOW).body, "2 movies · first on Wed");
});

test("the card style is saved; an unknown one is the poster strip", () => {
	const saved = (weekLayout: unknown) => parseNotifyPrefs(JSON.stringify({ look: { weekLayout } })).look.weekLayout;
	assert.equal(saved(DigestLayout.DAYS), DigestLayout.DAYS);
	assert.equal(saved("grid"), DigestLayout.STRIP);
	assert.equal(saved(undefined), DigestLayout.STRIP);
});
