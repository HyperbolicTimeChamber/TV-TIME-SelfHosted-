import { AlertAction, AlertMarkResult, MediaType, WatchStatus } from "../enums";
import { findNextEpisodeInCatalog } from "./nextEpisode";

/**
 * "Mark watched" on an alert, the pure part: what the button is about and what the mark does to the tracking
 * doc. An alert can be hours old, tapped twice, or delivered to two listeners, so the rules never trust it: they
 * go by the tracking doc as it is now, and the write itself checks the pointer again (onlyIfNext)
 */

export interface AlertMarkTarget {
	/** The account the alert was planned for */
	uid: string;
	tmdbId: number;
	mediaType: MediaType;
	/** The title, for the "couldn't mark" text */
	title: string;
	season: number | null;
	episode: number | null;
}

/** A test alert (Settings): real titles, but its button only dismisses it */
export const isSampleAlert = (data: Record<string, unknown> | null | undefined): boolean => String(data?.sample ?? "") === "1";

const isCount = (n: number) => Number.isInteger(n) && n > 0;

/** A tapped button + its alert's data → what to mark; null when it isn't our button or the data is unusable */
export function parseAlertMark(
	actionId: string | undefined,
	content: { title?: string | null; data?: Record<string, unknown> | null } | undefined,
): AlertMarkTarget | null {
	const data = content?.data;
	if (actionId !== AlertAction.MARK_WATCHED || !data || typeof data !== "object") return null;
	const tmdbId = Number(data.tmdbId);
	const mediaType = Object.values(MediaType).find((m) => m === data.mediaType);
	const uid = typeof data.uid === "string" ? data.uid : "";
	if (!isCount(tmdbId) || !mediaType || !uid) return null;
	const base = { uid, tmdbId, mediaType, title: content?.title ?? "" };
	if (mediaType === MediaType.MOVIE) return { ...base, season: null, episode: null };
	const season = Number(data.markSeason);
	const episode = Number(data.markEpisode);
	// Specials are season 0
	if (data.markSeason == null || !Number.isInteger(season) || season < 0 || !isCount(episode)) return null;
	return { ...base, season, episode };
}

/** What the alert says once the tap is dealt with */
export function markedText(result: AlertMarkResult, target: Pick<AlertMarkTarget, "season" | "episode">): string {
	if (result === AlertMarkResult.NOT_TRACKED) return "Not on your watch list any more";
	const what = target.season === null || target.episode === null ? "" : `S${target.season} E${target.episode} `;
	const text = `${what}${result === AlertMarkResult.ALREADY ? "already watched" : "marked as watched"}`;
	return `✓ ${text[0].toUpperCase()}${text.slice(1)}`;
}

interface Ref {
	season: number;
	episode: number;
}

export interface MarkCatalog {
	seasons?: {
		seasonNumber: number;
		episodes?: { episodeNumber: number; title?: string | null; airDate?: string | null; runtime?: number | null }[];
	}[];
}

export type EpisodeMarkPlan =
	/** The next one up: the mark moves the pointer on */
	| { kind: "advance"; next: (Ref & { name: string | null; airDate: string | null }) | null; complete: boolean }
	/** The user is further back: the watch counts, the pointer stays (the app's "just this one") */
	| { kind: "count" }
	| { kind: "already" }
	| { kind: "untracked" }
	/** No episode list to find the next one in: moving the pointer would be a guess */
	| { kind: "unknown" };

const order = (a: Ref, b: Ref) => a.season - b.season || a.episode - b.episode;

export function planEpisodeMark(
	tracking: { status?: WatchStatus; nextEpisode?: Ref | null } | null | undefined,
	catalog: MarkCatalog | null | undefined,
	target: Ref,
): EpisodeMarkPlan {
	if (!tracking) return { kind: "untracked" };
	const pointer = tracking.nextEpisode;
	if (!pointer) return tracking.status === WatchStatus.COMPLETED ? { kind: "already" } : { kind: "count" };
	// A special never moves the pointer
	if (target.season === 0) return { kind: "count" };
	const at = order(target, pointer);
	if (at < 0) return { kind: "already" };
	if (at > 0) return { kind: "count" };
	const known = catalog?.seasons
		?.find((s) => s.seasonNumber === target.season)
		?.episodes?.some((e) => e.episodeNumber === target.episode);
	if (!known) return { kind: "unknown" };
	const next = findNextEpisodeInCatalog(catalog, target.season, target.episode);
	return {
		kind: "advance",
		next: next ? { season: next.season, episode: next.episode, name: next.title, airDate: next.airDate } : null,
		complete: !next,
	};
}
