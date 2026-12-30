import { QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import type { PersistQueryClientOptions } from "@tanstack/react-query-persist-client";
import { QueryKey, UPCOMING_CACHE_MS } from "@app/enums";
import { trimUpcoming } from "@app/utils/upcomingReleases";

// Same caching strategy as the mobile app (app/App.tsx)
export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 5 * 60 * 1000,
			retry: 2,
			// React Native never refetches on "focus"; browsers would, flashing the loader
			// every time you return to the tab
			refetchOnWindowFocus: false,
			// Nor on reconnect: queries that have data keep it (no extra reads). Only failed ones
			// load again (reconnectRetry, NoInternetModal); paused ones resume on their own
			refetchOnReconnect: false,
		},
	},
});
// A show's watched episodes back the info modal's counts — keep them for the session: the 5 min
// default dropped them, and reopening that show's modal re-read every watched episode from the
// server before it could open
queryClient.setQueryDefaults([QueryKey.WATCHED_EPISODES], { gcTime: Infinity });

// A saved Upcoming list is restored before anything reads it: the default 5 min would drop it
queryClient.setQueryDefaults([QueryKey.UPCOMING_RELEASES], { gcTime: UPCOMING_CACHE_MS });

const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;
// Trending too: the Search page has something to show offline (cold start without a network)
const PERSIST_PREFIXES: string[] = [
	"upcomingEpisodes",
	"catalog",
	QueryKey.TRENDING,
	QueryKey.UPCOMING_RELEASES,
];

export const persistOptions: Omit<PersistQueryClientOptions, "queryClient"> = {
	persister: createSyncStoragePersister({
		storage: window.localStorage,
		key: "tv-time-cache",
		serialize: (client) => JSON.stringify(trimUpcoming(client)),
	}),
	maxAge: ONE_WEEK,
	dehydrateOptions: {
		shouldDehydrateQuery: (q) => {
			const key = q.queryKey[0] as string;
			// Upcoming stays saved after a failed refresh: it is what an offline open shows
			const kept = key === QueryKey.UPCOMING_RELEASES && q.state.data !== undefined;
			return PERSIST_PREFIXES.includes(key) && (kept || q.state.status === "success");
		},
	},
};
