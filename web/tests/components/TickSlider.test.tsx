import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TickSlider from "../../src/components/TickSlider";

const limit = { min: 0, max: 10, custom: 10 };
const changed = vi.fn();
function Slider() {
	const [value, setValue] = useState(3);
	const change = (next: number) => {
		changed(next);
		setValue(next);
	};
	return (
		<TickSlider
			value={value}
			limit={limit}
			onChange={change}
			aria-label="Days"
			words={`${value * 10} days`}
			shown={value * 10}
			bubble={value === 0 ? "This month" : undefined}
		/>
	);
}

describe("TickSlider", () => {
	const vibrate = vi.fn();
	beforeEach(() => {
		changed.mockClear();
		vibrate.mockClear();
		Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
		render(<Slider />);
		// 332 wide: the knob's centre runs from 16 to 316, 30px a step
		screen.getByRole("slider").getBoundingClientRect = () => ({ left: 0, width: 332 }) as DOMRect;
	});
	const slider = () => screen.getByRole("slider");
	const at = (clientX: number) => ({ clientX, button: 0, pointerId: 1 });

	it("ticks once for each value the knob passes, with the bubble up meanwhile", () => {
		fireEvent.pointerDown(slider(), at(106));
		expect(screen.getAllByText("30")).toHaveLength(2);
		for (const x of [112, 118, 136, 140, 166]) fireEvent.pointerMove(slider(), at(x));
		expect(changed.mock.calls).toEqual([[4], [5]]);
		expect(vibrate).toHaveBeenCalledTimes(2);
		fireEvent.pointerUp(slider(), at(166));
		expect(screen.getAllByText("50")).toHaveLength(1);
	});

	it("a press beside the knob jumps there on release; one the page scrolls away with changes nothing", () => {
		fireEvent.pointerDown(slider(), at(286));
		fireEvent.pointerCancel(slider(), at(286));
		expect(changed).not.toHaveBeenCalled();
		fireEvent.pointerDown(slider(), at(286));
		fireEvent.pointerUp(slider(), at(286));
		expect(changed.mock.calls).toEqual([[9]]);
	});

	it("arrow keys step it, Home goes to its worded zero", () => {
		fireEvent.keyDown(slider(), { key: "ArrowRight" });
		fireEvent.keyDown(slider(), { key: "Home" });
		expect(changed.mock.calls).toEqual([[4], [0]]);
		fireEvent.pointerDown(slider(), at(16));
		expect(screen.getByText("This month")).toBeInTheDocument();
	});
});
