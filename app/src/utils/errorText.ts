/** "[firestore/unavailable] The service is…" (native SDK) */
const SDK_PREFIX = /^\[[\w-]+\/([\w-]+)\]\s*/;
const UNREACHABLE = new Set([
	"unavailable",
	"deadline-exceeded",
	"network-request-failed",
	"ERR_NETWORK",
	"ECONNABORTED",
	"ETIMEDOUT",
]);
/** Server codes whose text is the SDK's own, not ours */
const GENERIC = new Set(["internal", "unknown", "cancelled", "data-loss", "unauthenticated"]);

export const UNREACHABLE_TEXT = "We couldn't reach the server. Check your connection and try again.";

/**
 * What to tell the user about a failed action. Our own messages (thrown in the app, or by our Cloud Functions) are
 * shown as they are; an SDK's or a JavaScript error's text never is, `fallback` takes its place
 */
export function errorText(error: unknown, fallback: string): string {
	const e = error as { code?: unknown; message?: unknown; name?: unknown; isAxiosError?: boolean } | null;
	const message = typeof e?.message === "string" ? e.message : "";
	const fullCode = typeof e?.code === "string" ? e.code : "";
	const code = fullCode.replace(/^[\w-]+\//, "") || (SDK_PREFIX.exec(message)?.[1] ?? "");
	if (UNREACHABLE.has(code) || /^(network error|network request failed|failed to fetch|load failed)$/i.test(message))
		return UNREACHABLE_TEXT;
	if (e?.isAxiosError || e?.name === "TypeError" || e?.name === "ReferenceError" || e?.name === "RangeError") return fallback;
	if (code) {
		// Our Cloud Functions write their refusals for the user; every other SDK error is technical
		const ours = fullCode.startsWith("functions/") || message.startsWith("[functions/");
		if (!ours || GENERIC.has(code)) return fallback;
	}
	return message.replace(SDK_PREFIX, "").trim() || fallback;
}
