import test from "node:test";
import assert from "node:assert/strict";
import { savedSimulation } from "../src/utils/updateSimulation";

test("savedSimulation: lasts restarts of its build, ends with an upgrade", () => {
	const saved = JSON.stringify({ force: true, build: 104 });
	assert.deepEqual(savedSimulation(saved, 104), { force: true, build: 104 });
	assert.equal(savedSimulation(saved, 105), null);
	// Saved before builds were noted: which build it belongs to is unknown → ended
	assert.equal(savedSimulation(JSON.stringify({ force: false }), 104), null);
	assert.equal(savedSimulation(null, 104), null);
	assert.equal(savedSimulation("null", 104), null);
	assert.equal(savedSimulation("{broken", 104), null);
});
