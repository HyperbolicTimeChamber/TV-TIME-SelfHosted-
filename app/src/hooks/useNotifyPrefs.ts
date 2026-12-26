import { useEffect } from "react";
import { useNotifyPrefsStore } from "../stores/notifyPrefsStore";

/** The alert settings for a settings page: read on opening, what is still unsaved saved on leaving */
export function useNotifyPrefs() {
	const { prefs, loaded, load, edit, flush, reset } = useNotifyPrefsStore();
	useEffect(() => {
		load();
		return flush;
	}, [load, flush]);
	return { prefs, loaded, edit, reset };
}
