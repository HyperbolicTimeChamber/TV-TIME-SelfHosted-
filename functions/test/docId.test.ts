import { test } from "node:test";
import assert from "node:assert/strict";
import { isTitleRef } from "../src/shared/docId";
import { MediaType } from "../src/shared/enums";

test("isTitleRef: only a whole positive id with a known media type", () => {
  assert.equal(isTitleRef(4607, MediaType.TV), true);
  assert.equal(isTitleRef(268, MediaType.MOVIE), true);
  for (const id of [0, -1, 1.5, NaN, Infinity, "4607", null, undefined, {}]) {
    assert.equal(isTitleRef(id, MediaType.TV), false, String(id));
  }
  for (const type of ["person", "tv/x", "", null, undefined, 1]) {
    assert.equal(isTitleRef(4607, type), false, String(type));
  }
});
