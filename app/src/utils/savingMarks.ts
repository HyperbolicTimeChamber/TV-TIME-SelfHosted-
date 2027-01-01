import { cardEpisodeKey } from "./backfillCheck";

/** Episode writes being saved, by `writeKey` — each resolves true once saved */
export type PendingWrites = Map<string, Promise<boolean | void>>;
export const writeKey = (tmdbId: number, season: number, episode: number) =>
	`${tmdbId}_${cardEpisodeKey(season, episode)}`;

/** One write per episode at a time: a repeat while it saves gets the same answer, no second write */
export function oncePerKey(writes: PendingWrites, key: string, write: () => Promise<boolean | void>) {
	const pending = writes.get(key);
	if (pending) return pending;
	const saving: Promise<boolean | void> = write().finally(() => {
		if (writes.get(key) === saving) writes.delete(key);
	});
	writes.set(key, saving);
	return saving;
}

/** Holds an episode a batch is about to write; the returned call says whether it was saved */
export function holdKey(writes: PendingWrites, key: string): (saved: boolean) => void {
	let done: (saved: boolean) => void = () => {};
	const saving = new Promise<boolean>((resolve) => {
		done = resolve;
	});
	writes.set(key, saving);
	return (saved) => {
		if (writes.get(key) === saving) writes.delete(key);
		done(saved);
	};
}

/** Marks / unwatches still saving, shared by the watch list and the show page: a card closed and opened
 *  again, the list's own mark or the same episode on the other screen must not write a second time */
export const savingMarks: PendingWrites = new Map();
export const savingUnmarks: PendingWrites = new Map();
