import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { expect, it } from "vitest";
import AsyncStorage from "../../src/platform/asyncStorage";
import { store } from "../../src/store";
import { userChanged } from "../../src/store/authSlice";
import { useProfileCardImages } from "@app/hooks/useProfileCardImages";
import { CacheKey, MediaType, WatchStatus } from "@app/enums";

const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
const signIn = (uid: string) =>
	store.dispatch(userChanged({ uid, email: null, displayName: null, photoURL: null, providerData: [] }));
const show = { mediaType: MediaType.TV, status: WatchStatus.WATCHING, posterPath: "/mine.jpg", catalogShow: { backdropPath: "/b.jpg" } };
const NONE: never[] = [];
const MINE = [show] as never;

it("one account's collage isn't shown to the next, and is still there for its own", async () => {
	await AsyncStorage.clear();
	signIn("a");
	const first = renderHook(() => useProfileCardImages(MINE), { wrapper });
	await act(async () => {});
	expect(first.result.current.trackingPosters).toEqual(["/mine.jpg"]);
	first.unmount();

	const own = renderHook(() => useProfileCardImages(NONE), { wrapper });
	await act(async () => {});
	expect(own.result.current.trackingPosters).toEqual(["/mine.jpg"]);
	own.unmount();

	signIn("b");
	const other = renderHook(() => useProfileCardImages(NONE), { wrapper });
	await act(async () => {});
	expect(await AsyncStorage.getItem(CacheKey.PROFILE_CARD_IMAGES)).toContain("/mine.jpg");
	expect(other.result.current.trackingPosters).toEqual([]);
	expect(other.result.current.episodeBackdrop).toBeNull();
});
