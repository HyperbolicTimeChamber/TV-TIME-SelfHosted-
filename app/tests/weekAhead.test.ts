import assert from "node:assert/strict";
import { test } from "node:test";
import { DigestLayout, WEEK_STRIP_DAYS } from "../src/enums";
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

test("under a day's posters: its episode, or how many; a premiere, a finale and a movie say so", () => {
	const codes = (entries: WeekEntry[]) => strip(entries).days.map((d) => d.code);
	assert.deepEqual(codes([out("A", 1, 2, 4)]), ["S2 E4"]);
	assert.deepEqual(codes([out("A", 1, 2, 5), out("A", 1, 2, 4), out("A", 1, 2, 6)]), ["S2 E4–6"]);
	assert.deepEqual(codes([out("A", 1, 2, 4), out("A", 1, 2, 7)]), ["2 episodes"]);
	assert.deepEqual(codes([out("A", 1, 1, 1), out("B", 2, 3, 8, { last: true }), out("C", 3)]), ["Premiere", "Finale", "Movie"]);
	assert.deepEqual(codes([out("A", 1, 1, 1), out("B", 1, 2, 3), out("B", 1, 2, 4)]), ["3 episodes"]);
	assert.deepEqual(codes(Array.from({ length: 12 }, (_, i) => out(`T${i}`, 1, 1, 2))), ["12 eps"]);
	// A one-episode season is a premiere; episode 1 of the specials isn't
	assert.deepEqual(codes([out("A", 1, 4, 1, { last: true }), out("B", 2, 0, 1)]), ["Premiere", "S0 E1"]);
});

test("titles of one day share it, in the order they are out", () => {
	const [day, next] = strip([out("Film", 1, undefined, undefined, { at: NOW + 24 * 3600_000 }), out("A", 1, 1, 2), out("B", 2, 1, 2)]).days;
	assert.deepEqual([day.day, day.date, day.tiles.map((t) => t.name)], ["Mon", "28", ["Film", "A"]]);
	assert.deepEqual([day.names, day.detail], ["Film, A", "1 episode and 1 movie"]);
	assert.deepEqual([next.day, next.names, next.detail], ["Tue", "B", "S1 E2 · 8:00 pm"]);
});

test("the strip has a column per day, the last for the count once they don't all fit", () => {
	const days = (n: number) => strip(Array.from({ length: n }, (_, i) => out(`T${i}`, 1 + i, 1, 2)));
	assert.equal(days(WEEK_STRIP_DAYS).days.length, WEEK_STRIP_DAYS);
	assert.equal(days(WEEK_STRIP_DAYS + 1).days.length, WEEK_STRIP_DAYS - 1);
	assert.equal(days(7).total, 7);
	// All on one day: a pile of three, and the count says the rest
	const busy = strip(Array.from({ length: 8 }, (_, i) => out(`T${i}`, 1, 1, 2)));
	assert.deepEqual([busy.days.length, busy.days[0].tiles.length, busy.days[0].count, busy.days[0].code], [1, 3, 8, "8 episodes"]);
});

test("the day list shows three days and counts every title", () => {
	const card = list([1, 2, 3, 4, 5].map((n) => out(`T${n}`, n, 1, 2)));
	assert.deepEqual(card.days.map((d) => d.day), ["Mon", "Tue", "Wed"]);
	assert.equal(card.total, 5);
});

test("the words say how much there is and when it starts", () => {
	assert.equal(weekAhead([out("A", 1, 1, 2)], DigestLayout.STRIP, NOW).body, "1 episode · tomorrow");
	assert.equal(weekAhead([out("A", 3), out("B", 4)], DigestLayout.STRIP, NOW).body, "2 movies · first on Wed");
});

test("the card style is saved; an unknown one is the day list", () => {
	const saved = (weekLayout: unknown) => parseNotifyPrefs(JSON.stringify({ look: { weekLayout } })).look.weekLayout;
	assert.equal(saved(DigestLayout.STRIP), DigestLayout.STRIP);
	assert.equal(saved("grid"), DigestLayout.DAYS);
	assert.equal(saved(undefined), DigestLayout.DAYS);
});
