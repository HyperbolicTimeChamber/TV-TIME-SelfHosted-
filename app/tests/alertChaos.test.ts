import { test } from "node:test";
import assert from "node:assert/strict";

process.env.TZ = "Europe/Berlin";

import { AIRING_CAP, ALERT_LIST_ROWS, AlertAction, MediaType, SEASON_BAR_MAX, WatchStatus } from "../src/enums";
import { buildAiringPlan, toPlanTitle, type PlanTitle } from "../src/utils/airingPlan";
import { parseAlertMark, planEpisodeMark } from "../src/utils/alertMark";
import { DEFAULT_NOTIFY_PREFS, parseNotifyPrefs } from "../src/utils/notifyConfig";

/** Random but repeatable: a failure names its round */
function random(seed: number) {
	let s = seed >>> 0;
	const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 2 ** 32);
	return {
		int: (n: number) => Math.floor(next() * n),
		pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
		chance: (p: number) => next() < p,
	};
}
type Rnd = ReturnType<typeof random>;

const DAY = 86_400_000;
const NAMES = ["", " ", "Episode 3", "Low Tide", "👩‍👩‍👧‍👦", "\u202Eabc", "a".repeat(5000), "<b>x</b>", "line\nbreak", null, undefined];
const DATES = [null, "", "2026-13-45", "not a date", "0000-00-00", "2026-12-24", "9999-12-31"];

function randomTitle(r: Rnd, now: number, i: number): PlanTitle | null {
	const movie = r.chance(0.2);
	const day = (d: number) => new Date(now + d * DAY).toISOString();
	const seasons = Array.from({ length: r.int(4) }, () => ({
		// Doubled, unsorted and special seasons all happen in TMDB data
		seasonNumber: r.int(4),
		episodes: r.chance(0.1)
			? undefined
			: Array.from({ length: r.pick([0, 1, 3, 8, 70]) }, (_, k) => ({
					episodeNumber: r.chance(0.05) ? r.int(5) : k + 1,
					title: r.pick(NAMES) as string,
					airDate: r.chance(0.2) ? r.pick(DATES) : day(r.int(20) - 6).slice(0, 10),
					...(r.chance(0.6) ? { airStamp: r.chance(0.1) ? "garbage" : day(r.int(200) / 10 - 6) } : {}),
					stillPath: r.pick([null, "/s.jpg"]),
					runtime: r.pick([null, 0, 48, -5, 100000]),
				})),
	}));
	return toPlanTitle(
		{
			tmdbId: i + 1,
			mediaType: movie ? MediaType.MOVIE : MediaType.TV,
			status: r.pick(Object.values(WatchStatus)),
			releaseDate: r.chance(0.3) ? r.pick(DATES) : day(r.int(20)).slice(0, 10),
			nextEpisode: r.chance(0.15) ? null : { season: r.int(4), episode: 1 + r.int(9) },
		},
		{ title: r.pick(["A", "", "B".repeat(300), "Ü"]) || "X", status: r.pick(["Ended", null, "Returning Series"]), backdropPath: r.pick([null, "/b.jpg"]), logoPath: r.pick([null, "/l.png"]), posterPath: r.pick([null, "/p.jpg"]), seasons },
	);
}

