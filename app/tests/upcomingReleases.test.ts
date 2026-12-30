import { test } from "node:test";
import assert from "node:assert/strict";
import {
	daysBetween,
	groupReleases,
	mergeReleases,
	releaseBadge,
	toRelease,
	trimUpcoming,
	upcomingWindow,
	type UpcomingRelease,
} from "../src/utils/upcomingReleases";
import { MediaType, QueryKey } from "../src/enums";

/** A Wednesday: this week ends 3 Jan, next week 10 Jan */
const TODAY = "2026-12-30";

const headings = (dates: string[], today = TODAY) =>
	groupReleases(
		dates.map((releaseOn) => ({ releaseOn })),
		today,
	).map((s) => [s.title, s.range, s.items.length]);

test("a window is 30 days, across a year end", () => {
	assert.deepEqual(upcomingWindow("2026-12-31"), { start: "2026-12-31", end: "2027-01-29" });
});

test("days are calendar days: clock changes and year ends don't shift them", () => {
	assert.equal(daysBetween(TODAY, "2027-01-08"), 9);
	// Spring forward / fall back in Europe, the US and New Zealand
	assert.equal(daysBetween("2027-03-13", "2027-03-15"), 2);
	assert.equal(daysBetween("2027-03-27", "2027-03-29"), 2);
	assert.equal(daysBetween("2027-09-25", "2027-09-27"), 2);
	assert.equal(daysBetween("2027-10-30", "2027-11-08"), 9);
});

test("sections: this week, next week, later in the month, then months (year when it isn't this one)", () => {
	assert.deepEqual(
		headings([
			"2027-01-01",
			"2027-01-03",
			"2027-01-04",
			"2027-01-10",
			"2027-01-11",
			"2027-01-31",
			"2027-02-03",
			"2027-03-01",
		]),
		[
			["This Week", "30 Dec – 3 Jan", 2],
			["Next Week", "4 – 10 Jan", 2],
			["Later in January", "11 – 31 Jan", 2],
			["February 2027", "", 1],
			["March 2027", "", 1],
		],
	);
});

test("sections: empty ones are left out; a month of this year has no year", () => {
	assert.deepEqual(headings(["2026-05-28", "2026-07-02"], "2026-05-06"), [
		["Later in May", "18 – 31 May", 1],
		["July", "", 1],
	]);
	// On a Sunday nothing is left of this week: the next one starts tomorrow
	assert.deepEqual(headings(["2027-01-04"], "2027-01-03"), [["Next Week", "4 – 10 Jan", 1]]);
	// Next week reaching into the next month: "later" is that month's rest
	assert.deepEqual(headings(["2026-07-01", "2026-07-20"], "2026-06-24"), [
		["Next Week", "29 Jun – 5 Jul", 1],
		["Later in July", "6 – 31 Jul", 1],
	]);
});

test("the card's wait: tomorrow, days, weeks from 5 weeks on", () => {
	const note = (date: string) => releaseBadge(date, MediaType.MOVIE, TODAY).note;
	assert.equal(note("2026-12-31"), "In cinemas · tomorrow");
	assert.equal(note("2027-01-08"), "In cinemas · in 9 days");
	assert.equal(note("2027-02-02"), "In cinemas · in 34 days");
	assert.equal(note("2027-02-03"), "In cinemas · in 5 weeks");
	assert.equal(note("2027-02-12"), "In cinemas · in 6 weeks");
	assert.deepEqual(releaseBadge("2027-01-08", MediaType.TV, TODAY), {
		month: "JAN",
		day: 8,
		note: "New show · in 9 days",
		date: "Fri 8 Jan",
	});
});

const window = { start: "2026-12-31", end: "2027-01-29" };
const movie = (id: number, date: string, extra: object = {}) => ({
	id,
	title: `M${id}`,
	poster_path: "/p.jpg",
	release_date: date,
	popularity: 1,
	adult: false,
	original_title: "x",
	...extra,
});

test("a discover result keeps what the cards and adding need; no poster or another date: dropped", () => {
	const release = toRelease(movie(1, "2027-01-08"), MediaType.MOVIE, window)!;
	assert.equal(release.media_type, MediaType.MOVIE);
	assert.equal(release.release_date, "2027-01-08");
	assert.equal(release.releaseOn, "2027-01-08");
	assert.ok(!("original_title" in release) && !("adult" in release));
	const show = toRelease(
		{ id: 2, name: "S", poster_path: "/s.jpg", first_air_date: "2027-01-02" },
		MediaType.TV,
		window,
	)!;
	assert.equal(show.first_air_date, "2027-01-02");
	assert.equal(show.name, "S");
	assert.equal(
		toRelease(movie(3, "2027-01-08", { poster_path: null }), MediaType.MOVIE, window),
		null,
	);
	assert.equal(toRelease(movie(4, "1999-03-31"), MediaType.MOVIE, window), null);
	assert.equal(toRelease(movie(5, ""), MediaType.MOVIE, window), null);
});

const item = (id: number, releaseOn: string, popularity = 1, media_type = MediaType.MOVIE) =>
	({ id, releaseOn, popularity, media_type }) as UpcomingRelease;

test("windows merge: by date then popularity, once each, nothing that is out", () => {
	const merged = mergeReleases(
		[
			{
				end: "",
				items: [item(1, "2027-01-05"), item(2, "2027-01-02", 1), item(3, "2027-01-02", 9)],
			},
			{ end: "", items: [item(1, "2027-02-05"), item(1, "2027-02-06", 1, MediaType.TV)] },
		],
		"2027-01-02",
	);
	assert.deepEqual(
		merged.map((i) => [i.id, i.releaseOn]),
		[
			[1, "2027-01-05"],
			[1, "2027-02-06"],
		],
	);
	assert.deepEqual(
		mergeReleases(
			[{ end: "", items: [item(2, "2027-01-02", 1), item(3, "2027-01-02", 9)] }],
			TODAY,
		).map((i) => i.id),
		[3, 2],
	);
});

test("only Upcoming's first two windows are saved on the device", () => {
	const data = { pages: [1, 2, 3, 4], pageParams: ["", "a", "b", "c"] };
	const client = {
		clientState: {
			queries: [
				{ queryKey: [QueryKey.UPCOMING_RELEASES, "IN"], state: { data } },
				{ queryKey: [QueryKey.TRENDING, "all"], state: { data } },
			],
		},
	};
	const [upcoming, trending] = trimUpcoming(client).clientState.queries;
	assert.deepEqual(upcoming.state.data, { pages: [1, 2], pageParams: ["", "a"] });
	assert.equal(trending.state.data, data);
	assert.equal(data.pages.length, 4, "the cache in memory is untouched");
});
