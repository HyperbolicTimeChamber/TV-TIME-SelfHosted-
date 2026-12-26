import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCORDION_SPRING, accordionBox, cornerAbove } from "../src/utils/accordionSpring";
import { nextDriftPoint, wasTap, type DriftPoint } from "../src/utils/scrollDrift";

/** The furthest the spring runs past its end */
function overshoot(): number {
	let x = 0;
	let v = 0;
	let most = 0;
	for (let ms = 0; ms < 1500; ms++) {
		v += (ACCORDION_SPRING.stiffness * (1 - x) - ACCORDION_SPRING.damping * v) * 0.001;
		x += v * 0.001;
		most = Math.max(most, x);
	}
	assert.ok(Math.abs(x - 1) < 0.001);
	return most - 1;
}

test("a dropdown stretches a few px past its height, shut it pulls the page up by as much, long or short", () => {
	const past = overshoot();
	for (const height of [60, 300, 1240]) {
		const open = accordionBox(1 + past, height);
		assert.ok(open.height - height > 6 && open.height - height < 14);
		assert.ok(Math.abs(open.stretch * height - open.height) < 1e-6);
		const shut = accordionBox(-past, height);
		assert.equal(shut.height, 0);
		assert.ok(shut.pull < -6 && shut.pull > -14);
	}
	assert.deepEqual(accordionBox(1, 300), { height: 300, stretch: 1, pull: 0, opacity: 1 });
	assert.deepEqual(accordionBox(0, 300), { height: 0, stretch: 1, pull: 0, opacity: 0 });
	// Nothing measured yet: nothing moves
	assert.equal(accordionBox(1.1, 0).height, 0);
});

test("a fling is stopped once it only drifts, never while it's seen to move", () => {
	let from: DriftPoint | null = null;
	let y = 0;
	let speed = 2;
	for (let at = 0; at < 5000; at += 16) {
		const next = nextDriftPoint(from, y, at);
		if (from && !next) {
			assert.ok(speed < 0.12, `stopped at ${speed} px/ms`);
			return;
		}
		from = next;
		y += speed * 16;
		speed *= 0.95;
	}
	assert.fail("never stopped");
});

test("a touch the scroll took counts as a tap only when it was short and still", () => {
	const tap = { downAt: 0, takenAt: 4, upAt: 90, movedY: 0, velocityY: 0 };
	assert.ok(wasTap(tap));
	assert.ok(!wasTap({ ...tap, takenAt: 80 }));
	assert.ok(!wasTap({ ...tap, upAt: 500 }));
	assert.ok(!wasTap({ ...tap, movedY: 12 }));
	assert.ok(!wasTap({ ...tap, velocityY: -0.8 }));
});

test("the card above a dropdown is round again before the bounce, and stays round through it", () => {
	assert.equal(cornerAbove(1, 16), 0);
	assert.equal(cornerAbove(0.1, 16), 0);
	assert.equal(cornerAbove(0, 16), 16);
	// Past shut, then the rebound: the overshoot's overshoot
	assert.equal(cornerAbove(-overshoot(), 16), 16);
	assert.equal(cornerAbove(overshoot() ** 2, 16), 16);
});
