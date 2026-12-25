import { useCallback, useState } from "react";
import { TrailerState } from "../enums";
import type { Trailer } from "../types";
import { requireOnline } from "../utils/requireOnline";

/**
 * A trailer card's state (app + web): the thumbnail, the player in its place, or "Open in YouTube" once no
 * trailer can play here. A trailer whose owner doesn't allow it falls to the spare one by itself
 */
export function useTrailer(trailers: Trailer[]) {
	const [state, setState] = useState(TrailerState.IDLE);
	const [index, setIndex] = useState(0);
	const last = index >= trailers.length - 1;

	const play = useCallback(() => {
		if (requireOnline()) setState(TrailerState.PLAYING);
	}, []);
	/** Back to the thumbnail (the page was left) */
	const stop = useCallback(
		() => setState((s) => (s === TrailerState.PLAYING ? TrailerState.IDLE : s)),
		[],
	);
	/** The player couldn't be loaded at all: the spare wouldn't either */
	const block = useCallback(() => setState(TrailerState.BLOCKED), []);
	/** YouTube refused this one */
	const fail = useCallback(() => {
		if (last) setState(TrailerState.BLOCKED);
		else setIndex((i) => i + 1);
	}, [last]);

	return { state, trailer: trailers[index], play, stop, block, fail };
}
