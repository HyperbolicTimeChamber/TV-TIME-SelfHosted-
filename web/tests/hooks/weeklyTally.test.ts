// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import AsyncStorage from "../../src/platform/asyncStorage";
import { store } from "../../src/store";
import { userChanged } from "../../src/store/authSlice";
import { decrementDailyWatch, incrementDailyWatch, useWeeklyActivity } from "@app/hooks/useWeeklyActivity";
import { CacheKey } from "@app/enums";

const tally = async () => {
	const cache = JSON.parse((await AsyncStorage.getItem(CacheKey.WEEKLY_ACTIVITY))!);
	return { ...(Object.values(cache.days)[0] as object), incOps: cache.incOps, decOps: cache.decOps };
};

beforeEach(async () => {
	await AsyncStorage.clear();
	store.dispatch(userChanged({ uid: "u1", email: null, displayName: null, photoURL: null, providerData: [] }));
});

// A count sheet's +3 and two quick taps call these without waiting for each other
it("marks and unmarks made together are all counted", async () => {
	await Promise.all([1, 2, 3].map(() => incrementDailyWatch("episode")));
	expect(await tally()).toEqual({ episodes: 3, movies: 0, incOps: 3, decOps: undefined });
	await Promise.all([decrementDailyWatch("episode"), decrementDailyWatch("episode")]);
	expect(await tally()).toEqual({ episodes: 1, movies: 0, incOps: 3, decOps: 2 });
});

it("the Profile chart's reconcile doesn't put back the tally it read before a mark", async () => {
	const today = new Date();
	const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
	await AsyncStorage.setItem(
		CacheKey.WEEKLY_ACTIVITY,
		JSON.stringify({ version: 4, userId: "u1", days: {}, syncedTotal: 10, seededOn: day }),
	);
	// Both read the tally before either saves; the reconcile's read lands last
	const read = AsyncStorage.getItem;
	let reads = 0;
	const slow = vi.spyOn(AsyncStorage, "getItem").mockImplementation(async (key) => {
		const value = await read(key);
		await new Promise((r) => setTimeout(r, ++reads === 1 ? 5 : 20));
		return value;
	});
	const mark = incrementDailyWatch("episode");
	await Promise.resolve();
	renderHook(() => useWeeklyActivity("u1", 10));
	await mark;
	await act(() => new Promise((r) => setTimeout(r, 80)));
	slow.mockRestore();
	expect(await tally()).toMatchObject({ episodes: 1 });
});
