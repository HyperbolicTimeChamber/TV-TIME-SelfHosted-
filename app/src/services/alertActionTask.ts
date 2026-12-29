import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { ALERT_ACTION_TASK, ALERT_ANSWER_REPEAT_MS, AlertMarkResult, AlertMarkState, ReplanSource } from "../enums";
import { isSampleAlert, markedText, parseAlertMark } from "../utils/alertMark";
import { replanAiring } from "./airingScheduler";

/** A response as the task gets it: straight from native, the data still a JSON string */
interface RawResponse {
	actionIdentifier?: string;
	notification?: {
		request?: {
			identifier?: string;
			content?: {
				title?: string | null;
				data?: Record<string, unknown> | null;
				dataString?: string;
				categoryIdentifier?: string | null;
			};
		};
	};
}

function contentOf(response: RawResponse) {
	const content = response.notification?.request?.content;
	if (!content) return undefined;
	let data = content.data;
	if (!data && typeof content.dataString === "string") {
		try {
			data = JSON.parse(content.dataString);
		} catch {
			data = null;
		}
	}
	return { title: content.title, data, categoryIdentifier: content.categoryIdentifier };
}

const RETRY_TEXT: Partial<Record<AlertMarkResult, string>> = {
	[AlertMarkResult.FAILED]: "Couldn't mark it as watched. Check your connection and try again.",
	[AlertMarkResult.SIGNED_OUT]: "Sign in to Watchloom to mark it as watched.",
};

/** Alerts answered lately, by id */
const answered = new Map<string, number>();

/**
 * A tapped alert button. True when it was one (the caller then doesn't open the app's page for it). Android shows
 * "Marking…" on the tap itself (WatchloomMarkFeedback); this replaces it. Marked or nothing left to do → it says so
 * and goes after a few seconds; failed → it says so and keeps its button
 */
export async function handleAlertAction(raw: unknown): Promise<boolean> {
	const response = raw as RawResponse;
	const action = response?.actionIdentifier;
	if (!action || action === Notifications.DEFAULT_ACTION_IDENTIFIER) return false;
	const id = response.notification?.request?.identifier;
	const content = contentOf(response);
	const channel = content?.data?.channel;
	/** Replaces the alert, on the channel it came in on */
	const show = (title: string, body: string, data: Record<string, string | number>, category?: string | null) =>
		id
			? Notifications.scheduleNotificationAsync({
					identifier: id,
					content: { title, body, data, ...(category ? { categoryIdentifier: category } : {}) },
					trigger: typeof channel === "string" ? { channelId: channel } : null,
				})
			: undefined;
	const done = async (body: string) => {
		if (!id) return;
		answered.set(id, Date.now());
		// iOS takes the alert away on the tap, and couldn't make this one leave by itself
		if (Platform.OS !== "android") return void (await Notifications.dismissNotificationAsync(id).catch(() => {}));
		const { alert, lock, docId, tmdbId, mediaType } = (content?.data ?? {}) as Record<string, string | number>;
		const data = Object.fromEntries(
			Object.entries({ alert, lock, docId, tmdbId, mediaType, markState: AlertMarkState.DONE }).filter(([, v]) => v !== undefined),
		);
		// Can't be shown: the alert still has to go
		await show(content?.title ?? "", body, data)?.catch(() => Notifications.dismissNotificationAsync(id).catch(() => {}));
	};
	// Test alerts show real titles: their button must never write anything
	if (isSampleAlert(content?.data)) {
		await done("Test alert: nothing was marked");
		return true;
	}
	const target = parseAlertMark(action, content);
	if (!target) return true;
	const { markFromAlert } = await import("./alertActions");
	const result = await markFromAlert(target);
	const text = RETRY_TEXT[result];
	if (!text) {
		// The tap's second listener finds it watched: "marked" stays up
		const last = id ? answered.get(id) : undefined;
		if (result === AlertMarkResult.ALREADY && last !== undefined && Date.now() - last < ALERT_ANSWER_REPEAT_MS) return true;
		await done(markedText(result, target));
		// The pointer moved: the next alerts and their season bars follow
		if (result === AlertMarkResult.MARKED) await replanAiring(ReplanSource.BACKGROUND).catch(() => {});
		return true;
	}
	// Plain text this time: no picture to fetch again while offline
	const data = Object.fromEntries(
		Object.entries((content?.data ?? {}) as Record<string, string | number>).filter(
			([k]) => !/^(card|lines|list|bar|bigPicture)/.test(k),
		),
	);
	await show(target.title, text, data, content?.categoryIdentifier)?.catch(() => {});
	return true;
}

// Global scope on purpose: the task must be defined whenever the JS bundle loads, including headless
if (Platform.OS === "android") {
	TaskManager.defineTask(ALERT_ACTION_TASK, async ({ data, error }) => {
		if (error || !data || !("actionIdentifier" in (data as object))) return;
		await handleAlertAction(data).catch(() => {});
	});
}

/** Registered with the alerts (survives restarts). Native ignores a second registration */
export async function setAlertActionTaskEnabled(enabled: boolean): Promise<void> {
	const registered = await TaskManager.isTaskRegisteredAsync(ALERT_ACTION_TASK);
	if (enabled && !registered) await Notifications.registerTaskAsync(ALERT_ACTION_TASK);
	else if (!enabled && registered) await Notifications.unregisterTaskAsync(ALERT_ACTION_TASK);
}
