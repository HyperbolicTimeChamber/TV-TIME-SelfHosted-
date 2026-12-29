import { DigestLayout, WEEK_LIST_COVERS, WEEK_LIST_DAYS, WEEK_STRIP_TILES } from "../enums";
import { DAY_NAMES } from "./notifyConfig";
import { localDateStr } from "./todayStr";

/** Something out in the days a weekly digest covers: an episode, or a movie (no season) */
export interface WeekEntry {
	docId: string;
	title: string;
	/** When it's out; `timed`: an exact time, not only a day */
	at: number;
	timed: boolean;
	posterPath?: string;
	season?: number;
	episode?: number;
	/** Closes its season */
	last?: boolean;
}

/** One title on one day, all its episodes of that day together */
export interface WeekTile {
	name: string;
	/** Under the poster: "S2 E4", "3 episodes", "Premiere", "Movie" */
	code: string;
	/** A premiere or a finale */
	special?: boolean;
	poster?: string;
}

export interface WeekDay {
	/** "Mon", and the day of the month */
	day: string;
	date: string;
	tiles: WeekTile[];
	/** Day list: the day's titles, and what they are ("S2 E4 · 9:00 pm", "3 episodes and 1 movie") */
	names: string;
	detail: string;
	/** Titles out that day, also the ones without a tile */
	count: number;
}

/** What the "Your Week Ahead" card draws (WatchloomWeekCard.kt) */
export interface WeekCard {
	layout: DigestLayout;
	days: WeekDay[];
	/** Every title of the week: what doesn't fit is counted from it ("+3 more") */
	total: number;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const isMovie = (e: WeekEntry) => e.season == null;

/** "5 episodes and 1 movie" */
function countText(entries: WeekEntry[]): string {
	const movies = entries.filter(isMovie).length;
	const episodes = entries.length - movies;
	return [episodes && plural(episodes, "episode"), movies && plural(movies, "movie")].filter(Boolean).join(" and ");
}

/** "S2 E4", "S2 E4-6" for episodes in a row, else "3 episodes" */
function episodeCode(entries: WeekEntry[]): string {
	const [first] = entries;
	if (entries.length === 1) return `S${first.season} E${first.episode}`;
	const inARow = entries.every((e, i) => e.season === first.season && e.episode === (first.episode ?? 0) + i);
	return inARow ? `S${first.season} E${first.episode}–${entries[entries.length - 1].episode}` : plural(entries.length, "episode");
}

const isPremiere = (e: WeekEntry) => (e.season ?? 0) > 0 && e.episode === 1;
const isFinale = (e: WeekEntry) => !!e.last && !isPremiere(e);

function clock(at: number): string {
	const d = new Date(at);
	const h = d.getHours();
	return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

function tileOf(entries: WeekEntry[]): WeekTile {
	const [first] = entries;
	const special = entries.some(isPremiere) ? "Premiere" : entries.some(isFinale) ? "Finale" : null;
	return {
		name: first.title,
		code: isMovie(first) ? "Movie" : (special ?? episodeCode(entries)),
		...(special ? { special: true } : {}),
		...(first.posterPath ? { poster: first.posterPath } : {}),
	};
}

/** Day list, a day with one title: "S2 E4 · 9:00 pm", "Season 2 premiere", "S3 E8 · Finale" */
function soloDetail(entries: WeekEntry[]): string {
	const [first] = entries;
	if (isMovie(first)) return "Movie";
	const time = first.timed ? clock(first.at) : null;
	if (entries.length === 1 && isPremiere(first)) return [`Season ${first.season} premiere`, time].filter(Boolean).join(" · ");
	const mark = entries.some(isPremiere) ? "Premiere" : entries.some(isFinale) ? "Finale" : null;
	return [episodeCode(entries), mark ?? time].filter(Boolean).join(" · ");
}

/** The week's entries by day, and within a day by title; both in the order they are out */
function byDay(entries: WeekEntry[]): { date: string; titles: WeekEntry[][] }[] {
	const sorted = [...entries].sort(
		(a, b) => a.at - b.at || a.title.localeCompare(b.title) || (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0),
	);
	const days = new Map<string, Map<string, WeekEntry[]>>();
	for (const e of sorted) {
		const date = localDateStr(new Date(e.at));
		const titles = days.get(date) ?? new Map<string, WeekEntry[]>();
		titles.set(e.docId, [...(titles.get(e.docId) ?? []), e]);
		days.set(date, titles);
	}
	return [...days].map(([date, titles]) => ({ date, titles: [...titles.values()] }));
}

/** Poster strip: tiles in order until the strip is full; the last place counts the rest once they don't all fit */
function stripDays(days: WeekDay[], total: number): WeekDay[] {
	let room = total > WEEK_STRIP_TILES ? WEEK_STRIP_TILES - 1 : WEEK_STRIP_TILES;
	const out: WeekDay[] = [];
	for (const day of days) {
		if (room === 0) break;
		const tiles = day.tiles.slice(0, room);
		room -= tiles.length;
		out.push({ ...day, tiles });
	}
	return out;
}

/** The digest's words and card for `entries` (not empty), sent at `now` */
export function weekAhead(
	entries: WeekEntry[],
	layout: DigestLayout,
	now: number,
): { body: string; lines: string[]; card: WeekCard } {
	const groups = byDay(entries);
	const days = groups.map(({ date, titles }): WeekDay => {
		const [y, m, d] = date.split("-").map(Number);
		return {
			day: DAY_NAMES[new Date(y, m - 1, d).getDay()],
			date: String(d),
			tiles: titles.map(tileOf),
			names: titles.map(([first]) => first.title).join(", "),
			detail: titles.length === 1 ? soloDetail(titles[0]) : countText(titles.flat()),
			count: titles.length,
		};
	});
	const total = days.reduce((sum, day) => sum + day.count, 0);
	const sent = new Date(now);
	const tomorrow = localDateStr(new Date(sent.getFullYear(), sent.getMonth(), sent.getDate() + 1));
	return {
		body: `${countText(entries)} · ${entries.length > 1 ? "first " : ""}${groups[0].date === tomorrow ? "tomorrow" : `on ${days[0].day}`}`,
		lines: days.map((day) => `${day.day} ${day.date} · ${day.names} · ${day.detail}`),
		card: {
			layout,
			days:
				layout === DigestLayout.STRIP
					? stripDays(days, total)
					: // A day's row shows a few covers at most
						days.slice(0, WEEK_LIST_DAYS).map((day) => ({ ...day, tiles: day.tiles.slice(0, WEEK_LIST_COVERS) })),
			total,
		},
	};
}
