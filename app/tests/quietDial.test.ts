import { test } from "node:test";
import assert from "node:assert/strict";
import {
	DialGrab,
	arcPath,
	dragDial,
	grabAt,
	hourPoint,
	hoursBetween,
	pointHour,
	shortWay,
	wrapHour,
} from "../src/utils/quietDial";

const ring = { radius: 125, centre: 140, reach: 28 };
const on = (hour: number, off = 0) => hourPoint(hour, ring.radius + off, ring.centre);

test("the dial has midnight on top, 6 am on the right, and reads a finger back", () => {
	assert.deepEqual(on(0), { x: 140, y: 15 });
	assert.ok(Math.abs(on(6).x - 265) < 1e-9 && Math.abs(on(6).y - 140) < 1e-9);
	for (const hour of [0.5, 6, 13.25, 23]) assert.ok(Math.abs(pointHour(on(hour).x, on(hour).y, 140) - hour) < 1e-9);
	assert.equal(hoursBetween(22, 8), 10);
	assert.equal(shortWay(23, 1), 2);
	assert.equal(shortWay(1, 23), -2);
});

test("a touch holds the end under it, else the band; the empty ring and the middle scroll the page", () => {
	const quiet = [22, 10] as const;
	assert.equal(grabAt(on(22.4), ...quiet, ring), DialGrab.START);
	assert.equal(grabAt(on(7.8, 10), ...quiet, ring), DialGrab.END);
	assert.equal(grabAt(on(3), ...quiet, ring), DialGrab.BAND);
	assert.equal(grabAt(on(15), ...quiet, ring), DialGrab.NONE);
	assert.equal(grabAt({ x: 140, y: 140 }, ...quiet, ring), DialGrab.NONE);
});

test("dragging an end keeps the other, never crosses it; the band keeps its length", () => {
	const start = dragDial(DialGrab.START, 22, 10, -2);
	assert.deepEqual(start, { start: 20, length: 12 });
	assert.deepEqual(dragDial(DialGrab.START, 22, 10, 15), { start: 31, length: 1 });
	assert.deepEqual(dragDial(DialGrab.END, 22, 10, 40), { start: 22, length: 23 });
	assert.deepEqual(dragDial(DialGrab.BAND, 22, 10, 5), { start: 27, length: 10 });
	assert.equal(wrapHour(27 + 10), 13);
	assert.match(arcPath(22, 13, 100, 140), / 0 1 1 /);
	assert.match(arcPath(22, 10, 100, 140), / 0 0 1 /);
});
