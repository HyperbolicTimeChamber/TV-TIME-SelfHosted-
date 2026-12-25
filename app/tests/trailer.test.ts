import { test } from "node:test";
import assert from "node:assert/strict";
import { trailerPage, trailerThumbs, trailerWatchUrl, trailersStale } from "../src/utils/trailer";
import { TRAILER_PLAYER_ORIGIN, TRAILERS_EMPTY_RECHECK_MS } from "../src/enums";

test("trailersStale: asked once; a stored none again after a while", () => {
	const now = Date.now();
	assert.equal(trailersStale(undefined, now), true);
	assert.equal(trailersStale({}, now), true);
	assert.equal(trailersStale({ trailers: [{ key: "abcdefghijk", name: "" }] }, now), false);
	assert.equal(trailersStale({ trailers: [], trailersCheckedAt: now }, now), false);
	assert.equal(trailersStale({ trailers: [], trailersCheckedAt: now - TRAILERS_EMPTY_RECHECK_MS - 1 }, now), true);
	assert.equal(trailersStale({ trailers: [] }, now), true);
});

test("trailerPage: names the app to YouTube, and only takes a video id", () => {
	const page = trailerPage("dQw4w-_gXcQ")!;
	assert.ok(page.includes('videoId:"dQw4w-_gXcQ"'));
	assert.ok(page.includes(`origin:"${TRAILER_PLAYER_ORIGIN}"`));
	for (const bad of ["", "abc", 'x",evil:"1', "a</script>bcdef", "a".repeat(40)]) assert.equal(trailerPage(bad), null);
});

test("thumbnail (HD first) and watch link", () => {
	assert.deepEqual(trailerThumbs("abcdefghijk"), [
		"https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg",
		"https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
	]);
	assert.equal(trailerWatchUrl("abcdefghijk"), "https://www.youtube.com/watch?v=abcdefghijk");
});
