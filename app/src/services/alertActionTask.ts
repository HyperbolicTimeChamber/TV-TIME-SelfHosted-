import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { ALERT_ACTION_TASK, AlertMarkResult, ReplanSource } from "../enums";
import { isSampleAlert, parseAlertMark } from "../utils/alertMark";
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

/**
 * A tapped alert button. True when it was one (the caller then doesn't open the app's page for it): marked or
 * nothing left to do → the alert goes; failed → the alert says so and keeps its button
 */
export async function handleAlertAction(raw: unknown): Promise<boolean> {
	const response = raw as RawResponse;
	const action = response?.actionIdentifier;
	if (!action || action === Notifications.DEFAULT_ACTION_IDENTIFIER) return false;
	const id = response.notification?.request?.identifier;
	const content = contentOf(response);
	const dismiss = () => (id ? Notifications.dismissNotificationAsync(id).catch(() => {}) : undefined);
	// Test alerts show real titles: their button must never write anything
	if (isSampleAlert(content?.data)) {
		await dismiss();
		return true;
	}
	const target = parseAlertMark(action, content);
	if (!target) return true;
	const { markFromAlert } = await import("./alertActions");
	const result = await markFromAlert(target);
	const text = RETRY_TEXT[result];
	if (!text) {
		await dismiss();
		// The pointer moved: the next alerts and their season bars follow
		if (result === AlertMarkResult.MARKED) await replanAiring(ReplanSource.BACKGROUND).catch(() => {});
		return true;
	}
	if (id) {
		const data = (content?.data ?? {}) as Record<string, string | number>;
		await Notifications.scheduleNotificationAsync({
			identifier: id,
			content: {
				title: target.title,
				body: text,
				// Plain text this time: no picture to fetch again while offline
				data: Object.fromEntries(
					Object.entries(data).filter(([k]) => !/^(card|lines|list|bar|bigPicture)/.test(k)),
				),
				...(content?.categoryIdentifier ? { categoryIdentifier: content.categoryIdentifier } : {}),
			},
			trigger: typeof data.channel === "string" ? { channelId: data.channel } : null,
		}).catch(() => {});
	}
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
