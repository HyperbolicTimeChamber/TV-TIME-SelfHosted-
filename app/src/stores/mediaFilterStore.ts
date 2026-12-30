import { create } from "zustand";
import { HomeList, MediaFilter } from "../enums";
import { onShowAdded } from "../utils/watchlistEvents";
import { matchesFilter } from "../utils/mediaFilter";

interface MediaFilterState {
	/** One choice for both Home tabs, in memory: All on every start */
	filter: MediaFilter;
	/** The pills are out */
	menuOpen: boolean;
	/** Whether each list has anything at all (null: not loaded yet) */
	hasTitles: Record<HomeList, boolean | null>;
	/** A request for Search to open on a type's tab (app; web uses its URL) */
	searchRequest: MediaFilter | null;
	setFilter: (filter: MediaFilter) => void;
	setMenuOpen: (menuOpen: boolean) => void;
	setHasTitles: (list: HomeList, has: boolean | null) => void;
	requestSearch: (filter: MediaFilter | null) => void;
	/** Sign-out */
	reset: () => void;
}

const initial = {
	filter: MediaFilter.ALL,
	menuOpen: false,
	hasTitles: { [HomeList.WATCHLIST]: null, [HomeList.UPCOMING]: null } as Record<
		HomeList,
		boolean | null
	>,
	searchRequest: null,
};

/** Imported directly by app and web (web swaps stores/index only) */
export const useMediaFilterStore = create<MediaFilterState>((set, get) => ({
	...initial,
	setFilter: (filter) => set({ filter }),
	setMenuOpen: (menuOpen) => {
		// Lists call this on every scroll
		if (get().menuOpen !== menuOpen) set({ menuOpen });
	},
	setHasTitles: (list, has) => {
		if (get().hasTitles[list] !== has) set({ hasTitles: { ...get().hasTitles, [list]: has } });
	},
	requestSearch: (searchRequest) => set({ searchRequest }),
	reset: () => set(initial),
}));

// A title added (or resumed) here of the type that's filtered out: back to All, so it's seen.
// Changes from other devices don't come through this event
onShowAdded((item) => {
	const { filter, setFilter } = useMediaFilterStore.getState();
	if (!matchesFilter(item.mediaType, filter)) setFilter(MediaFilter.ALL);
});