test("chaos: 1500 random libraries give a sane, repeatable plan", () => {
	// Around both clock changes, New Year and a plain day
	const days = ["2026-03-28T12:00:00Z", "2026-10-24T21:59:00Z", "2026-12-31T22:30:00Z", "2026-12-24T13:00:00Z"].map(Date.parse);
	let alerts = 0;
	for (let round = 0; round < 1500; round++) {
		const r = random(round);
		const now = r.pick(days) + r.int(DAY);
		const titles = Array.from({ length: r.int(25) }, (_, i) => randomTitle(r, now, i)).filter((t): t is PlanTitle => !!t);
		const prefs = r.chance(0.3)
			? DEFAULT_NOTIFY_PREFS
			: parseNotifyPrefs(
					JSON.stringify({
						...DEFAULT_NOTIFY_PREFS,
						finales: { on: r.chance(0.7) },
						dailyDigest: { ...DEFAULT_NOTIFY_PREFS.dailyDigest, on: r.chance(0.5) },
						episodes: { ...DEFAULT_NOTIFY_PREFS.episodes, scope: r.pick(["caught_up", "watching", "tracked", "?"]), leadMin: r.pick([0, 60, -3]) },
						grouping: { ...DEFAULT_NOTIFY_PREFS.grouping, maxRows: r.pick([0, 2, 20]), combineEpisodes: r.chance(0.8), overnight: r.chance(0.8) },
						look: { ...DEFAULT_NOTIFY_PREFS.look, spoilerSafe: r.chance(0.3), picture: r.pick(["rich", "plain"]) },
						timing: { ...DEFAULT_NOTIFY_PREFS.timing, maxPerDay: r.pick([0, 1, 5]) },
					}),
				);
		const input = { now, titles, prefs, overrides: [], lastOpenMs: r.pick([0, now, now - 40 * DAY]) };
		const plan = buildAiringPlan(input);
		const at = `round ${round}`;
		assert.deepEqual(buildAiringPlan(input), plan, at);
		assert.ok(plan.length <= AIRING_CAP, at);
		assert.equal(new Set(plan.map((a) => a.id)).size, plan.length, `${at}: ids repeat`);
		for (const a of plan) {
			alerts++;
			assert.ok(a.fireAt > now, `${at}: ${a.id} is in the past`);
			assert.ok(a.title && a.body && !/undefined|null|NaN|\[object/.test(a.body), `${at}: "${a.body}"`);
			assert.ok((a.list?.rows.length ?? 0) <= ALERT_LIST_ROWS, at);
			if (a.bar !== undefined) assert.match(a.bar, new RegExp(`^(?=.*n)[wno]{2,${SEASON_BAR_MAX}}$`), at);
			if (prefs.look.picture === "plain") assert.ok(!a.image && !a.list?.posterPath, `${at}: picture while off`);
			if (prefs.look.spoilerSafe) {
				assert.ok(!a.image?.still, `${at}: a still while spoiler-safe`);
				assert.ok(!JSON.stringify([a.body, a.image?.caption, a.list?.rows]).includes("Low Tide"), `${at}: a name while spoiler-safe`);
			}
		}
	}
	assert.ok(alerts > 5000, `only ${alerts} alerts checked`);
});

test("chaos: a button's data is either usable or ignored", () => {
	const junk = [undefined, null, "", "x", "1", 1, 0, -1, 1.5, NaN, Infinity, {}, [], true, "tv", "movie", "1e3"];
	const r = random(9);
	for (let i = 0; i < 20_000; i++) {
		const data = Object.fromEntries(["uid", "tmdbId", "mediaType", "markSeason", "markEpisode"].map((k) => [k, r.pick(junk)]));
		const t = parseAlertMark(r.pick([AlertAction.MARK_WATCHED, "other", undefined]), r.pick([{ data }, { title: null, data }, undefined, { data: null }]));
		if (!t) continue;
		assert.ok(Number.isInteger(t.tmdbId) && t.tmdbId > 0 && t.uid);
		if (t.mediaType === MediaType.TV) assert.ok(Number.isInteger(t.season) && t.season! >= 0 && Number.isInteger(t.episode) && t.episode! > 0, JSON.stringify(data));
		else assert.deepEqual([t.season, t.episode], [null, null]);
	}
});

test("mark rules: only the next episode moves the pointer, and only when the list knows it", () => {
	const catalog = { seasons: [{ seasonNumber: 1, episodes: [1, 2, 3].map((n) => ({ episodeNumber: n, title: `N${n}`, airDate: "2026-12-01" })) }] };
	const at = (episode: number, season = 1) => ({ season, episode });
	const w = { status: WatchStatus.WATCHING, nextEpisode: at(2) };
	assert.deepEqual(planEpisodeMark(w, catalog, at(2)), { kind: "advance", next: { season: 1, episode: 3, name: "N3", airDate: "2026-12-01" }, complete: false });
	assert.equal(planEpisodeMark(w, catalog, at(1)).kind, "already");
	assert.equal(planEpisodeMark(w, catalog, at(3)).kind, "count");
	assert.equal(planEpisodeMark(w, catalog, at(1, 0)).kind, "count");
	assert.equal(planEpisodeMark(w, null, at(2)).kind, "unknown");
	assert.equal(planEpisodeMark(w, { seasons: [] }, at(2)).kind, "unknown");
	assert.equal(planEpisodeMark(null, catalog, at(2)).kind, "untracked");
	assert.equal(planEpisodeMark({ status: WatchStatus.COMPLETED, nextEpisode: null }, catalog, at(3)).kind, "already");
	assert.deepEqual(planEpisodeMark({ ...w, nextEpisode: at(3) }, catalog, at(3)), { kind: "advance", next: null, complete: true });
});
