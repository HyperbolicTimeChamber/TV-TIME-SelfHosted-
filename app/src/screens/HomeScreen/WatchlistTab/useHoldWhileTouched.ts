import { useEffect, useMemo } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { HoldSource } from "../../../enums";
import { watchlistHold } from "../../../utils/listHold";

type OnScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => void;

/** The list's touch and scroll handlers, keeping its cards still meanwhile (utils/listHold). A scroll or a swipe takes
 *  the touch over (it ends as cancelled with the finger still down): each holds by itself */
export function useHoldWhileTouched(handlers: {
	onScrollBeginDrag: OnScroll;
	onScrollEndDrag: OnScroll;
	onMomentumScrollBegin: OnScroll;
	onMomentumScrollEnd: OnScroll;
}) {
	const { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd } =
		handlers;
	useEffect(
		() => () => {
			for (const source of [
				HoldSource.TOUCH,
				HoldSource.SWIPE,
				HoldSource.SCROLL,
				HoldSource.FLING,
			]) {
				watchlistHold.end(source);
			}
		},
		[],
	);
	return useMemo(() => {
		const endTouch = () => watchlistHold.end(HoldSource.TOUCH);
		const starts =
			(source: HoldSource, then: OnScroll): OnScroll =>
			(e) => {
				watchlistHold.start(source);
				then(e);
			};
		const ends =
			(source: HoldSource, then: OnScroll): OnScroll =>
			(e) => {
				watchlistHold.end(source);
				then(e);
			};
		return {
			onTouchStart: () => watchlistHold.start(HoldSource.TOUCH),
			onTouchEnd: endTouch,
			onTouchCancel: endTouch,
			onScrollBeginDrag: starts(HoldSource.SCROLL, onScrollBeginDrag),
			onScrollEndDrag: ends(HoldSource.SCROLL, onScrollEndDrag),
			onMomentumScrollBegin: starts(HoldSource.FLING, onMomentumScrollBegin),
			onMomentumScrollEnd: ends(HoldSource.FLING, onMomentumScrollEnd),
		};
	}, [onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd]);
}
