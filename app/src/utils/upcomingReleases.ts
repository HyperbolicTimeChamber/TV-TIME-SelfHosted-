/** Search → Upcoming (app + web): which days to ask TMDB for, and how what comes back is shown. Pure */
import { MediaType, UPCOMING_PERSISTED_WINDOWS, UPCOMING_WINDOW_DAYS, QueryKey } from "../enums";
import type { TMDBShow } from "../types";
import { addDays, parseDay, weekStart } from "./calendarGrid";
import { dayLabel } from "./dayLabel";

export interface UpcomingRelease extends TMDBShow {
	media_type: MediaType;
	/** The day it comes out (movie: in the viewer's country; show: first air date) */
	releaseOn: string;
	popularity: number;
}

/** One window of days as fetched. `end` says where the next one starts */
export interface UpcomingPage {
	end: string;
	items: UpcomingRelease[];
}

export interface ReleaseBadge {
	/** "JAN" */
	month: string;
	day: number;
	/** "In cinemas · in 9 days" */
	note: string;
	/** "Fri 8 Jan" */
	date: string;
}

export interface ReleaseSection<T> {
	key: string;
	title: string;
	/** "30 Dec – 3 Jan"; empty for a whole month */
	range: string;
	items: T[];
}

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];
/** From this many days on the wait is told in weeks */
const WEEKS_FROM_DAYS = 35;

export const upcomingWindow = (start: string) => ({
	start,
	end: addDays(start, UPCOMING_WINDOW_DAYS - 1),
});

/** Calendar days from one date to another: counted in UTC, where every day is 24 hours long */
export function daysBetween(from: string, to: string): number {
	const utc = (day: string) => {
		const [y, m, d] = day.split("-").map(Number);
		return Date.UTC(y, m - 1, d);
	};
	return (utc(to) - utc(from)) / 86_400_000;
}

/**
 * A TMDB discover result, cut down to what the cards and the add flow use (the list is saved on the
 * device). Null: no poster, or a date outside the window asked for (a re-release listed by its old date)
 */
export function toRelease(
	raw: any,
	mediaType: MediaType,
	window: { start: string; end: string },
): UpcomingRelease | null {
	const isMovie = mediaType === MediaType.MOVIE;
	const releaseOn: string = (isMovie ? raw.release_date : raw.first_air_date) || "";
	if (!raw.poster_path || releaseOn < window.start || releaseOn > window.end) return null;
	return {
		id: raw.id,
		media_type: mediaType,
		...(isMovie
			? { title: raw.title, release_date: releaseOn }
			: { name: raw.name, first_air_date: releaseOn }),
		poster_path: raw.poster_path,
		backdrop_path: raw.backdrop_path ?? null,
		overview: raw.overview ?? "",
		vote_average: raw.vote_average ?? 0,
		genre_ids: [],
		popularity: raw.popularity ?? 0,
		releaseOn,
	};
}

/** Every loaded window as one list: only what is still to come, once each, by date then popularity */
export function mergeReleases(pages: UpcomingPage[], today: string): UpcomingRelease[] {
	const byKey = new Map<string, UpcomingRelease>();
	for (const page of pages) {
		for (const item of page.items) {
			const key = `${item.media_type}_${item.id}`;
			if (item.releaseOn > today && !byKey.has(key)) byKey.set(key, item);
		}
	}
	return [...byKey.values()].sort(
		(a, b) => a.releaseOn.localeCompare(b.releaseOn) || b.popularity - a.popularity,
	);
}

function countdown(days: number): string {
	if (days === 1) return "tomorrow";
	return days < WEEKS_FROM_DAYS ? `in ${days} days` : `in ${Math.floor(days / 7)} weeks`;
}

export function releaseBadge(date: string, mediaType: MediaType, today: string): ReleaseBadge {
	const day = parseDay(date);
	const what = mediaType === MediaType.MOVIE ? "In cinemas" : "New show";
	return {
		month: MONTHS[day.getMonth()].slice(0, 3).toUpperCase(),
		day: day.getDate(),
		note: `${what} · ${countdown(daysBetween(today, date))}`,
		date: dayLabel(date),
	};
}

/** "30 Dec – 3 Jan", "4 – 10 Jan", "31 Jan" */
function dayRange(from: string, to: string): string {
	const a = parseDay(from);
	const b = parseDay(to);
	const short = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
	if (from === to) return short(a);
	return from.slice(0, 7) === to.slice(0, 7)
		? `${a.getDate()} – ${short(b)}`
		: `${short(a)} – ${short(b)}`;
}

/** Titles sorted by date → "This Week", "Next Week", "Later in <month>", then a month each */
export function groupReleases<T extends { releaseOn?: string }>(
	items: T[],
	today: string,
): ReleaseSection<T>[] {
	const thisWeekEnd = addDays(weekStart(today), 6);
	const nextWeekEnd = addDays(thisWeekEnd, 7);
	const laterMonth = nextWeekEnd.slice(0, 7);
	const last = parseDay(nextWeekEnd);
	const monthEnd = `${laterMonth}-${new Date(last.getFullYear(), last.getMonth() + 1, 0).getDate()}`;

	const headingFor = (date: string): Omit<ReleaseSection<T>, "items"> => {
		if (date <= thisWeekEnd)
			return { key: "thisWeek", title: "This Week", range: dayRange(today, thisWeekEnd) };
		if (date <= nextWeekEnd)
			return {
				key: "nextWeek",
				title: "Next Week",
				range: dayRange(addDays(thisWeekEnd, 1), nextWeekEnd),
			};
		const month = MONTHS[parseDay(date).getMonth()];
		if (date.slice(0, 7) === laterMonth)
			return {
				key: "later",
				title: `Later in ${month}`,
				range: dayRange(addDays(nextWeekEnd, 1), monthEnd),
			};
		const year = date.slice(0, 4);
		return {
			key: date.slice(0, 7),
			title: year === today.slice(0, 4) ? month : `${month} ${year}`,
			range: "",
		};
	};

	const sections: ReleaseSection<T>[] = [];
	for (const item of items) {
		if (!item.releaseOn) continue;
		const heading = headingFor(item.releaseOn);
		const open = sections[sections.length - 1];
		if (open?.key === heading.key) open.items.push(item);
		else sections.push({ ...heading, items: [item] });
	}
	return sections;
}

interface PersistedQueries {
	clientState: { queries: Array<{ queryKey: readonly unknown[]; state: { data?: unknown } }> };
}

/**
 * The saved cache with only the first windows of Upcoming: every loaded one can be large, and Android
 * can't read a stored value back over ~1M characters. The cache in memory is left as it is
 */
export function trimUpcoming<T extends PersistedQueries>(client: T): T {
	return {
		...client,
		clientState: {
			...client.clientState,
			queries: client.clientState.queries.map((query) => {
				const data = query.state.data as { pages: unknown[]; pageParams: unknown[] } | undefined;
				if (query.queryKey[0] !== QueryKey.UPCOMING_RELEASES || !data) return query;
				return {
					...query,
					state: {
						...query.state,
						data: {
							pages: data.pages.slice(0, UPCOMING_PERSISTED_WINDOWS),
							pageParams: data.pageParams.slice(0, UPCOMING_PERSISTED_WINDOWS),
						},
					},
				};
			}),
		},
	};
}
