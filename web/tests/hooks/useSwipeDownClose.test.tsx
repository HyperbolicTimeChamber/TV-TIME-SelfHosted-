import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useRef } from "react";
import { useSwipeDownClose } from "../../src/hooks/useSwipeDownClose";

function Card({ onClose, visible = true }: { onClose: () => void; visible?: boolean }) {
	const ref = useRef<HTMLDivElement>(null);
	useSwipeDownClose(ref, visible, onClose);
	return (
		<div ref={ref} data-testid="card">
			<div data-testid="text">text</div>
		</div>
	);
}

function touch(el: Element, type: string, x: number, y: number, t: number) {
	const e = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(e, "touches", {
		value: type === "touchend" ? [] : [{ clientX: x, clientY: y }],
	});
	Object.defineProperty(e, "timeStamp", { value: t });
	el.dispatchEvent(e);
	return e;
}

/** Drags from (100, 100) in steps of 20 ms, then lets go */
function drag(el: Element, points: [number, number][], step = 20) {
	touch(el, "touchstart", 100, 100, 0);
	const events = points.map(([x, y], i) => touch(el, "touchmove", x, y, (i + 1) * step));
	touch(el, "touchend", 0, 0, points.length * step);
	return events;
}

describe("useSwipeDownClose", () => {
	it("closes when pulled far enough, and only then", () => {
		vi.useFakeTimers();
		const onClose = vi.fn();
		const { getByTestId } = render(<Card onClose={onClose} />);
		const card = getByTestId("card");
		const [first] = drag(card, [
			[100, 120],
			[102, 180],
			[102, 240],
		]);
		expect(first.defaultPrevented).toBe(true);
		vi.runAllTimers();
		expect(onClose).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});
	it("a short, slow pull settles back", () => {
		vi.useFakeTimers();
		const onClose = vi.fn();
		const { getByTestId } = render(<Card onClose={onClose} />);
		drag(
			getByTestId("card"),
			[
				[100, 120],
				[100, 140],
				[100, 150],
			],
			200,
		);
		vi.runAllTimers();
		expect(onClose).not.toHaveBeenCalled();
		expect((getByTestId("card") as HTMLElement).style.transform).toBe("");
		vi.useRealTimers();
	});
	it("a flick closes", () => {
		vi.useFakeTimers();
		const onClose = vi.fn();
		const { getByTestId } = render(<Card onClose={onClose} />);
		drag(getByTestId("card"), [
			[100, 115],
			[100, 150],
		]);
		vi.runAllTimers();
		expect(onClose).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});
	it("sideways, upward and scrolled-down text stay the browser's", () => {
		vi.useFakeTimers();
		const onClose = vi.fn();
		const { getByTestId } = render(<Card onClose={onClose} />);
		for (const [first] of [
			drag(getByTestId("card"), [
				[160, 110],
				[160, 300],
			]),
			drag(getByTestId("card"), [
				[100, 60],
				[100, 300],
			]),
		])
			expect(first.defaultPrevented).toBe(false);
		getByTestId("text").scrollTop = 30;
		drag(getByTestId("text"), [
			[100, 150],
			[100, 300],
		]);
		vi.runAllTimers();
		expect(onClose).not.toHaveBeenCalled();
		vi.useRealTimers();
	});
});
