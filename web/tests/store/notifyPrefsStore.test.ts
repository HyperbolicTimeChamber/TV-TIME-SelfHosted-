import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_NOTIFY_PREFS, type NotifyPrefs } from "@app/utils/notifyConfig";

const saved = vi.hoisted(() => vi.fn(async (_prefs: unknown) => {}));
const stored = vi.hoisted(() => ({ prefs: null as unknown }));
vi.mock("@app/services/notifyPrefs", () => ({
	loadNotifyPrefs: async () => stored.prefs,
	saveNotifyPrefs: saved,
}));

import { useNotifyPrefsStore } from "@app/stores/notifyPrefsStore";

const store = () => useNotifyPrefsStore.getState();
const lastSaved = () => saved.mock.lastCall?.[0] as NotifyPrefs;

beforeEach(() => {
	vi.useFakeTimers();
	saved.mockClear();
	stored.prefs = { ...DEFAULT_NOTIFY_PREFS, muted: { tv_1: 0 } };
	useNotifyPrefsStore.setState({ prefs: DEFAULT_NOTIFY_PREFS, loaded: false });
});
afterEach(() => vi.useRealTimers());

it("an edit before the settings are read doesn't save the defaults over them", async () => {
	store().edit((p) => void (p.quiet.on = true));
	vi.runAllTimers();
	expect(saved).not.toHaveBeenCalled();
	await store().load();
	expect(store().prefs.muted).toEqual({ tv_1: 0 });
});

it("pages share one set: a mute on one and a switch on another are both kept", async () => {
	await store().load();
	store().edit((p) => void (p.muted.tv_2 = 0));
	store().flush();
	store().edit((p) => void (p.quiet.on = !DEFAULT_NOTIFY_PREFS.quiet.on));
	vi.runAllTimers();
	expect(lastSaved().muted).toEqual({ tv_1: 0, tv_2: 0 });
	expect(lastSaved().quiet.on).toBe(!DEFAULT_NOTIFY_PREFS.quiet.on);
	expect(DEFAULT_NOTIFY_PREFS.muted).toEqual({});
});

it("a slider drag saves once, leaving with nothing changed saves nothing, reset saves at once", async () => {
	await store().load();
	store().flush();
	expect(saved).not.toHaveBeenCalled();
	for (const days of [2, 3, 4]) store().edit((p) => void (p.nudge.days = days));
	vi.runAllTimers();
	expect(saved).toHaveBeenCalledTimes(1);
	store().reset();
	expect(lastSaved()).toEqual(DEFAULT_NOTIFY_PREFS);
});
