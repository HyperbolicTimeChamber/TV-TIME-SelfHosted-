import { test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

/** Signing out while a re-plan runs: nothing of that account may stay scheduled */
let scheduled: string[] = [];
let releasePlan = () => {};
const planning = new Promise<void>((resolve) => (releasePlan = resolve));
const stored = new Map<string, string>();
const storage = {
	getItem: async (k: string) => stored.get(k) ?? null,
	setItem: async (k: string, v: string) => void stored.set(k, v),
	removeItem: async (k: string) => void stored.delete(k),
	removeMany: async (keys: string[]) => keys.forEach((k) => stored.delete(k)),
	getMany: async () => ({}),
};
const stubs: Record<string, unknown> = {
	"@react-native-async-storage/async-storage": { default: storage, __esModule: true },
	"@react-native-firebase/auth": { getAuth: () => ({ currentUser: { uid: "u1" } }) },
	"expo-notifications": {
		AndroidImportance: {},
		AndroidNotificationVisibility: {},
		SchedulableTriggerInputTypes: { DATE: "date" },
		getPermissionsAsync: async () => ({ granted: true }),
		setNotificationChannelAsync: async () => {},
		getNotificationChannelsAsync: async () => [],
		getAllScheduledNotificationsAsync: async () => scheduled.map((identifier) => ({ identifier, content: {} })),
		scheduleNotificationAsync: async (r: { identifier: string }) => void scheduled.push(r.identifier),
		cancelScheduledNotificationAsync: async (id: string) => void (scheduled = scheduled.filter((s) => s !== id)),
		setNotificationCategoryAsync: async () => {},
	},
	"react-native": { Platform: { OS: "android" } },
	"../hooks/trackingStore": { readSavedTracking: async () => (await planning, []) },
	"../utils/airingPlan": {
		anyAlertOn: () => true,
		buildAiringPlan: () => [{ id: "air-1", type: "episode", title: "T", body: "B", fireAt: Date.now() + 60_000 }],
		pruneOverrides: () => [],
		topicDocIds: () => [],
		toPlanTitle: () => null,
	},
	"../utils/notifyEvents": { diffTitles: () => ({ events: [], next: {} }), parseSeen: () => ({}), movedEpisodes: () => [] },
	"./notifyPrefs": { loadNotifyPrefs: async () => ({ look: { priority: "high", visibility: "public" } }) },
	"./titleTopics": { syncTitleTopics: async () => {} },
	"./airingTask": { setAiringTaskEnabled: async () => {} },
	"./alertActionTask": { setAlertActionTaskEnabled: async () => {} },
	"../theme": { TMDB_IMAGE_BASE: "" },
};
const loader = Module as unknown as { _load: (id: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (id, ...rest) => stubs[id] ?? load(id, ...rest);
const { clearAiring, replanAiring } = require("../src/services/airingScheduler") as typeof import("../src/services/airingScheduler");
const { ReplanSource } = require("../src/enums") as typeof import("../src/enums");

test("sign-out during a re-plan leaves no alerts behind", async () => {
	const replan = replanAiring(ReplanSource.FOREGROUND);
	const cleared = clearAiring();
	// The clear would be done by now if it didn't wait its turn
	await new Promise((r) => setTimeout(r, 20));
	releasePlan();
	await Promise.all([replan, cleared]);
	assert.deepEqual(scheduled, []);
});
