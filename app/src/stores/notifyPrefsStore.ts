import { create } from "zustand";
import { loadNotifyPrefs, saveNotifyPrefs } from "../services/notifyPrefs";
import { DEFAULT_NOTIFY_PREFS, type NotifyPrefs } from "../utils/notifyConfig";

/** The latest edit is saved this long after the last change (a slider drag changes it many times a second) */
const SAVE_DELAY_MS = 350;

const deepCopy = (p: NotifyPrefs): NotifyPrefs => JSON.parse(JSON.stringify(p));

interface NotifyPrefsState {
	prefs: NotifyPrefs;
	loaded: boolean;
	load: () => Promise<void>;
	/** Edits a copy, shows it at once and saves it (the scheduler re-plans a moment later) */
	edit: (change: (next: NotifyPrefs) => void) => void;
	/** Saves what is still waiting (leaving a page) */
	flush: () => void;
	reset: () => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** This device's alert settings, shared by every Notifications page: each with a copy of its own, one page's save undid
 *  another's */
export const useNotifyPrefsStore = create<NotifyPrefsState>((set, get) => ({
	prefs: DEFAULT_NOTIFY_PREFS,
	loaded: false,

	load: async () => {
		if (get().loaded) return;
		const prefs = await loadNotifyPrefs();
		if (!get().loaded) set({ prefs, loaded: true });
	},

	edit: (change) => {
		// Not read yet: the defaults on screen must not be saved over the real settings
		if (!get().loaded) return;
		const next = deepCopy(get().prefs);
		change(next);
		set({ prefs: next });
		if (timer) clearTimeout(timer);
		timer = setTimeout(get().flush, SAVE_DELAY_MS);
	},

	flush: () => {
		if (!timer) return;
		clearTimeout(timer);
		timer = null;
		saveNotifyPrefs(get().prefs).catch(() => {});
	},

	reset: () => {
		get().edit((next) => void Object.assign(next, deepCopy(DEFAULT_NOTIFY_PREFS)));
		get().flush();
	},
}));
