import type { CustomList } from "../types";
import { moveElement } from "./customLists";

/** The list being dragged on the Lists page: its id, where it started, where it is now */
export interface ActiveDrag {
	id: string;
	from: number;
	to: number;
	/** Let go: settling into its place, the new order not in yet */
	released?: boolean;
}

/** What the Lists page draws for the profile cutoff */
export interface CutoffPlacement {
	/** Lists the profile does not show: faded */
	dimmedIds: Set<string>;
	/** The divider sits on this list's top edge (in the gap above it)... */
	lineTopId: string | null;
	/** ...or on this list's bottom edge (when the list under the line is the one being dragged) */
	lineBottomId: string | null;
}

/** Nothing dimmed, no line (before the page has computed one) */
export const NO_CUTOFF: CutoffPlacement = {
	dimmedIds: new Set<string>(),
	lineTopId: null,
	lineBottomId: null,
};

/** The order the library is showing while a card is dragged (it reports the real one on the drop) */
export function previewOrder(ordered: CustomList[], drag: ActiveDrag | null): CustomList[] {
	return drag ? moveElement(ordered, drag.from, drag.to) : ordered;
}

export function cutoffPlacement(
	ordered: CustomList[],
	count: number,
	draggedId: string | null = null,
): CutoffPlacement {
	const dimmedIds = new Set<string>();
	let shown = 0;
	let lastShown = -1;
	ordered.forEach((list, index) => {
		if (list.items.length > 0 && shown < count) {
			shown += 1;
			lastShown = index;
		} else {
			dimmedIds.add(list.id);
		}
	});
	const below = ordered[lastShown + 1];
	if (!below) return { dimmedIds, lineTopId: null, lineBottomId: null };
	if (below.id !== draggedId) return { dimmedIds, lineTopId: below.id, lineBottomId: null };
	const above = ordered[lastShown];
	return { dimmedIds, lineTopId: null, lineBottomId: above ? above.id : null };
}

/** The wide gap the divider rests in (app Lists page) */
export interface CutoffGap {
	/** The list whose row holds the extra space, above its card. It stays that row's for a whole drag: the drag library
	 *  measures the rows, so none may change size meanwhile */
	spacedId: string | null;
	/** While a card is dragged, the lists to move so the gap follows the divider: down (1) or up (-1) by that space */
	shifts: Map<string, 1 | -1>;
}

/** No divider, no gap */
export const NO_GAP: CutoffGap = { spacedId: null, shifts: new Map() };

export function cutoffGap(ordered: CustomList[], drag: ActiveDrag | null, count: number): CutoffGap {
	const spacedId = cutoffPlacement(ordered, count).lineTopId;
	const shifts = new Map<string, 1 | -1>();
	if (!drag) return { spacedId, shifts };
	const preview = previewOrder(ordered, drag);
	const lineId = cutoffPlacement(preview, count).lineTopId;
	let below = false;
	let spaced = false;
	for (const { id } of preview) {
		below ||= id === lineId;
		spaced ||= id === spacedId;
		// The held card stays under the finger; it takes its place once let go
		if (below === spaced || (id === drag.id && !drag.released)) continue;
		shifts.set(id, below ? 1 : -1);
	}
	return { spacedId, shifts };
}

/** Does moving the dragged list on to index `nextTo` flip it between shown and faded? (haptic tick) */
export function crossesCutoff(
	ordered: CustomList[],
	drag: ActiveDrag,
	nextTo: number,
	count: number,
): boolean {
	const was = cutoffPlacement(previewOrder(ordered, drag), count).dimmedIds.has(drag.id);
	const now = cutoffPlacement(previewOrder(ordered, { ...drag, to: nextTo }), count).dimmedIds.has(
		drag.id,
	);
	return was !== now;
}
