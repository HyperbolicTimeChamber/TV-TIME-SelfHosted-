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
const stubs: Record<string, unknown> = {
	"expo-notifications": {
		DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
		dismissNotificationAsync: async (id: string) => void calls.push(["dismiss", id]),
		scheduleNotificationAsync: async (r: unknown) => void calls.push(["post", r]),
	},
	"expo-task-manager": { defineTask: (name: string) => calls.push(["define", name]) },
	"react-native": { Platform: { OS: "android" } },
	"./airingScheduler": { replanAiring: async () => void calls.push(["replan"]) },
	"./alertActions": { markFromAlert: async (t: unknown) => (calls.push(["mark", t]), result) },
};
const loader = Module as unknown as { _load: (id: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (id, ...rest) => stubs[id] ?? load(id, ...rest);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { handleAlertAction } = require("../src/services/alertActionTask") as typeof import("../src/services/alertActionTask");

const data = { alert: "episode", uid: "u1", tmdbId: 7, mediaType: "tv", markSeason: 1, markEpisode: 4, channel: "airings-x", bigPicture: "https://x", list: "[]", bar: "wn" };
const tap = (d: unknown, actionIdentifier = "mark_watched") => ({
	actionIdentifier,
	notification: { request: { identifier: "air-1", content: { title: "Paper Lanterns", categoryIdentifier: "alert_mark_mark_watched", dataString: typeof d === "string" ? d : JSON.stringify(d) } } },
});

beforeEach(() => {
	calls = [];
	result = "marked";
});

test("marked: the alert goes and the next ones are re-planned", async () => {
	assert.equal(await handleAlertAction(tap(data)), true);
	assert.deepEqual(calls, [["mark", { uid: "u1", tmdbId: 7, mediaType: "tv", title: "Paper Lanterns", season: 1, episode: 4 }], ["dismiss", "air-1"], ["replan"]]);
});

test("a test alert's button never marks anything", async () => {
	for (const sample of ["1", 1]) {
		calls = [];
		assert.equal(await handleAlertAction(tap({ ...data, sample })), true);
		assert.deepEqual(calls, [["dismiss", "air-1"]]);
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
	assert.deepEqual(calls.map(([c]) => c), ["mark", "dismiss", "replan"]);
});

test("already watched or untracked: the alert just goes", async () => {
	for (result of ["already", "not_tracked"]) {
		calls = [];
		await handleAlertAction(tap(data));
		assert.deepEqual(calls.map(([c]) => c), ["mark", "dismiss"]);
	}
});

test("a plain tap is left to the app, junk is ignored", async () => {
	assert.equal(await handleAlertAction(tap(data, "expo.modules.notifications.actions.DEFAULT")), false);
	for (const junk of [null, undefined, {}, 5, "x", { actionIdentifier: "mark_watched" }, tap("{broken"), tap("null"), tap("[]"), tap({}), tap(data, "unknown")]) await handleAlertAction(junk);
	assert.deepEqual(calls, []);
});
