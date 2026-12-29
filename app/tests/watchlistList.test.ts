import { test } from "node:test";
import assert from "node:assert/strict";
import type { WatchlistListItem } from "../src/types/watchlist";
import { UP_NEXT_TITLE, holdsPlace } from "../src/utils/watchlistList";

test("the list keeps its place by a row, never by the history's heading", () => {
	const header = (title: string): WatchlistListItem => ({ type: "sectionHeader", title });
	assert.equal(holdsPlace(header("Previously Watched")), false);
	assert.equal(holdsPlace(header(UP_NEXT_TITLE)), true);
	assert.equal(holdsPlace({ type: "caughtUp" }), true);
});
