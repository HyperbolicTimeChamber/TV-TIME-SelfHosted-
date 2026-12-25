import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

/**
 * The tap handler, with expo-notifications and the write stubbed (the write itself: web/tests/emulator).
 * Payloads have the shape Android's background task delivers: the data as a JSON string
 */
type Call = [string, ...unknown[]];
let calls: Call[] = [];
let result = "marked";
const platform = { OS: "android" };
const stubs: Record<string, unknown> = {
	"expo-notifications": {
		DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
		dismissNotificationAsync: async (id: string) => void calls.push(["dismiss", id]),
		scheduleNotificationAsync: async (r: unknown) => void calls.push(["post", r]),
	},
	"expo-task-manager": { defineTask: (name: string) => calls.push(["define", name]) },
	"react-native": { Platform: platform },
	"./airingScheduler": { replanAiring: async () => void calls.push(["replan"]) },
	"./alertActions": { markFromAlert: async (t: unknown) => (calls.push(["mark", t]), result) },
};
const loader = Module as unknown as { _load: (id: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (id, ...rest) => stubs[id] ?? load(id, ...rest);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { handleAlertAction } = require("../src/services/alertActionTask") as typeof import("../src/services/alertActionTask");

const data = { alert: "episode", uid: "u1", tmdbId: 7, mediaType: "tv", markSeason: 1, markEpisode: 4, channel: "airings-x", bigPicture: "https://x", list: "[]", bar: "wn" };
const tap = (d: unknown, actionIdentifier = "mark_watched", identifier = "air-1") => ({
	actionIdentifier,
	notification: { request: { identifier, content: { title: "Paper Lanterns", categoryIdentifier: "alert_mark_mark_watched", dataString: typeof d === "string" ? d : JSON.stringify(d) } } },
});

/** The confirmation: no button, no picture, and the state the native builder makes it silent and short-lived by */
const answer = (body: string, identifier = "air-1") => ({
	identifier,
	content: { title: "Paper Lanterns", body, data: { alert: "episode", tmdbId: 7, mediaType: "tv", markState: "done" } },
	trigger: { channelId: "airings-x" },
});

beforeEach(() => {
	calls = [];
	result = "marked";
});

test("marked: the alert says so, leaves by itself, and the next ones are re-planned", async () => {
	assert.equal(await handleAlertAction(tap(data)), true);
	assert.deepEqual(calls, [["mark", { uid: "u1", tmdbId: 7, mediaType: "tv", title: "Paper Lanterns", season: 1, episode: 4 }], ["post", answer("✓ S1 E4 marked as watched")], ["replan"]]);
});

test("a test alert's button never marks anything", async () => {
	for (const sample of ["1", 1]) {
		calls = [];
		assert.equal(await handleAlertAction(tap({ ...data, sample })), true);
		assert.deepEqual(calls, [["post", answer("Test alert: nothing was marked")]]);
	}
});

test("failed: the alert says so, keeps its button and what the retry needs", async () => {
	result = "failed";
	await handleAlertAction(tap(data));
	const [, posted] = calls.find(([c]) => c === "post") as [string, any];
	assert.equal(posted.identifier, "air-1");
	assert.match(posted.content.body, /Couldn't mark/);
	assert.equal(posted.content.categoryIdentifier, "alert_mark_mark_watched");
	assert.deepEqual(posted.trigger, { channelId: "airings-x" });
	assert.deepEqual(posted.content.data, { alert: "episode", uid: "u1", tmdbId: 7, mediaType: "tv", markSeason: 1, markEpisode: 4, channel: "airings-x" });
	assert.ok(!calls.some(([c]) => c === "dismiss" || c === "replan"));
	// … and the retry from that alert works
	calls = [];
	result = "marked";
	await handleAlertAction(tap(posted.content.data));
	assert.deepEqual(calls.map(([c]) => c), ["mark", "post", "replan"]);
});

test("already watched or untracked: the alert says so and leaves", async () => {
	for (const [r, text] of [["already", "✓ S1 E4 already watched"], ["not_tracked", "Not on your watch list any more"]]) {
		calls = [];
		result = r;
		await handleAlertAction(tap(data, "mark_watched", `air-${r}`));
		assert.deepEqual(calls.slice(1), [["post", answer(text, `air-${r}`)]]);
	}
});

test("one tap heard twice keeps saying marked", async () => {
	await handleAlertAction(tap(data, "mark_watched", "air-twice"));
	result = "already";
	calls = [];
	await handleAlertAction(tap(data, "mark_watched", "air-twice"));
	assert.deepEqual(calls.map(([c]) => c), ["mark"]);
});

test("iOS: the alert is gone already, nothing new pops up", async () => {
	platform.OS = "ios";
	await handleAlertAction(tap(data));
	platform.OS = "android";
	assert.deepEqual(calls.map(([c]) => c), ["mark", "dismiss", "replan"]);
});

test("a plain tap is left to the app, junk is ignored", async () => {
	assert.equal(await handleAlertAction(tap(data, "expo.modules.notifications.actions.DEFAULT")), false);
	for (const junk of [null, undefined, {}, 5, "x", { actionIdentifier: "mark_watched" }, tap("{broken"), tap("null"), tap("[]"), tap({}), tap(data, "unknown")]) await handleAlertAction(junk);
	assert.deepEqual(calls, []);
});
