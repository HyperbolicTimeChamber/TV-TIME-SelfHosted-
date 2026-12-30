// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { QueryKey, UPCOMING_CACHE_MS } from "@app/enums";
import { persistOptions, queryClient } from "../src/queryClient";

describe("queryClient", () => {
	it("matches the app: no refetch when the tab regains focus", () => {
		const q = queryClient.getDefaultOptions().queries!;
		expect(q.refetchOnWindowFocus).toBe(false);
		expect(q.staleTime).toBe(5 * 60 * 1000);
	});
});

describe("persisted queries", () => {
	const kept = (queryKey: string, state: object) =>
		persistOptions.dehydrateOptions!.shouldDehydrateQuery!({
			queryKey: [queryKey],
			state,
		} as never);

	it("Upcoming is saved like Trending, and stays after a failed refresh", () => {
		expect(kept(QueryKey.UPCOMING_RELEASES, { status: "success", data: {} })).toBe(true);
		expect(kept(QueryKey.UPCOMING_RELEASES, { status: "error", data: {} })).toBe(true);
		expect(kept(QueryKey.UPCOMING_RELEASES, { status: "error" })).toBe(false);
		expect(kept(QueryKey.TRENDING, { status: "success", data: {} })).toBe(true);
		expect(queryClient.getQueryDefaults([QueryKey.UPCOMING_RELEASES]).gcTime).toBe(
			UPCOMING_CACHE_MS,
		);
	});
});
