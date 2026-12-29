import { UP_NEXT_TITLE } from "./watchlistList";

type ListItem = { type: string; title?: string; card?: { tmdbId: number } };

const idOf = (item: ListItem): number | null =>
	item.type === "show" && item.card ? item.card.tmdbId : null;

/**
 * The list while the user is busy with it: the show cards stay where they are drawn (`shown`), whatever `next` did to
 * them. Cards that joined wait, ones that left stay (`gone`: nothing to mark on them any more), and each card still
 * takes its new content in place. The user's own changes (`own` ids) land at once, at their place in `next`.
 * Everything above the cards comes from `next`: the list keeps the view still for those rows itself.
 * `next` itself comes back when nothing is held back
 */
export function steadyList<T extends ListItem>(
	shown: readonly T[],
	next: T[],
	own: ReadonlySet<number>,
): { list: T[]; gone: ReadonlySet<number> } {
	const gone = new Set<number>();
	if (shown.length === 0 || next.length === 0) return { list: next, gone };
	const nextCards = next.filter((i) => idOf(i) !== null);
	const fresh = new Map(nextCards.map((i) => [idOf(i), i]));
	const cards: T[] = [];
	for (const item of shown) {
		const id = idOf(item);
		if (id === null || own.has(id)) continue;
		if (!fresh.has(id)) gone.add(id);
		cards.push(fresh.get(id) ?? item);
	}
	// Own cards: after the nearest card above them in `next` that is drawn, else at the top
	let above = -1;
	for (const item of nextCards) {
		const id = idOf(item)!;
		if (own.has(id)) {
			above += 1;
			cards.splice(above, 0, item);
		} else {
			const at = cards.indexOf(item);
			if (at >= 0) above = at;
		}
	}
	if (cards.length === nextCards.length && cards.every((c, i) => c === nextCards[i])) {
		return { list: next, gone };
	}
	const rest = next.filter((i) => idOf(i) === null);
	const isHeader = (i: T) => i.type === "sectionHeader" && i.title === UP_NEXT_TITLE;
	const header = shown.find(isHeader);
	if (cards.length > 0 && header && !rest.some(isHeader)) rest.push(header);
	return { list: [...rest, ...cards], gone };
}
